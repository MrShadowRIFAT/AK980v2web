// Pure byte codecs for AJAZZ AK980 V2 (Standard 0C45:8009, FW 769/770 0C45:8039, 2.4G 0C45:FEFE).

import {
  AK980_KEYS,
  EFFECT_PER_KEY,
  MACRO_DIR_BYTES,
  MACRO_MAX_BYTES,
  MAX_MACROS,
  RT_SLOTS,
  SCREEN_HEADER_BYTES,
  SCREEN_HEIGHT,
  SCREEN_MAX_FRAMES,
  SCREEN_WIDTH,
  TABLE_BYTES,
  V2_TABLE_BYTES,
  type KeyEntry,
} from './constants.ts'

export type RGB = [number, number, number]

export type LightingState = {
  effect: number // 1..19 or 0x80 for per-key
  rgb: RGB
  colorful: boolean
  brightness: number // 0..5
  speed: number // 0..5
  direction: number // 0..1
}

export type SystemState = {
  sleep: number // 0=Off, 1=1m, 2=5m, 3=30m
  level: number // key response 1..5
  fnToggle: boolean
}

export type MacroEvent = {
  kind: 'key' | 'mouse'
  code: number // HID usage for key, button bitmask (1/2/4) for mouse
  down: boolean
  delayMs: number // applied AFTER this event; min 10ms
  label?: string
}

export type Macro = {
  id: string
  name: string
  events: MacroEvent[]
}

export type ProfileState = {
  name: string
  lighting: LightingState
  perKey: Record<number, RGB> // keyed by lightIndex
  keymapTop: Record<number, KeyEntry> // keyed by keyIndex (only overrides)
  keymapFn: Record<number, KeyEntry> // keyed by keyIndex (only overrides)
  macros: Macro[]
  system: SystemState
  theme: 'studio' | 'black' | 'cream' | 'summer'
}

export function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(Number.isFinite(v) ? v : 0)))
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [255, 184, 90]
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

export function rgbToHex([r, g, b]: RGB): string {
  return '#' + [r, g, b].map(c => clampByte(c).toString(16).padStart(2, '0')).join('')
}

/** Encodes the 16-byte lighting payload shared by wired, v2, and 2.4G dongle. */
export function encodeLightingPayload(state: LightingState, isV2 = false): Uint8Array {
  const buf = new Uint8Array(16)
  buf[0] = state.effect === EFFECT_PER_KEY ? EFFECT_PER_KEY : Math.max(1, Math.min(19, state.effect))
  buf[1] = clampByte(state.rgb[0])
  buf[2] = clampByte(state.rgb[1])
  buf[3] = clampByte(state.rgb[2])
  buf[4] = isV2 ? 0xff : 0x00
  buf[8] = state.colorful ? 1 : 0
  buf[9] = Math.max(0, Math.min(5, Math.round(state.brightness)))
  buf[10] = Math.max(0, Math.min(5, Math.round(state.speed)))
  buf[11] = state.direction & 1
  buf[14] = 0xaa
  buf[15] = 0x55
  return buf
}

export function decodeLightingPayload(payload: Uint8Array): LightingState {
  if (payload.length < 16) throw new Error('Lighting payload too short')
  return {
    effect: payload[0] || 1,
    rgb: [payload[1], payload[2], payload[3]],
    colorful: payload[8] === 1,
    brightness: Math.max(0, Math.min(5, payload[9])),
    speed: Math.max(0, Math.min(5, payload[10])),
    direction: payload[11] & 1,
  }
}

/** Builds a 576-byte keymap table for wired standard (0C45:8009) or dongle FN clear. */
export function encodeKeymapTable(entries: Record<number, KeyEntry>): Uint8Array {
  const tab = new Uint8Array(TABLE_BYTES)
  for (const [idxStr, e] of Object.entries(entries)) {
    const idx = Number(idxStr)
    if (!Number.isInteger(idx) || idx < 0 || idx * 4 + 4 > TABLE_BYTES - 2) continue
    tab[idx * 4] = clampByte(e[0])
    tab[idx * 4 + 1] = clampByte(e[1])
    tab[idx * 4 + 2] = clampByte(e[2])
    tab[idx * 4 + 3] = clampByte(e[3])
  }
  tab[574] = 0xaa
  tab[575] = 0x55
  return tab
}

/** Builds a 576-byte per-key RGB table indexed by light_index * 4. */
export function encodePerKeyTable(colors: Record<number, RGB>): Uint8Array {
  const tab = new Uint8Array(TABLE_BYTES)
  for (const key of AK980_KEYS) {
    const li = key.lightIndex
    const off = li * 4
    if (off + 4 > TABLE_BYTES - 2) continue
    const c = colors[li] ?? [0, 0, 0]
    tab[off] = li
    tab[off + 1] = clampByte(c[0])
    tab[off + 2] = clampByte(c[1])
    tab[off + 3] = clampByte(c[2])
  }
  tab[574] = 0xaa
  tab[575] = 0x55
  return tab
}

/** Builds the 512-byte real-time frame in the official fixed RT_SLOTS order. */
export function encodeRealtimeFrame(colors: Record<number, RGB>): Uint8Array {
  const frame = new Uint8Array(V2_TABLE_BYTES)
  let off = 0
  for (const li of RT_SLOTS) {
    const c = colors[li] ?? [0, 0, 0]
    frame[off++] = li
    frame[off++] = clampByte(c[0])
    frame[off++] = clampByte(c[1])
    frame[off++] = clampByte(c[2])
  }
  return frame
}

/** Encodes system settings body (14 bytes for dongle, 64 bytes for wired standard). */
export function encodeSystemBody(state: SystemState): Uint8Array {
  const body = new Uint8Array(64)
  body[1] = 0x01
  body[5] = state.fnToggle ? 1 : 0
  body[6] = Math.max(0, Math.min(3, Math.round(state.sleep)))
  body[8] = Math.max(1, Math.min(5, Math.round(state.level)))
  body[62] = 0xaa
  body[63] = 0x55
  return body
}

/** Encodes screen clock packet: [00, 01, 5A, yy, mm, dd, hh, mm, ss, 0, dow, ... AA 55]. */
export function encodeClockPacket(when: Date = new Date(), isV2 = false): Uint8Array {
  const buf = new Uint8Array(isV2 ? 16 : 64)
  buf[0] = isV2 ? 0x5a : 0x00
  buf[1] = 0x01
  buf[2] = 0x5a
  buf[3] = when.getFullYear() % 100
  buf[4] = when.getMonth() + 1
  buf[5] = when.getDate()
  buf[6] = when.getHours()
  buf[7] = when.getMinutes()
  buf[8] = when.getSeconds()
  buf[9] = 0
  buf[10] = when.getDay() // 0 = Sunday
  if (!isV2) {
    buf[62] = 0xaa
    buf[63] = 0x55
  }
  return buf
}

/** Computes estimated macro byte usage using Keymotion's stock formula: (events + macros) * 8. */
export function macroByteUsage(macros: readonly Macro[]): number {
  const active = macros.filter(m => m.events.length > 0)
  const events = active.reduce((sum, m) => sum + m.events.length, 0)
  return (events + active.length) * 8
}

/** Encodes up to 100 macros into the AK980 V2 macro table (min 10 packets = 640 bytes). */
export function encodeMacroTable(macros: readonly Macro[]): Uint8Array {
  const used = macroByteUsage(macros)
  if (used > MACRO_MAX_BYTES) {
    throw new Error(`Macros exceed keyboard memory limit (${used} / ${MACRO_MAX_BYTES} bytes)`)
  }
  const dir = new Uint8Array(MACRO_DIR_BYTES)
  const chunks: number[] = []
  let cursor = MACRO_DIR_BYTES

  const count = Math.min(macros.length, MAX_MACROS)
  for (let i = 0; i < count; i++) {
    const m = macros[i]
    if (!m.events.length) continue
    dir[i * 4] = cursor & 0xff
    dir[i * 4 + 1] = (cursor >> 8) & 0xff
    // 8-byte macro header: [2 * events, 0...]
    const hdr = [Math.min(255, m.events.length * 2), 0, 0, 0, 0, 0, 0, 0]
    chunks.push(...hdr)
    cursor += 8
    for (const ev of m.events) {
      const delay = Math.max(10, Math.min(65535, Math.round(ev.delayMs || 10)))
      const flag = ev.kind === 'mouse' ? (ev.down ? 0x90 : 0x10) : ev.down ? 0xb0 : 0x30
      chunks.push(0x00, 0x00, clampByte(ev.code), flag, delay & 0xff, (delay >> 8) & 0xff, 0x00, 0x50)
      cursor += 8
    }
  }

  // Must be at least 10 packets (640 bytes) so mouse events are honored by firmware
  const minPackets = 10
  const packets = Math.max(minPackets, Math.floor(cursor / 64) + 2)
  const totalLen = packets * 64
  const out = new Uint8Array(totalLen)
  out.set(dir, 0)
  out.set(chunks, MACRO_DIR_BYTES)
  out[totalLen - 2] = 0xaa
  out[totalLen - 1] = 0x55
  return out
}

/** Wraps a 2.4 GHz dongle command payload into a 32-byte report with sum8 checksum at byte 31. */
export function buildWirelessPacket(body: Uint8Array | readonly number[]): Uint8Array {
  const pkt = new Uint8Array(32)
  const len = Math.min(31, body.length)
  for (let i = 0; i < len; i++) pkt[i] = body[i] & 0xff
  let sum = 0
  for (let i = 0; i < 31; i++) sum = (sum + pkt[i]) & 0xff
  pkt[31] = sum
  return pkt
}

/** Builds a 64-byte frame for FW 769/770 (0C45:8039) `AA cmd len addrLo addrHi param last 00 data...`. */
export function buildV2Frame(
  cmd: number,
  addr: number,
  data: Uint8Array,
  last: boolean,
  param = 0,
): Uint8Array {
  const frame = new Uint8Array(64)
  frame[0] = 0xaa
  frame[1] = cmd & 0xff
  frame[2] = Math.min(56, data.length)
  frame[3] = addr & 0xff
  frame[4] = (addr >> 8) & 0xff
  frame[5] = param & 0xff
  frame[6] = last ? 1 : 0
  frame[7] = 0x00
  frame.set(data.subarray(0, 56), 8)
  return frame
}

/** Encodes a 2.4 GHz Music Rhythm equalizer frame (19 column levels 0..6). */
export function buildMusicRhythmPacket(
  scheme: number,
  background: number,
  amplitudePct: number,
  levels19: readonly number[],
): Uint8Array {
  const body = new Uint8Array(25)
  body[0] = 0x0b
  body[1] = 0x1c
  body[2] = 0x00
  body[3] = clampByte(scheme)
  body[4] = clampByte(background)
  body[5] = Math.max(0, Math.min(100, Math.round(amplitudePct)))
  for (let i = 0; i < 19; i++) {
    body[6 + i] = Math.max(0, Math.min(6, Math.round(levels19[i] ?? 0)))
  }
  return buildWirelessPacket(body)
}

/** Converts RGBA ImageData (240x135) into RGB565 little-endian bytes. */
export function rgbaToRgb565LE(rgba: Uint8ClampedArray, width = SCREEN_WIDTH, height = SCREEN_HEIGHT): Uint8Array {
  const pxCount = width * height
  const out = new Uint8Array(pxCount * 2)
  for (let i = 0; i < pxCount; i++) {
    const r = rgba[i * 4]
    const g = rgba[i * 4 + 1]
    const b = rgba[i * 4 + 2]
    const rgb565 = ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3)
    out[i * 2] = rgb565 & 0xff
    out[i * 2 + 1] = (rgb565 >> 8) & 0xff
  }
  return out
}

/** Packages RGB565 frames into a 4096-byte-aligned TFT upload stream. */
export function encodeScreenStream(frames: readonly Uint8Array[], delayMs = 100): Uint8Array {
  const count = Math.min(frames.length, SCREEN_MAX_FRAMES)
  if (!count) throw new Error('At least one frame is required')
  const frameBytes = SCREEN_WIDTH * SCREEN_HEIGHT * 2
  const rawLen = SCREEN_HEADER_BYTES + count * frameBytes
  const alignedLen = Math.ceil(rawLen / 4096) * 4096
  const stream = new Uint8Array(alignedLen)
  stream.fill(0xff)
  stream[0] = count
  const halfDelay = Math.max(1, Math.min(255, Math.round(delayMs / 2)))
  for (let i = 0; i < count; i++) {
    stream[1 + i] = halfDelay
    const src = frames[i]
    if (src.length !== frameBytes) {
      throw new Error(`Frame ${i} must be ${frameBytes} bytes (240x135 RGB565)`)
    }
    stream.set(src, SCREEN_HEADER_BYTES + i * frameBytes)
  }
  return stream
}
