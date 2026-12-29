import assert from 'node:assert/strict'
import test from 'node:test'

import {
  AK980_KEYS,
  EFFECTS,
  EFFECT_PER_KEY,
  MACRO_MAX_BYTES,
  RT_SLOTS,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  TABLE_BYTES,
} from '../src/protocol/constants.ts'
import {
  buildMusicRhythmPacket,
  buildV2Frame,
  buildWirelessPacket,
  decodeLightingPayload,
  encodeClockPacket,
  encodeKeymapTable,
  encodeLightingPayload,
  encodeMacroTable,
  encodePerKeyTable,
  encodeRealtimeFrame,
  encodeScreenStream,
  encodeSystemBody,
  macroByteUsage,
  rgbaToRgb565LE,
} from '../src/protocol/codecs.ts'
import { assertCommandAllowed, assertNotBootloader } from '../src/protocol/transport-policy.ts'

test('AK980 V2 layout has 97 unique keys and RT_SLOTS matches every light index', () => {
  assert.equal(AK980_KEYS.length, 97)
  const keyIndices = new Set(AK980_KEYS.map(k => k.keyIndex))
  const lightIndices = new Set(AK980_KEYS.map(k => k.lightIndex))
  const codes = new Set(AK980_KEYS.map(k => k.code))
  assert.equal(keyIndices.size, 97)
  assert.equal(lightIndices.size, 97)
  assert.equal(codes.size, 97)
  assert.equal(RT_SLOTS.length, 97)
  for (const li of RT_SLOTS) {
    assert.ok(lightIndices.has(li), `RT_SLOTS contains unknown light index ${li}`)
  }
  const fnKey = AK980_KEYS.find(k => k.keyIndex === 96)
  assert.equal(fnKey?.protected, true)
})

test('Effects catalog includes 19 built-in effects plus per-key 0x80', () => {
  assert.equal(EFFECTS.length, 20)
  assert.ok(EFFECTS.some(e => e.id === EFFECT_PER_KEY))
})

test('Lighting payload round-trips with AA 55 trailer', () => {
  const input = { effect: 15, rgb: [255, 120, 40], colorful: true, brightness: 4, speed: 5, direction: 1 }
  const bytes = encodeLightingPayload(input)
  assert.equal(bytes.length, 16)
  assert.equal(bytes[14], 0xaa)
  assert.equal(bytes[15], 0x55)
  const decoded = decodeLightingPayload(bytes)
  assert.deepEqual(decoded, input)

  const v2 = encodeLightingPayload(input, true)
  assert.equal(v2[4], 0xff)
})

test('Keymap and per-key tables write at exact index*4 offsets with AA 55 trailer', () => {
  const km = encodeKeymapTable({ 38: [0x02, 0x01, 0x06, 0x00] })
  assert.equal(km.length, TABLE_BYTES)
  assert.deepEqual([...km.subarray(38 * 4, 38 * 4 + 4)], [0x02, 0x01, 0x06, 0x00])
  assert.equal(km[574], 0xaa)
  assert.equal(km[575], 0x55)

  const pk = encodePerKeyTable({ 38: [12, 34, 56] })
  assert.equal(pk.length, TABLE_BYTES)
  assert.deepEqual([...pk.subarray(38 * 4, 38 * 4 + 4)], [38, 12, 34, 56])
  assert.equal(pk[574], 0xaa)
  assert.equal(pk[575], 0x55)

  const rt = encodeRealtimeFrame({ 1: [255, 0, 128] })
  assert.equal(rt.length, 512)
  assert.deepEqual([...rt.subarray(0, 4)], [1, 255, 0, 128])
})

test('Macro encoder enforces min 10 packets (640 bytes) and stock 2700-byte limit', () => {
  const macros = [
    {
      id: 'm1',
      name: 'Test',
      events: [
        { kind: 'key', code: 0x04, down: true, delayMs: 25 },
        { kind: 'key', code: 0x04, down: false, delayMs: 30 },
        { kind: 'mouse', code: 0x01, down: true, delayMs: 20 },
        { kind: 'mouse', code: 0x01, down: false, delayMs: 20 },
      ],
    },
  ]
  assert.equal(macroByteUsage(macros), (4 + 1) * 8)
  const tbl = encodeMacroTable(macros)
  assert.ok(tbl.length >= 640)
  assert.equal(tbl.length % 64, 0)
  assert.equal(tbl[tbl.length - 2], 0xaa)
  assert.equal(tbl[tbl.length - 1], 0x55)
  assert.equal(tbl[400], 8) // 2 * 4 events
  assert.equal(tbl[408 + 3], 0xb0) // key down
  assert.equal(tbl[416 + 3], 0x30) // key up
  assert.equal(tbl[424 + 3], 0x90) // mouse down
  assert.equal(tbl[432 + 3], 0x10) // mouse up

  const tooBig = [
    {
      id: 'big',
      name: 'TooBig',
      events: Array.from({ length: Math.ceil(MACRO_MAX_BYTES / 8) + 1 }, () => ({
        kind: 'key',
        code: 0x04,
        down: true,
        delayMs: 10,
      })),
    },
  ]
  assert.throws(() => encodeMacroTable(tooBig))
})

test('Safety policy blocks bootloader sequences, factory reset, and locked writes', () => {
  assert.throws(() => assertNotBootloader(new Uint8Array([0xaa, 0x42, 0x89, 0x5a, 0xff, 0x71, 0x62, 0xcc])))
  assert.throws(() => assertNotBootloader(new Uint8Array([0x00, 0xaa, 0x55, 0xa5, 0x5a, 0xff, 0x00, 0x33, 0xcc])))
  assert.throws(() => assertNotBootloader(new Uint8Array([0x05, 0xaa, 0x55, 0x00])))
  assert.throws(() => assertCommandAllowed('wiredV2', 0x0f, { allowWrites: true }))
  assert.throws(() => assertCommandAllowed('wired', 0x13, { allowWrites: false }))
  assert.doesNotThrow(() => assertCommandAllowed('wired', 0x13, { allowWrites: true }))
  assert.throws(() => assertCommandAllowed('wireless', 0x05, { allowWrites: false }))
  assert.doesNotThrow(() => assertCommandAllowed('wireless', 0x05, { allowWrites: true }))
  assert.doesNotThrow(() => assertCommandAllowed('wired', 0x18, { allowWrites: false }))
})

test('Wireless sum8 packet, V2 frame, system body, clock, and music rhythm encode cleanly', () => {
  const wp = buildWirelessPacket([0x05, 0x10, 0x00, 0x01])
  assert.equal(wp.length, 32)
  assert.equal(wp[31], (0x05 + 0x10 + 0x01) & 0xff)

  const v2f = buildV2Frame(0x23, 0x0038, new Uint8Array([1, 2, 3]), true)
  assert.equal(v2f.length, 64)
  assert.equal(v2f[0], 0xaa)
  assert.equal(v2f[1], 0x23)
  assert.equal(v2f[2], 3)
  assert.equal(v2f[3], 0x38)
  assert.equal(v2f[6], 1)

  const sys = encodeSystemBody({ sleep: 2, level: 3, fnToggle: true })
  assert.equal(sys[5], 1)
  assert.equal(sys[6], 2)
  assert.equal(sys[8], 3)
  assert.equal(sys[62], 0xaa)
  assert.equal(sys[63], 0x55)

  const clk = encodeClockPacket(new Date(2026, 11, 29, 14, 30, 15))
  assert.equal(clk[2], 0x5a)
  assert.equal(clk[3], 26)
  assert.equal(clk[4], 12)
  assert.equal(clk[5], 29)

  const mr = buildMusicRhythmPacket(1, 0, 100, Array(19).fill(5))
  assert.equal(mr[0], 0x0b)
  assert.equal(mr[1], 0x1c)
  assert.equal(mr[6], 5)
})

test('TFT screen RGB565 LE conversion and 4096-byte alignment', () => {
  const rgba = new Uint8ClampedArray(SCREEN_WIDTH * SCREEN_HEIGHT * 4)
  // Set pixel 0 to pure red (255, 0, 0) -> RGB565 0xF800 -> LE [0x00, 0xF8]
  rgba[0] = 255
  rgba[3] = 255
  const frame = rgbaToRgb565LE(rgba)
  assert.equal(frame.length, SCREEN_WIDTH * SCREEN_HEIGHT * 2)
  assert.equal(frame[0], 0x00)
  assert.equal(frame[1], 0xf8)

  const stream = encodeScreenStream([frame], 100)
  assert.equal(stream.length % 4096, 0)
  assert.equal(stream[0], 1)
  assert.equal(stream[1], 50)
})
