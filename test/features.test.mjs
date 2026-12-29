import assert from 'node:assert/strict'
import test from 'node:test'

import { AK980_KEYS, describeKeyEntry } from '../src/protocol/constants.ts'
import { diffProfiles } from '../src/ui/profile-diff.ts'
import { computeFrame } from '../src/hardware/lighting-engine.ts'
import { estimateUploadSeconds } from '../src/ui/screen-studio.ts'

function baseProfile() {
  return {
    name: 'Test',
    lighting: { effect: 1, rgb: [255, 184, 90], colorful: false, brightness: 4, speed: 3, direction: 0 },
    perKey: {},
    keymapTop: {},
    keymapFn: {},
    macros: [{ id: 'm1', name: 'Copy Paste', events: [{ kind: 'key', code: 0x06, down: true, delayMs: 20 }] }],
    system: { sleep: 2, level: 2, fnToggle: false },
    theme: 'studio',
  }
}

test('describeKeyEntry formats macro repeat modes and multi-key sequences', () => {
  const macros = [{ name: 'Spam' }]
  assert.equal(describeKeyEntry([0x06, 0, 0, 0], macros), 'Macro: Spam')
  assert.equal(describeKeyEntry([0x06, 0, 1, 5], macros), 'Macro: Spam (×5)')
  assert.equal(describeKeyEntry([0x06, 0, 2, 0], macros), 'Macro: Spam (Toggle)')
  assert.equal(describeKeyEntry([0x06, 0, 3, 0], macros), 'Macro: Spam (Hold)')
  assert.equal(describeKeyEntry([0x07, 0x04, 0x05, 0x06]), 'Seq: A → B → C')
})

test('diffProfiles detects lighting, per-key, keymap, macro, and system changes', () => {
  const a = baseProfile()
  const b = baseProfile()
  assert.equal(diffProfiles(a, b).length, 0)

  b.lighting.brightness = 5
  b.perKey[38] = [0, 255, 128]
  b.keymapTop[38] = [0x02, 0x01, 0x06, 0x00]
  b.system.fnToggle = true
  b.macros.push({ id: 'm2', name: 'New', events: [{ kind: 'mouse', code: 1, down: true, delayMs: 25 }] })

  const lines = diffProfiles(a, b)
  assert.ok(lines.some(l => l.section === 'Lighting' && l.label === 'Brightness'))
  assert.ok(lines.some(l => l.section === 'Per-Key RGB'))
  assert.ok(lines.some(l => l.section === 'Base Keymap' && l.label === 'Q'))
  assert.ok(lines.some(l => l.section === 'System' && l.label === 'FN key mode'))
  assert.ok(lines.some(l => l.section === 'Macros'))
})

test('computeFrame renders audio spectrum bars across all 97 AK980 V2 keys', () => {
  const audio = { bars: Array.from({ length: 19 }, (_, i) => i % 7), bass: 0.8, energy: 0.6 }
  const frame = computeFrame(
    { effect: 1, rgb: [255, 255, 255], colorful: false, brightness: 5, speed: 3, direction: 0 },
    {},
    1.2,
    'audio',
    undefined,
    audio,
  )
  assert.equal(Object.keys(frame).length, AK980_KEYS.length)
  for (const k of AK980_KEYS) {
    const [r, g, b] = frame[k.lightIndex]
    assert.ok(r >= 0 && r <= 255 && g >= 0 && g <= 255 && b >= 0 && b <= 255)
  }
})

test('estimateUploadSeconds scales with frame count for standard and FW 769', () => {
  const oneStd = estimateUploadSeconds(1, false)
  const tenStd = estimateUploadSeconds(10, false)
  const tenV2 = estimateUploadSeconds(10, true)
  assert.ok(oneStd >= 1)
  assert.ok(tenStd > oneStd)
  assert.ok(tenV2 >= tenStd)
})
