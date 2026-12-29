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
  rgbaToRgb565LE,
  type Macro,
  type ProfileState,
  type RGB,
} from './protocol/codecs.ts'
import { AK980Client, type LogEntry } from './hardware/webhid.ts'
import { computeFrame, type LiveMode } from './hardware/lighting-engine.ts'
import { clear, el } from './ui/el.ts'
import { addBackup, defaultProfile, loadBackups, loadProfiles, saveProfiles } from './ui/storage.ts'

const SWATCHES = [
  '#ffb85a', '#ff5a5f', '#ff8c42', '#ffd166',
  '#5be8ae', '#2ec4b6', '#4cc9f0', '#5e81ff',
  '#b57edc', '#ff70a6', '#ffffff', '#000000',
]

type TabId = 'lighting' | 'keys' | 'paint' | 'live' | 'macros' | 'screen' | 'performance'

const profiles = loadProfiles()
let activeProfileName = Object.keys(profiles)[0] || 'Default'
let draft: ProfileState = structuredClone(profiles[activeProfileName])
let baselineJson = JSON.stringify(draft)
const undoStack: ProfileState[] = []
const redoStack: ProfileState[] = []

let activeTab: TabId = 'lighting'
let activeLayer: 'top' | 'fn' = 'top'
let selectedKeyIndex = 38 // Q
let actionCategory: ActionOption['category'] | 'Macros' = 'Keys'
let actionSearch = ''
let paintTool: 'paint' | 'erase' | 'eyedrop' = 'paint'
let brushHex = '#5be8ae'
let isPainting = false
let typePaint = false
let paused = false
let liveMode: LiveMode = 'off'
let streamingLive = false
let liveTimer: number | null = null
let musicTimer: number | null = null
let musicScheme = 1
let musicBg = 0
let musicAmp = 100
let knobAngle = 0
let knobMode: 'Volume' | 'Brightness' = 'Volume'
let activeMacroId: string | null = null
let recordingMacro = false
let testedKeys = new Set<number>()
const activePresses = new Map<number, number>()
const logs: LogEntry[] = []

// Screen canvas state (240x135)
const screenCanvas = el('canvas', { width: SCREEN_WIDTH, height: SCREEN_HEIGHT, class: 'screen-preview' }) as HTMLCanvasElement
const tftLiveCanvas = el('canvas', { width: SCREEN_WIDTH, height: SCREEN_HEIGHT }) as HTMLCanvasElement
let screenHasCustomImage = false
let screenDelayMs = 120
let screenUploadPct = 0
let screenFrames: Uint8Array[] = []

// DOM handles
const statusBadge = document.getElementById('statusBadge')!
const lockBtn = document.getElementById('lockBtn') as HTMLButtonElement
const connectBtn = document.getElementById('connectBtn') as HTMLButtonElement
const profileSelect = document.getElementById('profileSelect') as HTMLSelectElement
const themeSelect = document.getElementById('themeSelect') as HTMLSelectElement
const undoBtn = document.getElementById('undoBtn') as HTMLButtonElement
const redoBtn = document.getElementById('redoBtn') as HTMLButtonElement
const applyBtn = document.getElementById('applyBtn') as HTMLButtonElement
const applyLabel = document.getElementById('applyLabel')!
const diffBadge = document.getElementById('diffBadge')!
const transportInfo = document.getElementById('transportInfo')!
const pauseBtn = document.getElementById('pauseBtn') as HTMLButtonElement
const alertBanner = document.getElementById('alertBanner')!
const alertText = document.getElementById('alertText')!
const alertDismiss = document.getElementById('alertDismiss') as HTMLButtonElement
const keyboardHost = document.getElementById('keyboard')!

const keyButtons = new Map<number, HTMLButtonElement>()
let tftClockEl: HTMLElement | null = null
let knobEl: HTMLButtonElement | null = null

const client = new AK980Client(entry => {
  logs.unshift(entry)
  if (logs.length > 80) logs.pop()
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

function countChanges(): number {
  const base = JSON.parse(baselineJson) as ProfileState
  let n = 0
  if (JSON.stringify(base.lighting) !== JSON.stringify(draft.lighting)) n++
  if (JSON.stringify(base.perKey) !== JSON.stringify(draft.perKey)) n++
  if (JSON.stringify(base.keymapTop) !== JSON.stringify(draft.keymapTop)) n++
  if (JSON.stringify(base.keymapFn) !== JSON.stringify(draft.keymapFn)) n++
  if (JSON.stringify(base.macros) !== JSON.stringify(draft.macros)) n++
  if (JSON.stringify(base.system) !== JSON.stringify(draft.system)) n++
  return n
}

function updateDiffBadge() {
  const n = countChanges()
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

  // Status LEDs (Caps / Num / Win)
  const leds = el(
    'div',
    { class: 'ind-leds', 'aria-hidden': 'true' },
    el('span', {}, el('i', { class: 'on' }), 'NUM'),
    el('span', {}, el('i', {}), 'CAP'),
    el('span', {}, el('i', { class: 'on' }), 'WIN'),
  )
  plate.appendChild(leds)

  keyboardHost.appendChild(plate)
  updateKeyCaps()
}

function updateKeyCaps() {
  const layerMap = activeLayer === 'top' ? draft.keymapTop : draft.keymapFn
  for (const key of AK980_KEYS) {
    const btn = keyButtons.get(key.keyIndex)
    if (!btn) continue
    btn.classList.toggle('selected', activeTab === 'keys' && selectedKeyIndex === key.keyIndex)
    btn.classList.toggle('remapped', Boolean(layerMap[key.keyIndex]))
    btn.classList.toggle('tested', activeTab === 'performance' && testedKeys.has(key.keyIndex))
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

function drawDefaultTftCanvas(noteText = 'AK980 V2') {
  const ctx = screenCanvas.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
  g.addColorStop(0, '#0a171c')
  g.addColorStop(1, '#16323a')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)

  ctx.strokeStyle = '#5be8ae55'
  ctx.lineWidth = 2
  ctx.strokeRect(8, 8, SCREEN_WIDTH - 16, SCREEN_HEIGHT - 16)

  const now = new Date()
  ctx.fillStyle = '#ffb85a'
  ctx.font = 'bold 38px monospace'
  ctx.textAlign = 'center'
  ctx.fillText(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }), SCREEN_WIDTH / 2, 66)

  ctx.fillStyle = '#cce0de'
  ctx.font = '14px sans-serif'
  ctx.fillText(now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }), SCREEN_WIDTH / 2, 92)

  ctx.fillStyle = '#5be8ae'
  ctx.font = 'bold 12px monospace'
  ctx.fillText(noteText, SCREEN_WIDTH / 2, 116)

  const lctx = tftLiveCanvas.getContext('2d')!
  lctx.drawImage(screenCanvas, 0, 0)
  screenFrames = [rgbaToRgb565LE(ctx.getImageData(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT).data)]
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

  const cats: (ActionOption['category'] | 'Macros')[] = ['Keys', 'Modifiers', 'Media', 'Mouse', 'Shortcuts', 'System', 'Macros']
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

  const actionGrid = el('div', { class: 'action-grid' })
  if (actionCategory === 'Macros') {
    if (!draft.macros.length) {
      actionGrid.appendChild(el('p', { class: 'muted' }, 'Create a macro in the Macros tab first.'))
    } else {
      draft.macros.forEach((m, idx) => {
        actionGrid.appendChild(
          el('button', {
            type: 'button',
            class: 'small',
            disabled: Boolean(key.protected),
            onClick: () => {
              mutate(d => {
                const target = activeLayer === 'top' ? d.keymapTop : d.keymapFn
                target[key.keyIndex] = [0x06, idx, 0x00, 0x00]
              })
              renderKeys()
            },
          }, m.name),
        )
      })
    }
  } else {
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
              target[key.keyIndex] = [...opt.entry] as KeyEntry
            })
            renderKeys()
          },
        }, opt.label),
      )
    }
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
        actionGrid,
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
        el('p', { class: 'muted', style: 'margin-top:10px;' }, 'Click or drag across keys on the keyboard above. Painting switches the mode to Per-Key RGB (0x80).'),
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
            onClick: () => {
              mutate(d => { d.perKey = {} })
              renderPaint()
            },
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
}

function renderLive() {
  const host = document.getElementById('tab-live')!
  clear(host)
  const modes: { id: LiveMode; label: string }[] = [
    { id: 'off', label: 'Off (Built-in)' },
    { id: 'rainbow', label: 'Rainbow Wave' },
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
          const frame = computeFrame(draft.lighting, draft.perKey, performance.now() / 1000, liveMode)
          try {
            await client.sendRealtimeFrame(frame)
          } catch {
            stopStreams()
            renderLive()
          }
        }, 55) // ~18fps, matches stock driver pacing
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
          const t = performance.now() / 1000
          const levels = Array.from({ length: 19 }, (_, i) =>
            Math.max(0, Math.min(6, Math.round(3 + 3 * Math.sin(t * 5.2 + i * 0.55)))),
          )
          try {
            await client.sendMusicRhythmFrame(musicScheme, musicBg, musicAmp, levels)
          } catch {
            stopStreams()
            renderLive()
          }
        }, 35)
        renderLive()
      },
    },
    musicTimer !== null ? 'Stop Music Rhythm' : 'Start Demo Equalizer (2.4G)',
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
        el('h2', {}, 'Music Rhythm Equalizer (2.4 GHz Dongle)'),
        el('div', { class: 'row', style: 'margin-bottom:10px;' }, el('label', {}, 'Bars: ', schemeSel), el('label', {}, 'Bg: ', bgSel)),
        musicBtn,
        el('p', { class: 'muted', style: 'margin-top:10px;' }, 'Sends command 0B 1C 00 with 19 bar levels (0–6) to the 2.4G receiver.'),
      ),
    ),
  )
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
        el('button', {
          type: 'button',
          class: 'small danger',
          onClick: () => {
            mutate(d => { d.macros = d.macros.filter(x => x.id !== m.id) })
            if (activeMacroId === m.id) activeMacroId = draft.macros[0]?.id ?? null
            renderMacros()
          },
        }, 'Delete'),
      ),
    )
  }

  const editor = el('div', { class: 'card' })
  if (!active) {
    editor.appendChild(el('p', { class: 'muted' }, 'Create a macro to add key presses, mouse clicks, and delays.'))
  } else {
    editor.appendChild(el('h2', {}, active.name))
    editor.appendChild(
      el(
        'div',
        { class: 'row', style: 'margin-bottom:10px;' },
        el('button', {
          type: 'button',
          class: `small ${recordingMacro ? 'danger' : 'primary'}`,
          onClick: () => {
            recordingMacro = !recordingMacro
            renderMacros()
          },
        }, recordingMacro ? 'Stop Recording' : 'Record Keys'),
        el('button', {
          type: 'button',
          class: 'small',
          onClick: () => {
            mutate(d => {
              const target = d.macros.find(x => x.id === active.id)
              if (!target) return
              target.events.push(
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
        }, 'Clear Steps'),
      ),
    )
    const steps = el('div', { class: 'macro-list' })
    active.events.forEach((ev, idx) => {
      steps.appendChild(
        el(
          'div',
          { class: 'macro-item mono' },
          el('span', {}, `${ev.down ? '↓' : '↑'} ${ev.label ?? HID_TO_LABEL[ev.code] ?? `0x${ev.code.toString(16)}`}`),
          el('span', { class: 'muted' }, `${ev.delayMs} ms`),
          el('button', {
            type: 'button',
            class: 'small ghost',
            onClick: () => {
              mutate(d => {
                const target = d.macros.find(x => x.id === active.id)
                target?.events.splice(idx, 1)
              })
              renderMacros()
            },
          }, '×'),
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
    accept: 'image/*',
    onChange: async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = () => {
        const ctx = screenCanvas.getContext('2d')!
        ctx.fillStyle = '#000'
        ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
        const scale = Math.max(SCREEN_WIDTH / img.width, SCREEN_HEIGHT / img.height)
        const w = img.width * scale
        const h = img.height * scale
        ctx.drawImage(img, (SCREEN_WIDTH - w) / 2, (SCREEN_HEIGHT - h) / 2, w, h)
        tftLiveCanvas.getContext('2d')!.drawImage(screenCanvas, 0, 0)
        screenHasCustomImage = true
        screenFrames = [rgbaToRgb565LE(ctx.getImageData(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT).data)]
        syncTftClockOverlay()
        URL.revokeObjectURL(url)
        showAlert(`Loaded ${file.name} scaled to 240×135 RGB565. Ready to upload over USB-C.`)
      }
      img.src = url
    },
  }) as HTMLInputElement

  const progFill = el('div', { class: 'progress-fill', style: `width:${screenUploadPct}%;` })

  host.appendChild(
    el(
      'div',
      { class: 'grid-2' },
      el(
        'div',
        { class: 'card' },
        el('h2', {}, '1.14" TFT Screen Preview (240×135)'),
        screenCanvas,
        el(
          'div',
          { class: 'row', style: 'margin-top:12px;' },
          el('button', {
            type: 'button',
            class: 'small',
            onClick: () => {
              screenHasCustomImage = false
              drawDefaultTftCanvas('AK980 V2 READY')
              syncTftClockOverlay()
            },
          }, 'Render Clock Card'),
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
        el('h2', {}, 'Upload Image (USB-C Only)'),
        el('div', { style: 'margin-bottom:10px;' }, fileInput),
        el('div', { class: 'progress-track', style: 'margin:10px 0;' }, progFill),
        el('button', {
          type: 'button',
          class: 'primary',
          onClick: async () => {
            if (!client.connected || !client.isWriteUnlocked) {
              showAlert('Connect over USB-C and unlock writes before uploading to the TFT screen.')
              return
            }
            try {
              await client.uploadScreen(screenFrames, screenDelayMs, pct => {
                screenUploadPct = pct
                progFill.style.width = `${pct}%`
              })
              showAlert('TFT screen upload completed!')
            } catch (err) {
              showAlert(String(err))
            }
          },
        }, 'Upload to TFT Screen'),
        el('p', { class: 'muted', style: 'margin-top:10px;' }, 'Uses RGB565 little-endian 4096-byte chunks (~140 ms pacing on 0C45:8009 MI_02 / 0C45:8039 MI_03).'),
      ),
    ),
  )
}

function renderPerformance() {
  const host = document.getElementById('tab-performance')!
  clear(host)

  const sleepSel = el(
    'select',
    {
      onChange: (e: Event) => mutate(d => { d.system.sleep = Number((e.target as HTMLSelectElement).value) }),
    },
    ...([
      [0, 'Never'],
      [1, '1 minute'],
      [2, '5 minutes'],
      [3, '30 minutes'],
    ] as const).map(([val, label]) => el('option', { value: val, selected: draft.system.sleep === val }, label)),
  )

  const levelSel = el(
    'select',
    {
      onChange: (e: Event) => mutate(d => { d.system.level = Number((e.target as HTMLSelectElement).value) }),
    },
    ...[1, 2, 3, 4, 5].map(v => el('option', { value: v, selected: draft.system.level === v }, `Level ${v}`)),
  )

  const logBox = el('div', { class: 'log-box' })
  if (!logs.length) logBox.appendChild(el('span', { class: 'muted' }, 'No HID events yet. Connect your AK980 V2 to see diagnostics.'))
  for (const entry of logs.slice(0, 30)) {
    logBox.appendChild(el('div', { class: `log-${entry.level}` }, `[${entry.ts}] ${entry.message}`))
  }

  const backups = loadBackups()

  host.appendChild(
    el(
      'div',
      { class: 'grid-2' },
      el(
        'div',
        { class: 'card' },
        el('h2', {}, 'System & Performance'),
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
        el('h3', {}, `Key Tester (${testedKeys.size} / ${AK980_KEYS.length} keys tested)`),
        el('p', { class: 'muted' }, 'Press any physical key on your keyboard while on this tab to highlight it green above.'),
        el('button', {
          type: 'button',
          class: 'small ghost',
          onClick: () => { testedKeys.clear(); updateKeyCaps(); renderPerformance() },
        }, 'Reset Key Tester'),
      ),
      el(
        'div',
        { class: 'card' },
        el(
          'div',
          { class: 'row-between', style: 'margin-bottom:8px;' },
          el('h2', { style: 'margin:0;' }, 'Backups & Diagnostics'),
          el('button', {
            type: 'button',
            class: 'small',
            onClick: () => {
              const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' })
              const a = el('a', { href: URL.createObjectURL(blob), download: `ak980v2-${activeProfileName.toLowerCase()}.json` })
              a.click()
            },
          }, 'Export JSON'),
        ),
        el('p', { class: 'muted' }, `Local snapshots saved: ${backups.length}`),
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

applyBtn.addEventListener('click', async () => {
  if (!client.connected) {
    showAlert('Preview mode: Connect your AJAZZ AK980 V2 first (desktop Chrome, Edge, or Brave).')
    return
  }
  if (!client.isWriteUnlocked) {
    showAlert('Writes are locked for safety. Click "Unlock Writes" in the header first.')
    return
  }
  try {
    addBackup(draft, `Before apply (${client.info?.label ?? 'unknown'})`)
    applyBtn.disabled = true
    await client.applyProfile(draft, step => { applyLabel.textContent = step })
    baselineJson = JSON.stringify(draft)
    updateDiffBadge()
    showAlert('Applied settings to your AJAZZ AK980 V2!')
  } catch (err) {
    showAlert(err instanceof Error ? err.message : String(err))
  } finally {
    applyBtn.disabled = false
    updateDiffBadge()
  }
})

profileSelect.addEventListener('change', () => {
  activeProfileName = profileSelect.value
  draft = structuredClone(profiles[activeProfileName] ?? defaultProfile(activeProfileName))
  baselineJson = JSON.stringify(draft)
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

// --- 60fps Lighting Loop ---

let lastClockSec = -1
function tick(nowMs: number) {
  if (!paused) {
    const frame = computeFrame(draft.lighting, draft.perKey, nowMs / 1000, liveMode, activePresses)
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
drawDefaultTftCanvas('AK980 V2')
updateConnectionUI()
updateHistoryButtons()
switchTab('lighting')
requestAnimationFrame(tick)
