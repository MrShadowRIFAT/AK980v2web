// WebAK980v2 — Browser-based WebHID Configurator for the AJAZZ AK980 V2.
// GPL-3.0 · Pure TypeScript, zero runtime dependencies, no innerHTML.

import {
  ACTION_CATALOG,
  AK980_KEYS,
  EFFECT_BY_ID,
  EFFECT_PER_KEY,
  EFFECTS,
  HID_TO_LABEL,
  KEY_BY_CODE,
  KEY_BY_INDEX,
  MACRO_MAX_BYTES,
  MUSIC_BACKGROUNDS,
  MUSIC_SCHEMES,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  defaultKeyEntry,
  describeKeyEntry,
  type AK980Key,
  type ActionOption,
  type KeyEntry,
} from './protocol/constants.ts'
import {
  hexToRgb,
  macroByteUsage,
  rgbToHex,
  type Macro,
  type MacroEvent,
  type ProfileState,
  type RGB,
} from './protocol/codecs.ts'
import { AK980Client, type LogEntry } from './hardware/webhid.ts'
import { computeFrame, type LiveMode } from './hardware/lighting-engine.ts'
import { MusicAnalyzer, type AudioSourceKind } from './ui/audio.ts'
import { SwitchAudio, type SwitchProfile } from './ui/switch-audio.ts'
import { diffProfiles } from './ui/profile-diff.ts'
import {
  decodeImageFileToFrames,
  estimateUploadSeconds,
  renderCardTemplate,
} from './ui/screen-studio.ts'
import { clear, el } from './ui/el.ts'
import {
  addBackup,
  defaultProfile,
  deleteBackup,
  loadBackups,
  loadProfiles,
  saveProfiles,
} from './ui/storage.ts'

const SWATCHES = [
  '#ffb85a', '#ff5a5f', '#ff8c42', '#ffd166',
  '#5be8ae', '#2ec4b6', '#4cc9f0', '#5e81ff',
  '#b57edc', '#ff70a6', '#ffffff', '#000000',
]

type TabId = 'lighting' | 'keys' | 'paint' | 'live' | 'macros' | 'screen' | 'performance'

const profiles = loadProfiles()
let activeProfileName = Object.keys(profiles)[0] || 'Default'
let draft: ProfileState = structuredClone(profiles[activeProfileName])
let baselineProfile: ProfileState = structuredClone(draft)
const undoStack: ProfileState[] = []
const redoStack: ProfileState[] = []

let activeTab: TabId = 'lighting'
let activeLayer: 'top' | 'fn' = 'top'
let selectedKeyIndex = 38 // Q
let showRemappedLegends = false
let actionCategory: ActionOption['category'] | 'Macros' | 'Sequence' = 'Keys'
let actionSearch = ''
let modMask = 0
let macroMode = 0 // 0=once, 1=repeat N, 2=toggle, 3=hold
let macroRepeatCount = 2
let seqInputs: [number, number, number] = [0x04, 0x05, 0x06] // A B C

let paintTool: 'paint' | 'erase' | 'eyedrop' = 'paint'
let brushHex = '#5be8ae'
let isPainting = false
let typePaint = false
let paused = false
let liveMode: LiveMode = 'off'
let audioSource: AudioSourceKind = 'demo'
let streamingLive = false
let liveTimer: number | null = null
let musicTimer: number | null = null
let musicScheme = 1
let musicBg = 0
let musicGain = 1.0
let knobAngle = 0
let knobMode: 'Volume' | 'Brightness' = 'Volume'

let activeMacroId: string | null = null
let recordingMacro = false
let testedKeys = new Set<number>()
const activePresses = new Map<number, number>()
const logs: LogEntry[] = []

const musicAnalyzer = new MusicAnalyzer()
const switchAudio = new SwitchAudio()

// Screen studio state (240x135)
const screenCanvas = el('canvas', { width: SCREEN_WIDTH, height: SCREEN_HEIGHT, class: 'screen-preview' }) as HTMLCanvasElement
const tftLiveCanvas = el('canvas', { width: SCREEN_WIDTH, height: SCREEN_HEIGHT }) as HTMLCanvasElement
let screenHasCustomImage = false
let screenTemplate: 'clock' | 'cyber' | 'minimal' | 'banner' = 'clock'
let screenTitle = 'AK980 V2'
let screenSub = ''
let screenDelayMs = 100
let screenUploadPct = 0
let screenUploadStatus = ''
let screenFrames: Uint8Array[] = []
let screenPreviews: string[] = []
let screenAbort: AbortController | null = null

// DOM handles
const statusBadge = document.getElementById('statusBadge')!
const lockBtn = document.getElementById('lockBtn') as HTMLButtonElement
const connectBtn = document.getElementById('connectBtn') as HTMLButtonElement
const profileSelect = document.getElementById('profileSelect') as HTMLSelectElement
const themeSelect = document.getElementById('themeSelect') as HTMLSelectElement
const switchSoundSelect = document.getElementById('switchSoundSelect') as HTMLSelectElement
const legendToggleBtn = document.getElementById('legendToggleBtn') as HTMLButtonElement
const undoBtn = document.getElementById('undoBtn') as HTMLButtonElement
const redoBtn = document.getElementById('redoBtn') as HTMLButtonElement
const reviewBtn = document.getElementById('reviewBtn') as HTMLButtonElement
const applyBtn = document.getElementById('applyBtn') as HTMLButtonElement
const applyLabel = document.getElementById('applyLabel')!
const diffBadge = document.getElementById('diffBadge')!
const transportInfo = document.getElementById('transportInfo')!
const pauseBtn = document.getElementById('pauseBtn') as HTMLButtonElement
const alertBanner = document.getElementById('alertBanner')!
const alertText = document.getElementById('alertText')!
const alertDismiss = document.getElementById('alertDismiss') as HTMLButtonElement
const keyboardHost = document.getElementById('keyboard')!
const reviewDialog = document.getElementById('reviewDialog') as HTMLDialogElement
const reviewBody = document.getElementById('reviewBody')!
const reviewCloseBtn = document.getElementById('reviewCloseBtn') as HTMLButtonElement
const reviewCancelBtn = document.getElementById('reviewCancelBtn') as HTMLButtonElement
const reviewConfirmBtn = document.getElementById('reviewConfirmBtn') as HTMLButtonElement

// Light-dismiss fallback for browsers without <dialog closedby> support
if (!('closedBy' in HTMLDialogElement.prototype)) {
  reviewDialog.addEventListener('click', (event: MouseEvent) => {
    if (event.target !== reviewDialog) return
    const rect = reviewDialog.getBoundingClientRect()
    const inside =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width
    if (!inside) reviewDialog.close()
  })
}

const keyButtons = new Map<number, HTMLButtonElement>()
let tftClockEl: HTMLElement | null = null
let knobEl: HTMLButtonElement | null = null

const client = new AK980Client(entry => {
  logs.unshift(entry)
  if (logs.length > 100) logs.pop()
  if (activeTab === 'performance') renderPerformance()
})

function showAlert(msg: string) {
  alertText.textContent = msg
  alertBanner.hidden = false
}

function hideAlert() {
  alertBanner.hidden = true
}

function syncSlider(input: HTMLInputElement) {
  input.style.setProperty('--attr-min', input.min || '0')
  input.style.setProperty('--attr-max', input.max || '100')
  input.style.setProperty('--control-value', input.value)
}

function pushUndo() {
  undoStack.push(structuredClone(draft))
  if (undoStack.length > 40) undoStack.shift()
  redoStack.length = 0
  updateHistoryButtons()
}

function mutate(fn: (d: ProfileState) => void, skipUndo = false) {
  if (!skipUndo) pushUndo()
  fn(draft)
  profiles[activeProfileName] = structuredClone(draft)
  saveProfiles(profiles)
  updateDiffBadge()
  syncTheme()
  updateKeyCaps()
}

function updateDiffBadge() {
  const n = diffProfiles(baselineProfile, draft).length
  diffBadge.hidden = n === 0
  diffBadge.textContent = String(n)
  applyLabel.textContent = client.connected ? (n > 0 ? 'Apply Changes' : 'Up to date') : 'Apply to Keyboard'
}

function updateHistoryButtons() {
  undoBtn.disabled = undoStack.length === 0
  redoBtn.disabled = redoStack.length === 0
}

function updateConnectionUI() {
  const info = client.info
  if (!info) {
    statusBadge.dataset.state = 'demo'
    statusBadge.textContent = 'Preview Mode'
    connectBtn.textContent = 'Connect'
    lockBtn.hidden = true
    transportInfo.textContent = 'USB-C / FW 769 / 2.4G'
  } else {
    statusBadge.dataset.state = client.isWriteUnlocked ? 'unlocked' : 'connected'
    statusBadge.textContent = client.isWriteUnlocked ? `${info.label} · Unlocked` : `${info.label} · Read-only`
    connectBtn.textContent = 'Disconnect'
    lockBtn.hidden = false
    lockBtn.textContent = client.isWriteUnlocked ? 'Lock Writes' : 'Unlock Writes'
    transportInfo.textContent = `${info.vid.toString(16).toUpperCase()}:${info.pid.toString(16).toUpperCase()} · ${info.productName}`
  }
  updateDiffBadge()
}

function syncTheme() {
  const theme = draft.theme || 'studio'
  if (theme === 'studio') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
  themeSelect.value = theme
}

function renderProfileSelect() {
  clear(profileSelect)
  for (const name of Object.keys(profiles)) {
    const opt = el('option', { value: name }, name)
    if (name === activeProfileName) opt.selected = true
    profileSelect.appendChild(opt)
  }
}

// --- Build 97-Key AK980 V2 Keyboard Stage ---

function buildKeyboard() {
  clear(keyboardHost)
  keyButtons.clear()
  const plate = el('div', { class: 'board-plate' })

  for (const key of AK980_KEYS) {
    const btn = el('button', {
      type: 'button',
      class: 'key',
      'data-zone': key.zone,
      'data-index': key.keyIndex,
      title: `${key.label} (index ${key.keyIndex}, LED ${key.lightIndex})`,
      style: `left:calc(${key.x} * var(--u) + 2px);top:calc(${key.y} * var(--u) + 2px);width:calc(${key.w} * var(--u) - 4px);height:calc(${key.h} * var(--u) - 4px);`,
      onPointerDown: (e: Event) => {
        const pe = e as PointerEvent
        if (activeTab === 'paint' && pe.button === 0) {
          isPainting = true
          applyPaint(key)
        }
      },
      onPointerEnter: () => {
        if (activeTab === 'paint' && isPainting) applyPaint(key)
      },
      onClick: () => {
        switchAudio.play(key.keyIndex === 94)
        selectedKeyIndex = key.keyIndex
        updateKeyCaps()
        if (activeTab === 'keys') renderKeys()
        if (activeTab === 'paint') applyPaint(key)
      },
    })
    if (key.sub) btn.appendChild(el('span', { class: 'sub' }, key.sub))
    btn.appendChild(el('span', { class: 'lbl' }, key.label))
    btn.appendChild(el('i', { class: 'led-bar', 'aria-hidden': 'true' }))
    keyButtons.set(key.keyIndex, btn)
    plate.appendChild(btn)
  }

  // 1.14" TFT Screen preview module
  const tft = el('div', { class: 'tft-module', title: '1.14" TFT Smart Display (240×135)' })
  tft.appendChild(tftLiveCanvas)
  tftClockEl = el('div', { class: 'tft-clock' })
  tft.appendChild(tftClockEl)
  plate.appendChild(tft)

  // Rotary Metal Knob
  knobEl = el('button', {
    type: 'button',
    class: 'knob-module',
    title: 'Click to switch Volume / Brightness · Scroll to rotate',
    'aria-label': 'AK980 V2 rotary knob',
    onClick: () => {
      knobMode = knobMode === 'Volume' ? 'Brightness' : 'Volume'
      showAlert(`Knob mode preview: ${knobMode} (scroll wheel over knob to adjust)`)
    },
    onWheel: (e: Event) => {
      e.preventDefault()
      const we = e as WheelEvent
      const delta = we.deltaY < 0 ? 1 : -1
      knobAngle += delta * 24
      knobEl?.style.setProperty('--knob-deg', `${knobAngle}deg`)
      if (knobMode === 'Brightness') {
        const next = Math.max(0, Math.min(5, draft.lighting.brightness + delta))
        if (next !== draft.lighting.brightness) {
          mutate(d => { d.lighting.brightness = next })
          if (activeTab === 'lighting') renderLighting()
        }
      }
    },
  }) as HTMLButtonElement
  plate.appendChild(knobEl)

  // Status LEDs (Num / Caps / Win)
  plate.appendChild(
    el(
      'div',
      { class: 'ind-leds', 'aria-hidden': 'true' },
      el('span', {}, el('i', { class: 'on' }), 'NUM'),
      el('span', {}, el('i', {}), 'CAP'),
      el('span', {}, el('i', { class: 'on' }), 'WIN'),
    ),
  )

  keyboardHost.appendChild(plate)
  updateKeyCaps()
}

function updateKeyCaps() {
  const layerMap = activeLayer === 'top' ? draft.keymapTop : draft.keymapFn
  for (const key of AK980_KEYS) {
    const btn = keyButtons.get(key.keyIndex)
    if (!btn) continue
    const override = layerMap[key.keyIndex]
    btn.classList.toggle('selected', activeTab === 'keys' && selectedKeyIndex === key.keyIndex)
    btn.classList.toggle('remapped', Boolean(override))
    btn.classList.toggle('tested', activeTab === 'performance' && testedKeys.has(key.keyIndex))
    const lblEl = btn.querySelector('.lbl')
    if (lblEl) {
      if (showRemappedLegends && override) {
        lblEl.textContent = describeKeyEntry(override, draft.macros).slice(0, 7)
      } else {
        lblEl.textContent = key.label
      }
    }
  }
}

function applyPaint(key: AK980Key) {
  if (paintTool === 'eyedrop') {
    const c = draft.perKey[key.lightIndex]
    if (c) brushHex = rgbToHex(c)
    renderPaint()
    return
  }
  mutate(d => {
    d.lighting.effect = EFFECT_PER_KEY
    if (paintTool === 'erase') delete d.perKey[key.lightIndex]
    else d.perKey[key.lightIndex] = hexToRgb(brushHex)
  })
  renderPaint()
}

// --- TFT Canvas Rendering ---

function drawTemplateToScreen() {
  const ctx = screenCanvas.getContext('2d')!
  const frame = renderCardTemplate(ctx, screenTemplate, screenTitle, screenSub)
  tftLiveCanvas.getContext('2d')!.drawImage(screenCanvas, 0, 0)
  screenFrames = [frame]
  screenPreviews = [screenCanvas.toDataURL('image/png')]
}

function syncTftClockOverlay() {
  if (!tftClockEl) return
  if (screenHasCustomImage) {
    tftClockEl.hidden = true
    return
  }
  tftClockEl.hidden = false
  const now = new Date()
  clear(tftClockEl)
  tftClockEl.appendChild(
    el('strong', {}, now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })),
  )
  tftClockEl.appendChild(
    el('small', {}, `${now.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${client.info?.label.split(' ')[0] ?? 'PREVIEW'}`),
  )
}

// --- Review Changes Modal ---

function openReviewModal() {
  const lines = diffProfiles(baselineProfile, draft)
  clear(reviewBody)
  if (!lines.length) {
    reviewBody.appendChild(el('p', { class: 'muted' }, 'No unsaved changes compared to your last applied baseline.'))
  } else {
    const table = el('table', { class: 'diff-table' })
    table.appendChild(
      el('thead', {}, el('tr', {}, el('th', {}, 'Section'), el('th', {}, 'Item'), el('th', {}, 'Before'), el('th', {}, 'After'))),
    )
    const tbody = el('tbody')
    for (const line of lines) {
      tbody.appendChild(
        el(
          'tr',
          {},
          el('td', { class: 'muted' }, line.section),
          el('td', {}, el('strong', {}, line.label)),
          el('td', { class: 'mono muted' }, line.before),
          el('td', { class: 'mono log-ok' }, line.after),
        ),
      )
    }
    table.appendChild(tbody)
    reviewBody.appendChild(table)
  }
  reviewDialog.showModal()
}

async function performApply() {
  if (!client.connected) {
    showAlert('Preview mode: Connect your AJAZZ AK980 V2 first (desktop Chrome, Edge, or Brave).')
    return
  }
  if (!client.isWriteUnlocked) {
    showAlert('Writes are locked for safety. Click "Unlock Writes" in the header first.')
    return
  }
  try {
    addBackup(baselineProfile, `Pre-apply backup (${client.info?.label ?? 'unknown'})`)
    applyBtn.disabled = true
    await client.applyProfile(draft, step => { applyLabel.textContent = step })
    if (client.info?.transport === 'wiredV2') {
      await client.readLighting().catch(() => null)
    }
    baselineProfile = structuredClone(draft)
    updateDiffBadge()
    showAlert('Applied settings to your AJAZZ AK980 V2!')
  } catch (err) {
    showAlert(err instanceof Error ? err.message : String(err))
  } finally {
    applyBtn.disabled = false
    updateDiffBadge()
  }
}

// --- Tab Renderers ---

function renderLighting() {
  const host = document.getElementById('tab-lighting')!
  clear(host)
  const ef = EFFECT_BY_ID.get(draft.lighting.effect) ?? EFFECTS[0]

  const grid = el('div', { class: 'effect-grid' })
  for (const item of EFFECTS) {
    grid.appendChild(
      el(
        'button',
        {
          type: 'button',
          class: `effect-btn ${draft.lighting.effect === item.id ? 'active' : ''}`,
          onClick: () => {
            liveMode = 'off'
            mutate(d => { d.lighting.effect = item.id })
            renderLighting()
          },
        },
        item.name,
      ),
    )
  }

  const brightInput = el('input', {
    id: 'brightSlider',
    type: 'range',
    min: 0,
    max: 5,
    step: 1,
    value: draft.lighting.brightness,
    onInput: (e: Event) => {
      const inp = e.target as HTMLInputElement
      syncSlider(inp)
      mutate(d => { d.lighting.brightness = Number(inp.value) }, true)
      brightOut.textContent = `${inp.value} / 5`
    },
  }) as HTMLInputElement
  const brightOut = el('output', { class: 'mono' }, `${draft.lighting.brightness} / 5`)
  syncSlider(brightInput)

  const speedInput = el('input', {
    id: 'speedSlider',
    type: 'range',
    min: 0,
    max: 5,
    step: 1,
    value: draft.lighting.speed,
    disabled: !ef.hasSpeed,
    onInput: (e: Event) => {
      const inp = e.target as HTMLInputElement
      syncSlider(inp)
      mutate(d => { d.lighting.speed = Number(inp.value) }, true)
      speedOut.textContent = `${inp.value} / 5`
    },
  }) as HTMLInputElement
  const speedOut = el('output', { class: 'mono' }, `${draft.lighting.speed} / 5`)
  syncSlider(speedInput)

  const colorPicker = el('input', {
    type: 'color',
    value: rgbToHex(draft.lighting.rgb),
    'aria-label': 'Effect color',
    onInput: (e: Event) => {
      const val = (e.target as HTMLInputElement).value
      mutate(d => {
        d.lighting.colorful = false
        d.lighting.rgb = hexToRgb(val)
      }, true)
    },
  }) as HTMLInputElement

  const swatches = el('div', { class: 'swatches' })
  for (const hex of SWATCHES.slice(0, 11)) {
    const active = !draft.lighting.colorful && rgbToHex(draft.lighting.rgb).toLowerCase() === hex.toLowerCase()
    swatches.appendChild(
      el('button', {
        type: 'button',
        class: `swatch ${active ? 'active' : ''}`,
        style: `background:${hex};`,
        'aria-label': `Color ${hex}`,
        onClick: () => {
          mutate(d => {
            d.lighting.colorful = false
            d.lighting.rgb = hexToRgb(hex)
          })
          renderLighting()
        },
      }),
    )
  }

  host.appendChild(
    el(
      'div',
      { class: 'grid-2' },
      el('div', { class: 'card' }, el('h2', {}, 'Lighting Effects (19 Verified + Per-Key)'), grid),
      el(
        'div',
        { class: 'card' },
        el('h2', {}, `${ef.name} Controls`),
        el('div', { class: 'slider-row' }, el('label', { for: 'brightSlider' }, 'Brightness'), brightInput, brightOut),
        el('div', { class: 'slider-row' }, el('label', { for: 'speedSlider' }, 'Speed'), speedInput, speedOut),
        el(
          'div',
          { class: 'row', style: 'margin:12px 0;' },
          el('span', { class: 'muted' }, 'Color mode:'),
          el('button', {
            type: 'button',
            class: `small ${!draft.lighting.colorful ? 'active' : ''}`,
            onClick: () => { mutate(d => { d.lighting.colorful = false }); renderLighting() },
          }, 'Solid'),
          el('button', {
            type: 'button',
            class: `small ${draft.lighting.colorful ? 'active' : ''}`,
            onClick: () => { mutate(d => { d.lighting.colorful = true }); renderLighting() },
          }, 'Colorful'),
          el('button', {
            type: 'button',
            class: `small ${draft.lighting.direction === 0 ? 'active' : ''}`,
            disabled: !ef.hasDirection,
            onClick: () => { mutate(d => { d.lighting.direction = 0 }); renderLighting() },
          }, 'Dir →'),
          el('button', {
            type: 'button',
            class: `small ${draft.lighting.direction === 1 ? 'active' : ''}`,
            disabled: !ef.hasDirection,
            onClick: () => { mutate(d => { d.lighting.direction = 1 }); renderLighting() },
          }, 'Dir ←'),
        ),
        el('div', { class: 'row', style: 'margin-top:10px;' }, colorPicker, swatches),
      ),
    ),
  )
}

function renderKeys() {
  const host = document.getElementById('tab-keys')!
  clear(host)
  const key = KEY_BY_INDEX.get(selectedKeyIndex) ?? AK980_KEYS[0]
  const layerMap = activeLayer === 'top' ? draft.keymapTop : draft.keymapFn
  const currentEntry = layerMap[key.keyIndex] ?? defaultKeyEntry(key)

  const cats: (ActionOption['category'] | 'Macros' | 'Sequence')[] = [
    'Keys', 'Modifiers', 'Media', 'Mouse', 'Shortcuts', 'System', 'Macros', 'Sequence',
  ]
  const catBar = el('div', { class: 'row', style: 'margin:10px 0;' })
  for (const c of cats) {
    catBar.appendChild(
      el('button', {
        type: 'button',
        class: `small ${actionCategory === c ? 'active' : ''}`,
        onClick: () => { actionCategory = c; renderKeys() },
      }, c),
    )
  }

  // Modifier combo bar for Keys category
  const modBar = el('div', { class: 'row', style: 'margin-bottom:8px;' })
  if (actionCategory === 'Keys') {
    const mods: [number, string][] = [[0x01, 'Ctrl'], [0x02, 'Shift'], [0x04, 'Alt'], [0x08, 'Win']]
    modBar.appendChild(el('span', { class: 'muted' }, 'Hold with key:'))
    for (const [bit, label] of mods) {
      const cb = el('input', {
        type: 'checkbox',
        checked: Boolean(modMask & bit),
        onChange: () => {
          modMask ^= bit
          renderKeys()
        },
      })
      modBar.appendChild(el('label', { class: 'mod-chip' }, cb, label))
    }
  }

  const actionArea = el('div', {})
  if (actionCategory === 'Macros') {
    const modeRow = el(
      'div',
      { class: 'row', style: 'margin-bottom:10px;' },
      el('select', {
        onChange: (e: Event) => { macroMode = Number((e.target as HTMLSelectElement).value); renderKeys() },
      },
      el('option', { value: 0, selected: macroMode === 0 }, 'Play Once'),
      el('option', { value: 1, selected: macroMode === 1 }, 'Repeat N times'),
      el('option', { value: 2, selected: macroMode === 2 }, 'Toggle loop'),
      el('option', { value: 3, selected: macroMode === 3 }, 'Hold to play'),
      ),
      macroMode === 1
        ? el('input', {
            type: 'number',
            min: 1,
            max: 255,
            value: macroRepeatCount,
            class: 'delay-input',
            onChange: (e: Event) => { macroRepeatCount = Math.max(1, Math.min(255, Number((e.target as HTMLInputElement).value))) },
          })
        : null,
    )
    actionArea.appendChild(modeRow)
    const grid = el('div', { class: 'action-grid' })
    if (!draft.macros.length) {
      grid.appendChild(el('p', { class: 'muted' }, 'Create a macro in the Macros tab first.'))
    } else {
      draft.macros.forEach((m, idx) => {
        grid.appendChild(
          el('button', {
            type: 'button',
            class: 'small',
            disabled: Boolean(key.protected),
            onClick: () => {
              mutate(d => {
                const target = activeLayer === 'top' ? d.keymapTop : d.keymapFn
                target[key.keyIndex] = [0x06, idx, macroMode, macroMode === 1 ? macroRepeatCount : 0]
              })
              renderKeys()
            },
          }, m.name),
        )
      })
    }
    actionArea.appendChild(grid)
  } else if (actionCategory === 'Sequence') {
    const pickers = el('div', { class: 'row', style: 'margin-bottom:10px;' })
    const keyOpts = AK980_KEYS.filter(k => k.hid >= 0x04 && k.hid <= 0x63)
    for (let slot = 0; slot < 3; slot++) {
      const sel = el(
        'select',
        {
          onChange: (e: Event) => { seqInputs[slot] = Number((e.target as HTMLSelectElement).value) },
        },
        el('option', { value: 0, selected: seqInputs[slot] === 0 }, '—'),
        ...keyOpts.map(k => el('option', { value: k.hid, selected: seqInputs[slot] === k.hid }, k.label)),
      )
      pickers.appendChild(sel)
    }
    actionArea.appendChild(el('p', { class: 'muted' }, 'Taps up to 3 keys one after another (protocol entry 0x07):'))
    actionArea.appendChild(pickers)
    actionArea.appendChild(
      el('button', {
        type: 'button',
        class: 'small primary',
        disabled: Boolean(key.protected),
        onClick: () => {
          mutate(d => {
            const target = activeLayer === 'top' ? d.keymapTop : d.keymapFn
            target[key.keyIndex] = [0x07, seqInputs[0], seqInputs[1], seqInputs[2]]
          })
          renderKeys()
        },
      }, 'Assign Sequence'),
    )
  } else {
    const actionGrid = el('div', { class: 'action-grid' })
    const q = actionSearch.trim().toLowerCase()
    const list = ACTION_CATALOG.filter(a => (q ? a.label.toLowerCase().includes(q) : a.category === actionCategory))
    for (const opt of list) {
      actionGrid.appendChild(
        el('button', {
          type: 'button',
          class: 'small',
          disabled: Boolean(key.protected),
          onClick: () => {
            mutate(d => {
              const target = activeLayer === 'top' ? d.keymapTop : d.keymapFn
              const entry: KeyEntry = [...opt.entry] as KeyEntry
              if (opt.category === 'Keys' && entry[0] === 0x02 && modMask > 0) {
                entry[1] |= modMask
              }
              target[key.keyIndex] = entry
            })
            renderKeys()
          },
        }, opt.label),
      )
    }
    actionArea.appendChild(actionGrid)
  }

  const changedKeys = Object.keys(layerMap).map(Number)
  const changedRow = el('div', { class: 'row', style: 'margin-top:10px;' })
  for (const idx of changedKeys) {
    const k = KEY_BY_INDEX.get(idx)
    if (!k) continue
    changedRow.appendChild(
      el('button', {
        type: 'button',
        class: 'small',
        onClick: () => { selectedKeyIndex = idx; updateKeyCaps(); renderKeys() },
      }, `${k.label} → ${describeKeyEntry(layerMap[idx], draft.macros)}`),
    )
  }

  host.appendChild(
    el(
      'div',
      { class: 'grid-2' },
      el(
        'div',
        { class: 'card' },
        el(
          'div',
          { class: 'row-between' },
          el('h2', {}, 'Key Inspector'),
          el(
            'div',
            { class: 'row' },
            el('button', {
              type: 'button',
              class: `small ${activeLayer === 'top' ? 'active' : ''}`,
              onClick: () => { activeLayer = 'top'; updateKeyCaps(); renderKeys() },
            }, 'Base Layer'),
            el('button', {
              type: 'button',
              class: `small ${activeLayer === 'fn' ? 'active' : ''}`,
              onClick: () => { activeLayer = 'fn'; updateKeyCaps(); renderKeys() },
            }, 'FN Layer'),
          ),
        ),
        el('p', {}, el('strong', {}, key.label), ` · index ${key.keyIndex} · HID 0x${key.hid.toString(16).toUpperCase()}`),
        el('p', { class: 'muted' }, `Assigned: ${describeKeyEntry(currentEntry, draft.macros)}`),
        key.protected
          ? el('p', { class: 'log-warn' }, 'Protected key: FN stays reserved so you never lose layer access.')
          : el(
              'button',
              {
                type: 'button',
                class: 'small ghost',
                onClick: () => {
                  mutate(d => {
                    const target = activeLayer === 'top' ? d.keymapTop : d.keymapFn
                    delete target[key.keyIndex]
                  })
                  renderKeys()
                },
              },
              'Restore Default',
            ),
        changedKeys.length ? el('h3', { style: 'margin-top:14px;' }, 'Overrides on this layer') : null,
        changedKeys.length ? changedRow : null,
      ),
      el(
        'div',
        { class: 'card' },
        el(
          'div',
          { class: 'row-between' },
          el('h2', {}, 'Assign Action'),
          el('input', {
            type: 'search',
            placeholder: 'Search actions...',
            value: actionSearch,
            'aria-label': 'Search key actions',
            onInput: (e: Event) => {
              actionSearch = (e.target as HTMLInputElement).value
              renderKeys()
            },
          }),
        ),
        catBar,
        actionCategory === 'Keys' ? modBar : null,
        actionArea,
      ),
    ),
  )
}

function renderPaint() {
  const host = document.getElementById('tab-paint')!
  clear(host)
  const paintedCount = Object.keys(draft.perKey).length

  const picker = el('input', {
    type: 'color',
    value: brushHex,
    'aria-label': 'Brush color',
    onInput: (e: Event) => { brushHex = (e.target as HTMLInputElement).value },
  }) as HTMLInputElement

  const swatches = el('div', { class: 'swatches' })
  for (const hex of SWATCHES) {
    swatches.appendChild(
      el('button', {
        type: 'button',
        class: `swatch ${brushHex.toLowerCase() === hex.toLowerCase() ? 'active' : ''}`,
        style: `background:${hex};border-color:${hex === '#000000' ? 'var(--edge)' : 'transparent'};`,
        'aria-label': `Brush ${hex}`,
        onClick: () => { brushHex = hex; paintTool = 'paint'; renderPaint() },
      }),
    )
  }

  const paintGroup = (indices: number[]) => {
    mutate(d => {
      d.lighting.effect = EFFECT_PER_KEY
      for (const idx of indices) {
        const k = KEY_BY_INDEX.get(idx)
        if (k) d.perKey[k.lightIndex] = hexToRgb(brushHex)
      }
    })
    renderPaint()
  }

  host.appendChild(
    el(
      'div',
      { class: 'grid-2' },
      el(
        'div',
        { class: 'card' },
        el('div', { class: 'row-between' }, el('h2', {}, 'Per-Key RGB Canvas'), el('span', { class: 'muted mono' }, `${paintedCount} / 97 painted`)),
        el(
          'div',
          { class: 'row', style: 'margin-bottom:12px;' },
          ...(['paint', 'erase', 'eyedrop'] as const).map(tool =>
            el('button', {
              type: 'button',
              class: `small ${paintTool === tool ? 'active' : ''}`,
              onClick: () => { paintTool = tool; renderPaint() },
            }, tool === 'paint' ? 'Paint' : tool === 'erase' ? 'Erase' : 'Eyedropper'),
          ),
          el('button', {
            type: 'button',
            class: `small ${typePaint ? 'active' : ''}`,
            onClick: () => { typePaint = !typePaint; renderPaint() },
          }, typePaint ? 'Paint by Typing: ON' : 'Paint by Typing: OFF'),
        ),
        el('div', { class: 'row' }, picker, swatches),
        el('p', { class: 'muted', style: 'margin-top:10px;' }, 'Click or drag across keys above. Painting switches the mode to Per-Key RGB (0x80).'),
      ),
      el(
        'div',
        { class: 'card' },
        el('h2', {}, 'Quick Groups'),
        el(
          'div',
          { class: 'row' },
          el('button', { type: 'button', class: 'small', onClick: () => paintGroup([39, 56, 57, 58]) }, 'WASD'),
          el('button', { type: 'button', class: 'small', onClick: () => paintGroup([101, 99, 100, 102]) }, 'Arrows'),
          el('button', { type: 'button', class: 'small', onClick: () => paintGroup([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) }, 'F1–F12'),
          el('button', { type: 'button', class: 'small', onClick: () => paintGroup([32, 33, 34, 122, 50, 51, 52, 123, 68, 69, 70, 86, 87, 88, 106, 104, 105]) }, 'Numpad'),
          el('button', { type: 'button', class: 'small', onClick: () => paintGroup(AK980_KEYS.map(k => k.keyIndex)) }, 'Fill All'),
          el('button', {
            type: 'button',
            class: 'small danger',
            onClick: () => { mutate(d => { d.perKey = {} }); renderPaint() },
          }, 'Clear All'),
        ),
      ),
    ),
  )
}

function stopStreams() {
  streamingLive = false
  if (liveTimer !== null) {
    window.clearInterval(liveTimer)
    liveTimer = null
  }
  if (musicTimer !== null) {
    window.clearInterval(musicTimer)
    musicTimer = null
  }
  musicAnalyzer.stop()
}

function renderLive() {
  const host = document.getElementById('tab-live')!
  clear(host)
  const modes: { id: LiveMode; label: string }[] = [
    { id: 'off', label: 'Off (Built-in)' },
    { id: 'rainbow', label: 'Rainbow Wave' },
    { id: 'audio', label: 'Audio Spectrum' },
    { id: 'aurora', label: 'Aurora' },
    { id: 'fire', label: 'Fire' },
    { id: 'ocean', label: 'Ocean' },
    { id: 'matrix', label: 'Matrix Rain' },
    { id: 'pulse', label: 'Pulse' },
  ]

  const modeRow = el('div', { class: 'row', style: 'margin-bottom:12px;' })
  for (const m of modes) {
    modeRow.appendChild(
      el('button', {
        type: 'button',
        class: `small ${liveMode === m.id ? 'active' : ''}`,
        onClick: () => { liveMode = m.id; renderLive() },
      }, m.label),
    )
  }

  const audioRow = el(
    'div',
    { class: 'row', style: 'margin-bottom:10px;' },
    el('span', { class: 'muted' }, 'Audio source:'),
    ...([
      ['demo', 'Demo Wave'],
      ['mic', 'Microphone'],
      ['system', 'Tab / System Audio'],
    ] as const).map(([src, label]) =>
      el('button', {
        type: 'button',
        class: `small ${audioSource === src ? 'active' : ''}`,
        onClick: async () => {
          audioSource = src
          if (src === 'demo') {
            musicAnalyzer.stop()
          } else {
            try {
              await musicAnalyzer.start(src)
              liveMode = 'audio'
              showAlert(`Listening to ${label} for Music Rhythm & Audio Spectrum.`)
            } catch (err) {
              audioSource = 'demo'
              showAlert(err instanceof Error ? err.message : String(err))
            }
          }
          renderLive()
        },
      }, label),
    ),
  )

  const gainInput = el('input', {
    id: 'gainSlider',
    type: 'range',
    min: 0.4,
    max: 2.2,
    step: 0.1,
    value: musicGain,
    onInput: (e: Event) => {
      const inp = e.target as HTMLInputElement
      syncSlider(inp)
      musicGain = Number(inp.value)
      gainOut.textContent = `${Math.round(musicGain * 100)}%`
    },
  }) as HTMLInputElement
  const gainOut = el('output', { class: 'mono' }, `${Math.round(musicGain * 100)}%`)
  syncSlider(gainInput)

  const streamBtn = el(
    'button',
    {
      type: 'button',
      class: streamingLive ? 'danger' : 'primary',
      onClick: () => {
        if (streamingLive) {
          stopStreams()
          renderLive()
          return
        }
        if (!client.connected || !client.isWriteUnlocked) {
          showAlert('Connect over USB-C and unlock writes to stream real-time lighting to the keyboard.')
          return
        }
        if (liveMode === 'off') liveMode = 'rainbow'
        streamingLive = true
        liveTimer = window.setInterval(async () => {
          const sample = liveMode === 'audio' ? musicAnalyzer.sample(performance.now() / 1000, musicGain) : undefined
          const frame = computeFrame(draft.lighting, draft.perKey, performance.now() / 1000, liveMode, undefined, sample)
          try {
            await client.sendRealtimeFrame(frame)
          } catch {
            stopStreams()
            renderLive()
          }
        }, 55)
        renderLive()
      },
    },
    streamingLive ? 'Stop USB-C Stream' : 'Stream to Keyboard (USB-C)',
  )

  const musicBtn = el(
    'button',
    {
      type: 'button',
      class: musicTimer !== null ? 'danger' : 'primary',
      onClick: () => {
        if (musicTimer !== null) {
          stopStreams()
          renderLive()
          return
        }
        if (client.info?.transport !== 'wireless' || !client.isWriteUnlocked) {
          showAlert('Music Rhythm Bars require the 2.4 GHz dongle with writes unlocked.')
          return
        }
        musicTimer = window.setInterval(async () => {
          const { bars } = musicAnalyzer.sample(performance.now() / 1000, musicGain)
          try {
            await client.sendMusicRhythmFrame(musicScheme, musicBg, Math.round(musicGain * 100), bars)
          } catch {
            stopStreams()
            renderLive()
          }
        }, 35)
        renderLive()
      },
    },
    musicTimer !== null ? 'Stop Music Rhythm' : 'Start Music Rhythm (2.4G)',
  )

  const schemeSel = el(
    'select',
    { onChange: (e: Event) => { musicScheme = Number((e.target as HTMLSelectElement).value) } },
    ...MUSIC_SCHEMES.map(s => el('option', { value: s.id, selected: s.id === musicScheme }, s.name)),
  )
  const bgSel = el(
    'select',
    { onChange: (e: Event) => { musicBg = Number((e.target as HTMLSelectElement).value) } },
    ...MUSIC_BACKGROUNDS.map(b => el('option', { value: b.id, selected: b.id === musicBg }, b.name)),
  )

  host.appendChild(
    el(
      'div',
      { class: 'grid-2' },
      el(
        'div',
        { class: 'card' },
        el('h2', {}, 'Live Effects (USB-C Real-Time Stream)'),
        modeRow,
        streamBtn,
        el('p', { class: 'muted', style: 'margin-top:10px;' }, 'Uses RAM command 04 20 in fixed RT_SLOTS order (~18 fps). Does not wear flash memory.'),
      ),
      el(
        'div',
        { class: 'card' },
        el('h2', {}, 'Music Rhythm (Real Audio + 2.4G Equalizer)'),
        audioRow,
        el('div', { class: 'slider-row' }, el('label', { for: 'gainSlider' }, 'Sensitivity'), gainInput, gainOut),
        el('div', { class: 'row', style: 'margin-bottom:10px;' }, el('label', {}, 'Bars: ', schemeSel), el('label', {}, 'Bg: ', bgSel)),
        musicBtn,
      ),
    ),
  )
}

function textToMacroEvents(text: string): MacroEvent[] {
  const events: MacroEvent[] = []
  for (const ch of text) {
    const upper = ch.toUpperCase()
    const isLetter = upper >= 'A' && upper <= 'Z'
    const isShift = (isLetter && ch !== ch.toLowerCase()) || '~!@#$%^&*()_+{}|:"<>?'.includes(ch)
    let hid = 0
    if (ch === ' ') hid = 0x2c
    else if (ch === '\n') hid = 0x28
    else if (isLetter) hid = 0x04 + (upper.charCodeAt(0) - 65)
    else if (ch >= '1' && ch <= '9') hid = 0x1e + (ch.charCodeAt(0) - 49)
    else if (ch === '0') hid = 0x27
    if (!hid) continue
    if (isShift) events.push({ kind: 'key', code: 0xe1, down: true, delayMs: 12, label: 'LShift' })
    events.push(
      { kind: 'key', code: hid, down: true, delayMs: 16, label: HID_TO_LABEL[hid] ?? ch },
      { kind: 'key', code: hid, down: false, delayMs: 22, label: HID_TO_LABEL[hid] ?? ch },
    )
    if (isShift) events.push({ kind: 'key', code: 0xe1, down: false, delayMs: 15, label: 'LShift' })
  }
  return events
}

function runMacroPreview(m: Macro) {
  let elapsed = 0
  for (const ev of m.events) {
    setTimeout(() => {
      if (ev.kind === 'key') {
        const k = AK980_KEYS.find(x => x.hid === ev.code)
        if (k) {
          const btn = keyButtons.get(k.keyIndex)
          if (ev.down) {
            btn?.classList.add('pressed')
            activePresses.set(k.keyIndex, performance.now())
            switchAudio.play(k.keyIndex === 94)
          } else {
            btn?.classList.remove('pressed')
          }
        }
      }
    }, elapsed)
    elapsed += Math.max(10, ev.delayMs)
  }
}

function renderMacros() {
  const host = document.getElementById('tab-macros')!
  clear(host)
  const used = macroByteUsage(draft.macros)
  const pct = Math.min(100, Math.round((used / MACRO_MAX_BYTES) * 100))

  if (!activeMacroId && draft.macros.length) activeMacroId = draft.macros[0].id
  const active = draft.macros.find(m => m.id === activeMacroId) ?? null

  const list = el('div', { class: 'macro-list' })
  for (const m of draft.macros) {
    list.appendChild(
      el(
        'div',
        { class: 'macro-item' },
        el('button', {
          type: 'button',
          class: `small ${m.id === activeMacroId ? 'active' : 'ghost'}`,
          onClick: () => { activeMacroId = m.id; renderMacros() },
        }, `${m.name} (${m.events.length})`),
        el('div', { class: 'row' },
          el('button', {
            type: 'button',
            class: 'small ghost',
            onClick: () => { runMacroPreview(m); showAlert(`Playing preview of "${m.name}" on the keyboard above.`) },
          }, 'Play'),
          el('button', {
            type: 'button',
            class: 'small danger',
            onClick: () => {
              mutate(d => { d.macros = d.macros.filter(x => x.id !== m.id) })
              if (activeMacroId === m.id) activeMacroId = draft.macros[0]?.id ?? null
              renderMacros()
            },
          }, 'Del'),
        ),
      ),
    )
  }

  const editor = el('div', { class: 'card' })
  if (!active) {
    editor.appendChild(el('p', { class: 'muted' }, 'Create a macro to add key presses, text, mouse clicks, and delays.'))
  } else {
    const typeInput = el('input', { type: 'text', placeholder: 'Type text to generate steps...', style: 'flex:1;' }) as HTMLInputElement
    editor.appendChild(el('h2', {}, active.name))
    editor.appendChild(
      el(
        'div',
        { class: 'row', style: 'margin-bottom:8px;' },
        el('button', {
          type: 'button',
          class: `small ${recordingMacro ? 'danger' : 'primary'}`,
          onClick: () => { recordingMacro = !recordingMacro; renderMacros() },
        }, recordingMacro ? 'Stop Recording' : 'Record Keys'),
        el('button', {
          type: 'button',
          class: 'small',
          onClick: () => {
            mutate(d => {
              const target = d.macros.find(x => x.id === active.id)
              target?.events.push(
                { kind: 'mouse', code: 0x01, down: true, delayMs: 25, label: 'Left Click' },
                { kind: 'mouse', code: 0x01, down: false, delayMs: 25, label: 'Left Click' },
              )
            })
            renderMacros()
          },
        }, '+ Left Click'),
        el('button', {
          type: 'button',
          class: 'small ghost',
          onClick: () => {
            mutate(d => {
              const target = d.macros.find(x => x.id === active.id)
              if (target) target.events = []
            })
            renderMacros()
          },
        }, 'Clear'),
      ),
    )
    editor.appendChild(
      el(
        'div',
        { class: 'row', style: 'margin-bottom:10px;' },
        typeInput,
        el('button', {
          type: 'button',
          class: 'small',
          onClick: () => {
            const gen = textToMacroEvents(typeInput.value)
            if (!gen.length) return
            mutate(d => {
              const target = d.macros.find(x => x.id === active.id)
              target?.events.push(...gen)
            })
            renderMacros()
          },
        }, 'Add Text'),
      ),
    )
    const steps = el('div', { class: 'macro-list' })
    active.events.forEach((ev, idx) => {
      const delayInput = el('input', {
        type: 'number',
        min: 10,
        max: 65535,
        value: ev.delayMs,
        class: 'delay-input',
        title: 'Delay after this event (ms)',
        onChange: (e: Event) => {
          const val = Math.max(10, Math.min(65535, Number((e.target as HTMLInputElement).value) || 10))
          mutate(d => {
            const t = d.macros.find(x => x.id === active.id)
            if (t?.events[idx]) t.events[idx].delayMs = val
          })
        },
      })
      steps.appendChild(
        el(
          'div',
          { class: 'macro-item mono' },
          el('span', {}, `${ev.down ? '↓' : '↑'} ${ev.label ?? HID_TO_LABEL[ev.code] ?? `0x${ev.code.toString(16)}`}`),
          el(
            'div',
            { class: 'row' },
            delayInput,
            el('span', { class: 'muted' }, 'ms'),
            el('button', {
              type: 'button',
              class: 'small ghost',
              disabled: idx === 0,
              title: 'Move up',
              onClick: () => {
                mutate(d => {
                  const arr = d.macros.find(x => x.id === active.id)?.events
                  if (arr && idx > 0) [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]]
                })
                renderMacros()
              },
            }, '↑'),
            el('button', {
              type: 'button',
              class: 'small ghost',
              disabled: idx === active.events.length - 1,
              title: 'Move down',
              onClick: () => {
                mutate(d => {
                  const arr = d.macros.find(x => x.id === active.id)?.events
                  if (arr && idx < arr.length - 1) [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]]
                })
                renderMacros()
              },
            }, '↓'),
            el('button', {
              type: 'button',
              class: 'small ghost',
              title: 'Duplicate step',
              onClick: () => {
                mutate(d => {
                  const arr = d.macros.find(x => x.id === active.id)?.events
                  if (arr) arr.splice(idx + 1, 0, { ...ev })
                })
                renderMacros()
              },
            }, '+'),
            el('button', {
              type: 'button',
              class: 'small ghost',
              title: 'Delete step',
              onClick: () => {
                mutate(d => {
                  d.macros.find(x => x.id === active.id)?.events.splice(idx, 1)
                })
                renderMacros()
              },
            }, '×'),
          ),
        ),
      )
    })
    editor.appendChild(steps)
  }

  host.appendChild(
    el(
      'div',
      { class: 'grid-2' },
      el(
        'div',
        { class: 'card' },
        el(
          'div',
          { class: 'row-between' },
          el('h2', {}, 'Macros'),
          el('button', {
            type: 'button',
            class: 'small primary',
            onClick: () => {
              const id = `m-${Date.now()}`
              const m: Macro = { id, name: `Macro ${draft.macros.length + 1}`, events: [] }
              mutate(d => { d.macros.push(m) })
              activeMacroId = id
              renderMacros()
            },
          }, '+ New Macro'),
        ),
        el('div', { class: 'muted mono', style: 'margin:6px 0;' }, `Memory: ${used} / ${MACRO_MAX_BYTES} bytes (${pct}%)`),
        el('div', { class: 'progress-track', style: 'margin-bottom:12px;' }, el('div', { class: 'progress-fill', style: `width:${pct}%;` })),
        list,
      ),
      editor,
    ),
  )
}

function renderScreen() {
  const host = document.getElementById('tab-screen')!
  clear(host)

  const fileInput = el('input', {
    type: 'file',
    accept: 'image/*,.gif,.webp',
    onChange: async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      try {
        const set = await decodeImageFileToFrames(file)
        screenFrames = set.rgb565
        screenPreviews = set.previews
        screenDelayMs = set.delayMs
        screenHasCustomImage = true
        if (set.previews[0]) {
          const img = new Image()
          img.onload = () => {
            screenCanvas.getContext('2d')!.drawImage(img, 0, 0)
            tftLiveCanvas.getContext('2d')!.drawImage(img, 0, 0)
          }
          img.src = set.previews[0]
        }
        syncTftClockOverlay()
        showAlert(`Decoded ${set.rgb565.length} frame(s) from ${set.sourceName} (240×135 RGB565).`)
        renderScreen()
      } catch (err) {
        showAlert(err instanceof Error ? err.message : String(err))
      }
    },
  }) as HTMLInputElement

  const titleInput = el('input', {
    type: 'text',
    placeholder: 'Card title (e.g. AK980 V2)',
    value: screenTitle,
    onInput: (e: Event) => {
      screenTitle = (e.target as HTMLInputElement).value
      screenHasCustomImage = false
      drawTemplateToScreen()
      syncTftClockOverlay()
    },
  })
  const subInput = el('input', {
    type: 'text',
    placeholder: 'Subtitle (optional)',
    value: screenSub,
    onInput: (e: Event) => {
      screenSub = (e.target as HTMLInputElement).value
      screenHasCustomImage = false
      drawTemplateToScreen()
      syncTftClockOverlay()
    },
  })

  const delayInput = el('input', {
    id: 'delaySlider',
    type: 'range',
    min: 40,
    max: 500,
    step: 10,
    value: screenDelayMs,
    onInput: (e: Event) => {
      const inp = e.target as HTMLInputElement
      syncSlider(inp)
      screenDelayMs = Number(inp.value)
      delayOut.textContent = `${screenDelayMs} ms`
    },
  }) as HTMLInputElement
  const delayOut = el('output', { class: 'mono' }, `${screenDelayMs} ms`)
  syncSlider(delayInput)

  const filmstrip = el('div', { class: 'filmstrip' })
  for (const src of screenPreviews) {
    filmstrip.appendChild(el('img', { src, alt: 'Decoded screen frame' }))
  }

  const progFill = el('div', { class: 'progress-fill', style: `width:${screenUploadPct}%;` })
  const statusEl = el('div', { class: 'muted mono', style: 'margin:6px 0;' }, screenUploadStatus || `Estimated upload time: ~${estimateUploadSeconds(screenFrames.length || 1, client.info?.transport === 'wiredV2')}s (${screenFrames.length || 1} frame(s))`)

  host.appendChild(
    el(
      'div',
      { class: 'grid-2' },
      el(
        'div',
        { class: 'card' },
        el('h2', {}, '1.14" TFT Screen Studio (240×135)'),
        screenCanvas,
        screenPreviews.length > 1 ? filmstrip : null,
        el(
          'div',
          { class: 'row', style: 'margin-top:10px;' },
          ...(['clock', 'cyber', 'minimal', 'banner'] as const).map(tpl =>
            el('button', {
              type: 'button',
              class: `small ${screenTemplate === tpl ? 'active' : ''}`,
              onClick: () => {
                screenTemplate = tpl
                screenHasCustomImage = false
                drawTemplateToScreen()
                syncTftClockOverlay()
                renderScreen()
              },
            }, tpl[0].toUpperCase() + tpl.slice(1)),
          ),
        ),
        el('div', { class: 'row', style: 'margin-top:8px;' }, titleInput, subInput),
        el(
          'div',
          { class: 'row', style: 'margin-top:10px;' },
          el('button', {
            type: 'button',
            class: 'small primary',
            onClick: async () => {
              if (!client.connected || !client.isWriteUnlocked) {
                showAlert('Connect over USB-C and unlock writes to sync the TFT clock.')
                return
              }
              try {
                await client.syncClock(new Date())
                showAlert('Synced keyboard TFT clock to current browser time.')
              } catch (err) {
                showAlert(String(err))
              }
            },
          }, 'Sync Clock'),
        ),
      ),
      el(
        'div',
        { class: 'card' },
        el('h2', {}, 'Upload Image / Animated GIF (USB-C)'),
        el('div', { style: 'margin-bottom:10px;' }, fileInput),
        el('div', { class: 'slider-row' }, el('label', { for: 'delaySlider' }, 'Frame Delay'), delayInput, delayOut),
        statusEl,
        el('div', { class: 'progress-track', style: 'margin:10px 0;' }, progFill),
        el(
          'div',
          { class: 'row' },
          el('button', {
            type: 'button',
            class: 'primary',
            disabled: Boolean(screenAbort),
            onClick: async () => {
              if (!client.connected || !client.isWriteUnlocked) {
                showAlert('Connect over USB-C and unlock writes before uploading to the TFT screen.')
                return
              }
              screenAbort = new AbortController()
              renderScreen()
              try {
                await client.uploadScreen(
                  screenFrames,
                  screenDelayMs,
                  (pct, chunk, total) => {
                    screenUploadPct = pct
                    screenUploadStatus = `Uploading chunk ${chunk} / ${total} (${pct}%)`
                    progFill.style.width = `${pct}%`
                    statusEl.textContent = screenUploadStatus
                  },
                  screenAbort.signal,
                )
                screenUploadStatus = 'Upload complete!'
                showAlert('TFT screen upload completed!')
              } catch (err) {
                screenUploadStatus = err instanceof Error ? err.message : String(err)
                showAlert(screenUploadStatus)
              } finally {
                screenAbort = null
                renderScreen()
              }
            },
          }, 'Upload to TFT Screen'),
          screenAbort
            ? el('button', {
                type: 'button',
                class: 'danger',
                onClick: () => screenAbort?.abort(),
              }, 'Cancel Upload')
            : null,
        ),
        el('p', { class: 'muted', style: 'margin-top:10px;' }, 'Supports static PNG/JPG and multi-frame GIF/WebP (up to 140 frames, RGB565 LE, paced at ~140 ms per 4 KB chunk).'),
      ),
    ),
  )
}

function renderPerformance() {
  const host = document.getElementById('tab-performance')!
  clear(host)

  const sleepSel = el(
    'select',
    { onChange: (e: Event) => mutate(d => { d.system.sleep = Number((e.target as HTMLSelectElement).value) }) },
    ...([[0, 'Never'], [1, '1 minute'], [2, '5 minutes'], [3, '30 minutes']] as const).map(([val, label]) =>
      el('option', { value: val, selected: draft.system.sleep === val }, label),
    ),
  )

  const levelSel = el(
    'select',
    { onChange: (e: Event) => mutate(d => { d.system.level = Number((e.target as HTMLSelectElement).value) }) },
    ...[1, 2, 3, 4, 5].map(v => el('option', { value: v, selected: draft.system.level === v }, `Level ${v}`)),
  )

  const newProfInput = el('input', { type: 'text', placeholder: 'New profile name...' }) as HTMLInputElement
  const importInput = el('input', {
    type: 'file',
    accept: 'application/json',
    hidden: true,
    onChange: async (e: Event) => {
      const f = (e.target as HTMLInputElement).files?.[0]
      if (!f) return
      try {
        const parsed = JSON.parse(await f.text()) as ProfileState
        if (!parsed.lighting || !parsed.system) throw new Error('Invalid profile JSON')
        const name = parsed.name || f.name.replace(/\.json$/i, '')
        profiles[name] = parsed
        activeProfileName = name
        draft = structuredClone(parsed)
        saveProfiles(profiles)
        renderProfileSelect()
        syncTheme()
        updateDiffBadge()
        showAlert(`Imported profile "${name}".`)
        renderPerformance()
      } catch (err) {
        showAlert(err instanceof Error ? err.message : String(err))
      }
    },
  }) as HTMLInputElement

  const backups = loadBackups()
  const backupList = el('div', { class: 'macro-list', style: 'margin-top:8px;' })
  if (!backups.length) {
    backupList.appendChild(el('p', { class: 'muted' }, 'No backups saved yet. One is saved automatically before each Apply.'))
  }
  for (const b of backups.slice(0, 6)) {
    backupList.appendChild(
      el(
        'div',
        { class: 'macro-item' },
        el('div', {}, el('strong', {}, b.note), el('div', { class: 'muted mono' }, new Date(b.at).toLocaleString())),
        el(
          'div',
          { class: 'row' },
          el('button', {
            type: 'button',
            class: 'small',
            onClick: () => {
              draft = structuredClone(b.profile)
              profiles[activeProfileName] = structuredClone(draft)
              saveProfiles(profiles)
              syncTheme()
              updateDiffBadge()
              updateKeyCaps()
              showAlert(`Restored backup from ${new Date(b.at).toLocaleTimeString()}.`)
            },
          }, 'Restore'),
          el('button', {
            type: 'button',
            class: 'small danger',
            onClick: () => { deleteBackup(b.id); renderPerformance() },
          }, '×'),
        ),
      ),
    )
  }

  const logBox = el('div', { class: 'log-box' })
  if (!logs.length) logBox.appendChild(el('span', { class: 'muted' }, 'No HID events yet. Connect your AK980 V2 to see diagnostics.'))
  for (const entry of logs.slice(0, 30)) {
    logBox.appendChild(el('div', { class: `log-${entry.level}` }, `[${entry.ts}] ${entry.message}`))
  }

  host.appendChild(
    el(
      'div',
      { class: 'grid-2' },
      el(
        'div',
        { class: 'card' },
        el('h2', {}, 'System & Key Tester'),
        el('div', { class: 'row', style: 'margin-bottom:10px;' }, el('label', {}, 'Wireless Sleep: ', sleepSel)),
        el('div', { class: 'row', style: 'margin-bottom:10px;' }, el('label', {}, 'Key Response: ', levelSel)),
        el(
          'div',
          { class: 'row', style: 'margin-bottom:12px;' },
          el('button', {
            type: 'button',
            class: `small ${!draft.system.fnToggle ? 'active' : ''}`,
            onClick: () => { mutate(d => { d.system.fnToggle = false }); renderPerformance() },
          }, 'FN Momentary'),
          el('button', {
            type: 'button',
            class: `small ${draft.system.fnToggle ? 'active' : ''}`,
            onClick: () => { mutate(d => { d.system.fnToggle = true }); renderPerformance() },
          }, 'FN Toggle'),
        ),
        el('h3', {}, `Key Tester (${testedKeys.size} / ${AK980_KEYS.length} tested)`),
        el('div', { class: 'row', style: 'margin-bottom:14px;' },
          el('button', {
            type: 'button',
            class: 'small ghost',
            onClick: () => { testedKeys.clear(); updateKeyCaps(); renderPerformance() },
          }, 'Reset Tester'),
          el('button', {
            type: 'button',
            class: 'small',
            onClick: async () => {
              const res = await client.readLighting()
              if (!res) showAlert('Read-back is supported on FW 769/770 (0C45:8039) over USB-C.')
              else showAlert(`Read lighting back: Effect ${res[0]}, Brightness ${res[9]}/5, Speed ${res[10]}/5`)
            },
          }, 'Read Hardware (FW 769)'),
        ),
        el('h3', {}, 'Manage Profiles'),
        el('div', { class: 'row', style: 'margin-bottom:8px;' }, newProfInput,
          el('button', {
            type: 'button',
            class: 'small primary',
            onClick: () => {
              const name = newProfInput.value.trim()
              if (!name) return
              profiles[name] = { ...structuredClone(draft), name }
              activeProfileName = name
              draft = structuredClone(profiles[name])
              saveProfiles(profiles)
              renderProfileSelect()
              renderPerformance()
            },
          }, 'Duplicate'),
          el('button', {
            type: 'button',
            class: 'small danger',
            disabled: Object.keys(profiles).length <= 1,
            onClick: () => {
              delete profiles[activeProfileName]
              activeProfileName = Object.keys(profiles)[0]
              draft = structuredClone(profiles[activeProfileName])
              saveProfiles(profiles)
              renderProfileSelect()
              syncTheme()
              renderPerformance()
            },
          }, 'Delete Current'),
        ),
        el('div', { class: 'row' },
          importInput,
          el('button', { type: 'button', class: 'small', onClick: () => importInput.click() }, 'Import JSON'),
          el('button', {
            type: 'button',
            class: 'small',
            onClick: () => {
              const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' })
              const a = el('a', { href: URL.createObjectURL(blob), download: `ak980v2-${activeProfileName.toLowerCase().replace(/\s+/g, '-')}.json` })
              a.click()
            },
          }, 'Export JSON'),
        ),
      ),
      el(
        'div',
        { class: 'card' },
        el('h2', {}, `Backups (${backups.length}) & HID Diagnostics`),
        backupList,
        el('h3', { style: 'margin-top:14px;' }, 'Protocol Log'),
        logBox,
      ),
    ),
  )
}

function switchTab(tab: TabId) {
  activeTab = tab
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach(btn => {
    const on = btn.dataset.tab === tab
    btn.classList.toggle('on', on)
    btn.setAttribute('aria-selected', on ? 'true' : 'false')
  })
  document.querySelectorAll<HTMLElement>('.tab-panel').forEach(p => {
    p.hidden = p.id !== `tab-${tab}`
  })
  updateKeyCaps()
  if (tab === 'lighting') renderLighting()
  else if (tab === 'keys') renderKeys()
  else if (tab === 'paint') renderPaint()
  else if (tab === 'live') renderLive()
  else if (tab === 'macros') renderMacros()
  else if (tab === 'screen') renderScreen()
  else if (tab === 'performance') renderPerformance()
}

// --- Events ---

document.querySelectorAll<HTMLButtonElement>('.tab').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab as TabId))
})

connectBtn.addEventListener('click', async () => {
  hideAlert()
  if (client.connected) {
    stopStreams()
    await client.disconnect()
    updateConnectionUI()
    return
  }
  try {
    await client.connect()
    updateConnectionUI()
    showAlert('Connected in read-only mode. Click "Unlock Writes" when you are ready to apply changes.')
  } catch (err) {
    showAlert(err instanceof Error ? err.message : String(err))
  }
})

lockBtn.addEventListener('click', () => {
  client.setWriteUnlocked(!client.isWriteUnlocked)
  updateConnectionUI()
})

reviewBtn.addEventListener('click', openReviewModal)
reviewCloseBtn.addEventListener('click', () => reviewDialog.close())
reviewCancelBtn.addEventListener('click', () => reviewDialog.close())
reviewConfirmBtn.addEventListener('click', async () => {
  reviewDialog.close()
  await performApply()
})
applyBtn.addEventListener('click', performApply)

profileSelect.addEventListener('change', () => {
  activeProfileName = profileSelect.value
  draft = structuredClone(profiles[activeProfileName] ?? defaultProfile(activeProfileName))
  baselineProfile = structuredClone(draft)
  undoStack.length = 0
  redoStack.length = 0
  updateHistoryButtons()
  updateDiffBadge()
  syncTheme()
  updateKeyCaps()
  switchTab(activeTab)
})

themeSelect.addEventListener('change', () => {
  mutate(d => { d.theme = themeSelect.value as ProfileState['theme'] })
})

switchSoundSelect.addEventListener('change', () => {
  switchAudio.profile = switchSoundSelect.value as SwitchProfile
  if (switchAudio.profile !== 'off') switchAudio.play(false)
})

legendToggleBtn.addEventListener('click', () => {
  showRemappedLegends = !showRemappedLegends
  legendToggleBtn.textContent = showRemappedLegends ? 'Legends: Remapped' : 'Legends: Default'
  legendToggleBtn.setAttribute('aria-pressed', String(showRemappedLegends))
  updateKeyCaps()
})

undoBtn.addEventListener('click', () => {
  const prev = undoStack.pop()
  if (!prev) return
  redoStack.push(structuredClone(draft))
  draft = prev
  profiles[activeProfileName] = structuredClone(draft)
  saveProfiles(profiles)
  updateHistoryButtons()
  updateDiffBadge()
  syncTheme()
  updateKeyCaps()
  switchTab(activeTab)
})

redoBtn.addEventListener('click', () => {
  const next = redoStack.pop()
  if (!next) return
  undoStack.push(structuredClone(draft))
  draft = next
  profiles[activeProfileName] = structuredClone(draft)
  saveProfiles(profiles)
  updateHistoryButtons()
  updateDiffBadge()
  syncTheme()
  updateKeyCaps()
  switchTab(activeTab)
})

pauseBtn.addEventListener('click', () => {
  paused = !paused
  pauseBtn.textContent = paused ? 'Resume Preview' : 'Pause Preview'
})

alertDismiss.addEventListener('click', hideAlert)
window.addEventListener('pointerup', () => { isPainting = false })

window.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !recordingMacro) {
    e.preventDefault()
    undoBtn.click()
    return
  }
  const key = KEY_BY_CODE.get(e.code)
  if (!key) return
  if (!e.repeat) switchAudio.play(key.keyIndex === 94)
  activePresses.set(key.keyIndex, performance.now())
  keyButtons.get(key.keyIndex)?.classList.add('pressed')

  if (activeTab === 'performance') {
    testedKeys.add(key.keyIndex)
    updateKeyCaps()
  }
  if (activeTab === 'paint' && typePaint) {
    applyPaint(key)
  }
  if (recordingMacro && activeMacroId) {
    e.preventDefault()
    mutate(d => {
      const m = d.macros.find(x => x.id === activeMacroId)
      if (!m) return
      m.events.push(
        { kind: 'key', code: key.hid, down: true, delayMs: 25, label: key.label },
        { kind: 'key', code: key.hid, down: false, delayMs: 35, label: key.label },
      )
    })
    renderMacros()
  }
})

window.addEventListener('keyup', e => {
  const key = KEY_BY_CODE.get(e.code)
  if (key) keyButtons.get(key.keyIndex)?.classList.remove('pressed')
})

// Register PWA service worker for offline profile editing
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {})
}

// --- 60fps Lighting Loop ---

let lastClockSec = -1
function tick(nowMs: number) {
  if (!paused) {
    const sample = liveMode === 'audio' ? musicAnalyzer.sample(nowMs / 1000, musicGain) : undefined
    const frame = computeFrame(draft.lighting, draft.perKey, nowMs / 1000, liveMode, activePresses, sample)
    for (const key of AK980_KEYS) {
      const btn = keyButtons.get(key.keyIndex)
      if (!btn) continue
      const [r, g, b] = frame[key.lightIndex] ?? [0, 0, 0]
      if (r + g + b < 8) btn.style.setProperty('--led', 'transparent')
      else btn.style.setProperty('--led', `rgb(${r}, ${g}, ${b})`)
    }
  }
  const sec = Math.floor(nowMs / 1000)
  if (sec !== lastClockSec) {
    lastClockSec = sec
    syncTftClockOverlay()
  }
  requestAnimationFrame(tick)
}

// Init
renderProfileSelect()
syncTheme()
buildKeyboard()
drawTemplateToScreen()
updateConnectionUI()
updateHistoryButtons()
switchTab('lighting')
requestAnimationFrame(tick)
