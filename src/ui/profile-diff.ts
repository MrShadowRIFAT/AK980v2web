// Computes human-readable profile diffs for the Review Changes modal before Apply.

import { EFFECT_BY_ID, KEY_BY_INDEX, describeKeyEntry } from '../protocol/constants.ts'
import { rgbToHex, type ProfileState } from '../protocol/codecs.ts'

export type DiffLine = {
  section: 'Lighting' | 'Per-Key RGB' | 'Base Keymap' | 'FN Keymap' | 'Macros' | 'System'
  label: string
  before: string
  after: string
}

export function diffProfiles(base: ProfileState, next: ProfileState): DiffLine[] {
  const lines: DiffLine[] = []

  // Lighting
  if (JSON.stringify(base.lighting) !== JSON.stringify(next.lighting)) {
    const bEf = EFFECT_BY_ID.get(base.lighting.effect)?.name ?? `Effect ${base.lighting.effect}`
    const nEf = EFFECT_BY_ID.get(next.lighting.effect)?.name ?? `Effect ${next.lighting.effect}`
    if (bEf !== nEf) lines.push({ section: 'Lighting', label: 'Effect', before: bEf, after: nEf })
    if (base.lighting.brightness !== next.lighting.brightness) {
      lines.push({ section: 'Lighting', label: 'Brightness', before: `${base.lighting.brightness}/5`, after: `${next.lighting.brightness}/5` })
    }
    if (base.lighting.speed !== next.lighting.speed) {
      lines.push({ section: 'Lighting', label: 'Speed', before: `${base.lighting.speed}/5`, after: `${next.lighting.speed}/5` })
    }
    if (base.lighting.direction !== next.lighting.direction) {
      lines.push({ section: 'Lighting', label: 'Direction', before: base.lighting.direction ? 'Left' : 'Right', after: next.lighting.direction ? 'Left' : 'Right' })
    }
    if (base.lighting.colorful !== next.lighting.colorful || rgbToHex(base.lighting.rgb) !== rgbToHex(next.lighting.rgb)) {
      const bCol = base.lighting.colorful ? 'Colorful' : rgbToHex(base.lighting.rgb)
      const nCol = next.lighting.colorful ? 'Colorful' : rgbToHex(next.lighting.rgb)
      lines.push({ section: 'Lighting', label: 'Color', before: bCol, after: nCol })
    }
  }

  // Per-key RGB
  const pkKeys = new Set([...Object.keys(base.perKey), ...Object.keys(next.perKey)])
  let pkChanged = 0
  for (const k of pkKeys) {
    const num = Number(k)
    const b = base.perKey[num]
    const n = next.perKey[num]
    if (JSON.stringify(b) !== JSON.stringify(n)) pkChanged++
  }
  if (pkChanged > 0) {
    lines.push({
      section: 'Per-Key RGB',
      label: 'Painted keys',
      before: `${Object.keys(base.perKey).length} key(s)`,
      after: `${Object.keys(next.perKey).length} key(s) (${pkChanged} changed)`,
    })
  }

  // Keymaps
  const diffLayer = (
    section: 'Base Keymap' | 'FN Keymap',
    bMap: ProfileState['keymapTop'],
    nMap: ProfileState['keymapTop'],
  ) => {
    const indices = new Set([...Object.keys(bMap), ...Object.keys(nMap)].map(Number))
    for (const idx of indices) {
      const b = bMap[idx]
      const n = nMap[idx]
      if (JSON.stringify(b) === JSON.stringify(n)) continue
      const keyName = KEY_BY_INDEX.get(idx)?.label ?? `Key #${idx}`
      lines.push({
        section,
        label: keyName,
        before: b ? describeKeyEntry(b, base.macros) : 'Default',
        after: n ? describeKeyEntry(n, next.macros) : 'Default',
      })
    }
  }
  diffLayer('Base Keymap', base.keymapTop, next.keymapTop)
  diffLayer('FN Keymap', base.keymapFn, next.keymapFn)

  // Macros
  if (JSON.stringify(base.macros) !== JSON.stringify(next.macros)) {
    lines.push({
      section: 'Macros',
      label: 'Macro slots',
      before: `${base.macros.filter(m => m.events.length).length} active`,
      after: `${next.macros.filter(m => m.events.length).length} active`,
    })
  }

  // System
  const sleepLabels = ['Never', '1 min', '5 min', '30 min']
  if (base.system.sleep !== next.system.sleep) {
    lines.push({
      section: 'System',
      label: 'Sleep timer',
      before: sleepLabels[base.system.sleep] ?? String(base.system.sleep),
      after: sleepLabels[next.system.sleep] ?? String(next.system.sleep),
    })
  }
  if (base.system.level !== next.system.level) {
    lines.push({
      section: 'System',
      label: 'Key response',
      before: `Level ${base.system.level}`,
      after: `Level ${next.system.level}`,
    })
  }
  if (base.system.fnToggle !== next.system.fnToggle) {
    lines.push({
      section: 'System',
      label: 'FN key mode',
      before: base.system.fnToggle ? 'Toggle' : 'Momentary',
      after: next.system.fnToggle ? 'Toggle' : 'Momentary',
    })
  }

  return lines
}
