// AJAZZ AK980 V2 / AK980 V2 PRO protocol constants & 97-key layout.
// Based on reverse-engineered protocol documentation (GPL-3.0, AK980-Manager).

export const VID_SONIX = 0x0c45

export const TRANSPORTS = Object.freeze({
  wired: Object.freeze({
    transport: 'wired' as const,
    label: 'USB-C (Standard)',
    vid: VID_SONIX,
    pid: 0x8009,
    usagePage: 0xff13,
    reportType: 'feature' as const,
    reportId: 0x00,
    reportLength: 64,
    screenUsagePage: 0xff68,
    screenChunkBytes: 4096,
    supportsScreen: true,
    supportsRealtime: true,
    supportsReadback: true,
    supportsMusicBars: false,
  }),
  wiredV2: Object.freeze({
    transport: 'wiredV2' as const,
    label: 'USB-C (FW 769/770)',
    vid: VID_SONIX,
    pid: 0x8039,
    usagePage: 0xff68,
    reportType: 'input-output' as const,
    reportId: 0x00,
    reportLength: 64,
    screenUsagePage: 0xff67,
    screenChunkBytes: 4096,
    supportsScreen: true,
    supportsRealtime: true,
    supportsReadback: false, // FW 769/770 cannot read per-key colors back
    supportsMusicBars: false,
  }),
  wireless: Object.freeze({
    transport: 'wireless' as const,
    label: '2.4 GHz Dongle',
    vid: VID_SONIX,
    pid: 0xfefe,
    usagePage: 0xff60,
    reportType: 'input-output' as const,
    reportId: 0x00,
    reportLength: 32,
    screenUsagePage: 0,
    screenChunkBytes: 0,
    supportsScreen: false,
    supportsRealtime: false,
    supportsReadback: false,
    supportsMusicBars: true,
  }),
})

export type TransportKey = keyof typeof TRANSPORTS

export const TABLE_BYTES = 576 // 9 * 64 bytes (wired standard & dongle)
export const V2_TABLE_BYTES = 512 // 128 * 4 bytes (FW 769/770)
export const MACRO_MAX_BYTES = 2700 // 0xA8C bytes stock limit
export const MAX_MACROS = 100
export const MACRO_DIR_BYTES = 400 // 100 * 4 bytes
export const SCREEN_WIDTH = 240
export const SCREEN_HEIGHT = 135
export const SCREEN_HEADER_BYTES = 256
export const SCREEN_MAX_FRAMES = 140
export const EFFECT_PER_KEY = 0x80

// 19 verified built-in effects (id = index + 1)
export type EffectDef = Readonly<{
  id: number
  key: string
  name: string
  hasColor: boolean
  hasColorful: boolean
  hasSpeed: boolean
  hasBrightness: boolean
  hasDirection: boolean
}>

export const EFFECTS: readonly EffectDef[] = Object.freeze([
  { id: 1, key: 'Static', name: 'Static', hasColor: true, hasColorful: false, hasSpeed: false, hasBrightness: true, hasDirection: false },
  { id: 2, key: 'SingleOn', name: 'Single On', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 3, key: 'SingleOff', name: 'Single Off', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 4, key: 'Glittering', name: 'Glittering', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 5, key: 'Fluttering', name: 'Fluttering', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 6, key: 'Colourful', name: 'Colourful', hasColor: false, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 7, key: 'Breath', name: 'Breath', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 8, key: 'Spectrum', name: 'Spectrum', hasColor: false, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 9, key: 'Outward', name: 'Outward', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 10, key: 'Scrolling', name: 'Scrolling', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: true },
  { id: 11, key: 'Rolling', name: 'Rolling', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: true },
  { id: 12, key: 'Rotating', name: 'Rotating', hasColor: false, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: true },
  { id: 13, key: 'Explode', name: 'Explode', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 14, key: 'Launch', name: 'Launch', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 15, key: 'Ripples', name: 'Ripples', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 16, key: 'Flowing', name: 'Flowing', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: true },
  { id: 17, key: 'Pulsating', name: 'Pulsating', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: false },
  { id: 18, key: 'Tilt', name: 'Tilt', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: true },
  { id: 19, key: 'Shuttle', name: 'Shuttle', hasColor: true, hasColorful: true, hasSpeed: true, hasBrightness: true, hasDirection: true },
  { id: EFFECT_PER_KEY, key: 'PerKey', name: 'Per-Key RGB', hasColor: false, hasColorful: false, hasSpeed: false, hasBrightness: true, hasDirection: false },
])

export const EFFECT_BY_ID: ReadonlyMap<number, EffectDef> = new Map(EFFECTS.map(e => [e.id, e]))

export const MUSIC_SCHEMES: ReadonlyArray<Readonly<{ id: number; name: string }>> = Object.freeze([
  { id: 1, name: 'Green / Yellow / Red' },
  { id: 2, name: 'Rainbow' },
  { id: 3, name: 'Reverse Rainbow' },
  { id: 4, name: 'Gradient' },
  { id: 5, name: 'Spectrum Cycle' },
  { id: 6, name: 'White' },
  { id: 7, name: 'Red' },
  { id: 8, name: 'Orange' },
  { id: 9, name: 'Yellow' },
  { id: 10, name: 'Green' },
  { id: 11, name: 'Blue' },
])

export const MUSIC_BACKGROUNDS: ReadonlyArray<Readonly<{ id: number; name: string }>> = Object.freeze([
  { id: 0, name: 'Off' },
  { id: 6, name: 'White' },
  { id: 7, name: 'Red' },
  { id: 8, name: 'Orange' },
  { id: 9, name: 'Yellow' },
  { id: 10, name: 'Green' },
  { id: 11, name: 'Blue' },
])

// Fixed slot order required by the AK980 V2 real-time lighting command (04 20)
export const RT_SLOTS: readonly number[] = Object.freeze([
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 119,
  19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 103, 117, 32, 33, 34, 122,
  37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 67, 118, 50, 51, 52, 123,
  55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 85, 121, 68, 69, 70,
  73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 101, 86, 87, 88, 106,
  91, 92, 93, 94, 96, 98, 99, 100, 102, 104, 105,
])

export type KeyZone = 'alpha' | 'mod' | 'hot' | 'num'

export type AK980Key = Readonly<{
  keyIndex: number
  lightIndex: number
  hid: number
  code: string
  label: string
  sub?: string
  row: number
  x: number // in U units (1U = standard keycap)
  y: number // in U units
  w: number
  h: number
  zone: KeyZone
  protected?: boolean
}>

function k(
  keyIndex: number,
  lightIndex: number,
  hid: number,
  code: string,
  label: string,
  row: number,
  x: number,
  y: number,
  w = 1,
  h = 1,
  zone: KeyZone = 'alpha',
  opts?: { sub?: string; protected?: boolean },
): AK980Key {
  return Object.freeze({ keyIndex, lightIndex, hid, code, label, sub: opts?.sub, row, x, y, w, h, zone, protected: opts?.protected })
}

// 97-key AJAZZ AK980 V2 (with TFT screen & knob in top-right)
// Total grid width = 18.75U, height = 6.25U (with 0.25U gap under function row)
export const AK980_KEYS: readonly AK980Key[] = Object.freeze([
  // Row 0: Function row (y = 0)
  k(1, 1, 0x29, 'Escape', 'ESC', 0, 0, 0, 1, 1, 'hot'),
  k(2, 2, 0x3a, 'F1', 'F1', 0, 1.35, 0, 1, 1, 'alpha'),
  k(3, 3, 0x3b, 'F2', 'F2', 0, 2.35, 0, 1, 1, 'alpha'),
  k(4, 4, 0x3c, 'F3', 'F3', 0, 3.35, 0, 1, 1, 'alpha'),
  k(5, 5, 0x3d, 'F4', 'F4', 0, 4.35, 0, 1, 1, 'alpha'),
  k(6, 6, 0x3e, 'F5', 'F5', 0, 5.7, 0, 1, 1, 'mod'),
  k(7, 7, 0x3f, 'F6', 'F6', 0, 6.7, 0, 1, 1, 'mod'),
  k(8, 8, 0x40, 'F7', 'F7', 0, 7.7, 0, 1, 1, 'mod'),
  k(9, 9, 0x41, 'F8', 'F8', 0, 8.7, 0, 1, 1, 'mod'),
  k(10, 10, 0x42, 'F9', 'F9', 0, 10.05, 0, 1, 1, 'alpha'),
  k(11, 11, 0x43, 'F10', 'F10', 0, 11.05, 0, 1, 1, 'alpha'),
  k(12, 12, 0x44, 'F11', 'F11', 0, 12.05, 0, 1, 1, 'alpha'),
  k(13, 13, 0x45, 'F12', 'F12', 0, 13.05, 0, 1, 1, 'alpha'),
  k(119, 119, 0x4c, 'Delete', 'DEL', 0, 14.3, 0, 1, 1, 'mod'),
  // Note: x=15.55..18.55, y=0 holds the 1.14" TFT Screen & Metal Knob in the renderer

  // Row 1: Number row + nav + numpad (y = 1.28)
  k(19, 19, 0x35, 'Backquote', '`', 1, 0, 1.28, 1, 1, 'mod', { sub: '~' }),
  k(20, 20, 0x1e, 'Digit1', '1', 1, 1, 1.28, 1, 1, 'alpha', { sub: '!' }),
  k(21, 21, 0x1f, 'Digit2', '2', 1, 2, 1.28, 1, 1, 'alpha', { sub: '@' }),
  k(22, 22, 0x20, 'Digit3', '3', 1, 3, 1.28, 1, 1, 'alpha', { sub: '#' }),
  k(23, 23, 0x21, 'Digit4', '4', 1, 4, 1.28, 1, 1, 'alpha', { sub: '$' }),
  k(24, 24, 0x22, 'Digit5', '5', 1, 5, 1.28, 1, 1, 'alpha', { sub: '%' }),
  k(25, 25, 0x23, 'Digit6', '6', 1, 6, 1.28, 1, 1, 'alpha', { sub: '^' }),
  k(26, 26, 0x24, 'Digit7', '7', 1, 7, 1.28, 1, 1, 'alpha', { sub: '&' }),
  k(27, 27, 0x25, 'Digit8', '8', 1, 8, 1.28, 1, 1, 'alpha', { sub: '*' }),
  k(28, 28, 0x26, 'Digit9', '9', 1, 9, 1.28, 1, 1, 'alpha', { sub: '(' }),
  k(29, 29, 0x27, 'Digit0', '0', 1, 10, 1.28, 1, 1, 'alpha', { sub: ')' }),
  k(30, 30, 0x2d, 'Minus', '-', 1, 11, 1.28, 1, 1, 'alpha', { sub: '_' }),
  k(31, 31, 0x2e, 'Equal', '=', 1, 12, 1.28, 1, 1, 'alpha', { sub: '+' }),
  k(103, 103, 0x2a, 'Backspace', 'BKSP', 1, 13, 1.28, 2, 1, 'mod'),
  k(117, 117, 0x4a, 'Home', 'HOME', 1, 15.1, 1.28, 1, 1, 'mod'),
  k(32, 32, 0x53, 'NumLock', 'NUM', 1, 16.25, 1.28, 1, 1, 'mod'),
  k(33, 33, 0x54, 'NumpadDivide', '/', 1, 17.25, 1.28, 1, 1, 'mod'),
  k(34, 34, 0x55, 'NumpadMultiply', '*', 1, 18.25, 1.28, 1, 1, 'mod'),
  k(122, 122, 0x56, 'NumpadSubtract', '-', 1, 19.25, 1.28, 1, 1, 'mod'),

  // Row 2: QWERTY + PgUp + numpad 7-9/+ (y = 2.28)
  k(37, 37, 0x2b, 'Tab', 'TAB', 2, 0, 2.28, 1.5, 1, 'mod'),
  k(38, 38, 0x14, 'KeyQ', 'Q', 2, 1.5, 2.28),
  k(39, 39, 0x1a, 'KeyW', 'W', 2, 2.5, 2.28),
  k(40, 40, 0x08, 'KeyE', 'E', 2, 3.5, 2.28),
  k(41, 41, 0x15, 'KeyR', 'R', 2, 4.5, 2.28),
  k(42, 42, 0x17, 'KeyT', 'T', 2, 5.5, 2.28),
  k(43, 43, 0x1c, 'KeyY', 'Y', 2, 6.5, 2.28),
  k(44, 44, 0x18, 'KeyU', 'U', 2, 7.5, 2.28),
  k(45, 45, 0x0c, 'KeyI', 'I', 2, 8.5, 2.28),
  k(46, 46, 0x12, 'KeyO', 'O', 2, 9.5, 2.28),
  k(47, 47, 0x13, 'KeyP', 'P', 2, 10.5, 2.28),
  k(48, 48, 0x2f, 'BracketLeft', '[', 2, 11.5, 2.28, 1, 1, 'alpha', { sub: '{' }),
  k(49, 49, 0x30, 'BracketRight', ']', 2, 12.5, 2.28, 1, 1, 'alpha', { sub: '}' }),
  k(67, 67, 0x31, 'Backslash', '\\', 2, 13.5, 2.28, 1.5, 1, 'mod', { sub: '|' }),
  k(118, 118, 0x4b, 'PageUp', 'PGUP', 2, 15.1, 2.28, 1, 1, 'mod'),
  k(50, 50, 0x5f, 'Numpad7', '7', 2, 16.25, 2.28, 1, 1, 'num'),
  k(51, 51, 0x60, 'Numpad8', '8', 2, 17.25, 2.28, 1, 1, 'num'),
  k(52, 52, 0x61, 'Numpad9', '9', 2, 18.25, 2.28, 1, 1, 'num'),
  k(123, 123, 0x57, 'NumpadAdd', '+', 2, 19.25, 2.28, 1, 2, 'mod'),

  // Row 3: Home row + PgDn + numpad 4-6 (y = 3.28)
  k(55, 55, 0x39, 'CapsLock', 'CAPS', 3, 0, 3.28, 1.75, 1, 'mod'),
  k(56, 56, 0x04, 'KeyA', 'A', 3, 1.75, 3.28),
  k(57, 57, 0x16, 'KeyS', 'S', 3, 2.75, 3.28),
  k(58, 58, 0x07, 'KeyD', 'D', 3, 3.75, 3.28),
  k(59, 59, 0x09, 'KeyF', 'F', 3, 4.75, 3.28),
  k(60, 60, 0x0a, 'KeyG', 'G', 3, 5.75, 3.28),
  k(61, 61, 0x0b, 'KeyH', 'H', 3, 6.75, 3.28),
  k(62, 62, 0x0d, 'KeyJ', 'J', 3, 7.75, 3.28),
  k(63, 63, 0x0e, 'KeyK', 'K', 3, 8.75, 3.28),
  k(64, 64, 0x0f, 'KeyL', 'L', 3, 9.75, 3.28),
  k(65, 65, 0x33, 'Semicolon', ';', 3, 10.75, 3.28, 1, 1, 'alpha', { sub: ':' }),
  k(66, 66, 0x34, 'Quote', "'", 3, 11.75, 3.28, 1, 1, 'alpha', { sub: '"' }),
  k(85, 85, 0x28, 'Enter', 'ENTER', 3, 12.75, 3.28, 2.25, 1, 'hot'),
  k(121, 121, 0x4e, 'PageDown', 'PGDN', 3, 15.1, 3.28, 1, 1, 'mod'),
  k(68, 68, 0x5c, 'Numpad4', '4', 3, 16.25, 3.28, 1, 1, 'num'),
  k(69, 69, 0x5d, 'Numpad5', '5', 3, 17.25, 3.28, 1, 1, 'num'),
  k(70, 70, 0x5e, 'Numpad6', '6', 3, 18.25, 3.28, 1, 1, 'num'),

  // Row 4: Shift row + Up arrow + numpad 1-3/Enter (y = 4.28)
  k(73, 73, 0xe1, 'ShiftLeft', 'SHIFT', 4, 0, 4.28, 2.25, 1, 'mod'),
  k(74, 74, 0x1d, 'KeyZ', 'Z', 4, 2.25, 4.28),
  k(75, 75, 0x1b, 'KeyX', 'X', 4, 3.25, 4.28),
  k(76, 76, 0x06, 'KeyC', 'C', 4, 4.25, 4.28),
  k(77, 77, 0x19, 'KeyV', 'V', 4, 5.25, 4.28),
  k(78, 78, 0x05, 'KeyB', 'B', 4, 6.25, 4.28),
  k(79, 79, 0x11, 'KeyN', 'N', 4, 7.25, 4.28),
  k(80, 80, 0x10, 'KeyM', 'M', 4, 8.25, 4.28),
  k(81, 81, 0x36, 'Comma', ',', 4, 9.25, 4.28, 1, 1, 'alpha', { sub: '<' }),
  k(82, 82, 0x37, 'Period', '.', 4, 10.25, 4.28, 1, 1, 'alpha', { sub: '>' }),
  k(83, 83, 0x38, 'Slash', '/', 4, 11.25, 4.28, 1, 1, 'alpha', { sub: '?' }),
  k(84, 84, 0xe5, 'ShiftRight', 'SHIFT', 4, 12.25, 4.28, 1.75, 1, 'mod'),
  k(101, 101, 0x52, 'ArrowUp', '↑', 4, 14.1, 4.36, 1, 1, 'hot'),
  k(86, 86, 0x59, 'Numpad1', '1', 4, 16.25, 4.28, 1, 1, 'num'),
  k(87, 87, 0x5a, 'Numpad2', '2', 4, 17.25, 4.28, 1, 1, 'num'),
  k(88, 88, 0x5b, 'Numpad3', '3', 4, 18.25, 4.28, 1, 1, 'num'),
  k(106, 106, 0x58, 'NumpadEnter', 'ENT', 4, 19.25, 4.28, 1, 2, 'hot'),

  // Row 5: Bottom row + Arrows + Numpad 0/. (y = 5.28)
  k(91, 91, 0xe0, 'ControlLeft', 'CTRL', 5, 0, 5.28, 1.25, 1, 'mod'),
  k(92, 92, 0xe3, 'MetaLeft', 'WIN', 5, 1.25, 5.28, 1.25, 1, 'mod'),
  k(93, 93, 0xe2, 'AltLeft', 'ALT', 5, 2.5, 5.28, 1.25, 1, 'mod'),
  k(94, 94, 0x2c, 'Space', 'SPACE', 5, 3.75, 5.28, 6.25, 1, 'alpha'),
  k(96, 96, 0xaf, 'Fn', 'FN', 5, 10.0, 5.28, 1.25, 1, 'hot', { protected: true }),
  k(98, 98, 0xe4, 'ControlRight', 'CTRL', 5, 11.25, 5.28, 1.25, 1, 'mod'),
  k(99, 99, 0x50, 'ArrowLeft', '←', 5, 13.1, 5.36, 1, 1, 'hot'),
  k(100, 100, 0x51, 'ArrowDown', '↓', 5, 14.1, 5.36, 1, 1, 'hot'),
  k(102, 102, 0x4f, 'ArrowRight', '→', 5, 15.1, 5.36, 1, 1, 'hot'),
  k(104, 104, 0x62, 'Numpad0', '0', 5, 16.25, 5.28, 2, 1, 'num'),
  k(105, 105, 0x63, 'NumpadDecimal', '.', 5, 18.25, 5.28, 1, 1, 'num'),
])

export const KEY_BY_INDEX: ReadonlyMap<number, AK980Key> = new Map(AK980_KEYS.map(key => [key.keyIndex, key]))
export const KEY_BY_CODE: ReadonlyMap<string, AK980Key> = new Map(AK980_KEYS.map(key => [key.code, key]))
export const KEY_BY_LIGHT: ReadonlyMap<number, AK980Key> = new Map(AK980_KEYS.map(key => [key.lightIndex, key]))

export const BOARD_WIDTH_U = 20.25
export const BOARD_HEIGHT_U = 6.36

// Key entry action codes: [type, b1, b2, b3]
export type KeyEntry = [number, number, number, number]

export function defaultKeyEntry(key: AK980Key): KeyEntry {
  if (key.hid >= 0xe0 && key.hid <= 0xe7) {
    return [0x02, 1 << (key.hid - 0xe0), 0x00, 0x00]
  }
  return [0x02, 0x00, key.hid, 0x00]
}

export const HID_TO_LABEL: Readonly<Record<number, string>> = Object.freeze(
  Object.fromEntries(AK980_KEYS.map(key => [key.hid, key.label])),
)

export type ActionOption = Readonly<{
  category: 'Keys' | 'Modifiers' | 'Media' | 'Mouse' | 'Shortcuts' | 'System'
  label: string
  entry: KeyEntry
}>

export const ACTION_CATALOG: readonly ActionOption[] = Object.freeze([
  // Basic keys (subset + full alpha/digits/F-keys built dynamically)
  ...AK980_KEYS.filter(key => key.keyIndex !== 96).map(key => ({
    category: (key.hid >= 0xe0 && key.hid <= 0xe7 ? 'Modifiers' : 'Keys') as ActionOption['category'],
    label: key.label,
    entry: defaultKeyEntry(key),
  })),
  // Media / Consumer (type 0x03, usage lo, usage hi)
  { category: 'Media', label: 'Play / Pause', entry: [0x03, 0xcd, 0x00, 0x00] },
  { category: 'Media', label: 'Stop', entry: [0x03, 0xb7, 0x00, 0x00] },
  { category: 'Media', label: 'Previous Track', entry: [0x03, 0xb6, 0x00, 0x00] },
  { category: 'Media', label: 'Next Track', entry: [0x03, 0xb5, 0x00, 0x00] },
  { category: 'Media', label: 'Volume Up', entry: [0x03, 0xe9, 0x00, 0x00] },
  { category: 'Media', label: 'Volume Down', entry: [0x03, 0xea, 0x00, 0x00] },
  { category: 'Media', label: 'Mute', entry: [0x03, 0xe2, 0x00, 0x00] },
  { category: 'Media', label: 'Calculator', entry: [0x03, 0x92, 0x01, 0x00] },
  { category: 'Media', label: 'Browser Home', entry: [0x03, 0x23, 0x02, 0x00] },
  // Mouse (type 0x01, class, value)
  { category: 'Mouse', label: 'Left Click', entry: [0x01, 0x01, 0x01, 0x00] },
  { category: 'Mouse', label: 'Right Click', entry: [0x01, 0x01, 0x02, 0x00] },
  { category: 'Mouse', label: 'Middle Click', entry: [0x01, 0x01, 0x04, 0x00] },
  { category: 'Mouse', label: 'Double Click', entry: [0x01, 0x01, 0x03, 0x00] },
  { category: 'Mouse', label: 'Back (Btn 4)', entry: [0x01, 0x01, 0x08, 0x00] },
  { category: 'Mouse', label: 'Forward (Btn 5)', entry: [0x01, 0x01, 0x10, 0x00] },
  { category: 'Mouse', label: 'Scroll Up', entry: [0x01, 0x03, 0x01, 0x00] },
  { category: 'Mouse', label: 'Scroll Down', entry: [0x01, 0x03, 0xff, 0x00] },
  // Windows Shortcuts (type 0x02, modMask, usage)
  { category: 'Shortcuts', label: 'Copy (Ctrl+C)', entry: [0x02, 0x01, 0x06, 0x00] },
  { category: 'Shortcuts', label: 'Paste (Ctrl+V)', entry: [0x02, 0x01, 0x19, 0x00] },
  { category: 'Shortcuts', label: 'Cut (Ctrl+X)', entry: [0x02, 0x01, 0x1b, 0x00] },
  { category: 'Shortcuts', label: 'Undo (Ctrl+Z)', entry: [0x02, 0x01, 0x1d, 0x00] },
  { category: 'Shortcuts', label: 'Select All (Ctrl+A)', entry: [0x02, 0x01, 0x04, 0x00] },
  { category: 'Shortcuts', label: 'Close Window (Ctrl+W)', entry: [0x02, 0x01, 0x1a, 0x00] },
  { category: 'Shortcuts', label: 'Switch Window (Alt+Tab)', entry: [0x02, 0x04, 0x2b, 0x00] },
  { category: 'Shortcuts', label: 'Show Desktop (Win+D)', entry: [0x02, 0x08, 0x07, 0x00] },
  { category: 'Shortcuts', label: 'Lock PC (Win+L)', entry: [0x02, 0x08, 0x0f, 0x00] },
  { category: 'Shortcuts', label: 'File Explorer (Win+E)', entry: [0x02, 0x08, 0x08, 0x00] },
  // System
  { category: 'System', label: 'Disable Key', entry: [0x05, 0x03, 0x00, 0x00] },
])

export function describeKeyEntry(entry: readonly number[], macros?: readonly { name: string }[]): string {
  const [t, b1, b2, b3] = entry
  if (t === 0 && b1 === 0 && b2 === 0 && b3 === 0) return 'Default'
  if (t === 0x05 && b1 === 0x03) return 'Disabled'
  if (t === 0x06) {
    const m = macros?.[b1]
    const name = m ? `Macro: ${m.name}` : `Macro #${b1 + 1}`
    if (b2 === 1) return `${name} (×${b3 || 1})`
    if (b2 === 2) return `${name} (Toggle)`
    if (b2 === 3) return `${name} (Hold)`
    return name
  }
  if (t === 0x07) {
    const seq = [b1, b2, b3].filter(Boolean).map(u => HID_TO_LABEL[u] ?? `0x${u.toString(16).toUpperCase()}`)
    return seq.length ? `Seq: ${seq.join(' → ')}` : 'Sequence'
  }
  if (t === 0x02) {
    const mods: string[] = []
    if (b1 & 0x01) mods.push('Ctrl')
    if (b1 & 0x02) mods.push('Shift')
    if (b1 & 0x04) mods.push('Alt')
    if (b1 & 0x08) mods.push('Win')
    if (b1 & 0x10) mods.push('RCtrl')
    if (b1 & 0x20) mods.push('RShift')
    if (b1 & 0x40) mods.push('RAlt')
    if (b1 & 0x80) mods.push('RWin')
    const key = b2 ? (HID_TO_LABEL[b2] ?? `0x${b2.toString(16).toUpperCase()}`) : ''
    return [...mods, key].filter(Boolean).join('+') || 'None'
  }
  if (t === 0x03) {
    const usage = b1 | (b2 << 8)
    const found = ACTION_CATALOG.find(a => a.category === 'Media' && (a.entry[1] | (a.entry[2] << 8)) === usage)
    return found ? found.label : `Media 0x${usage.toString(16).toUpperCase()}`
  }
  if (t === 0x01) {
    const found = ACTION_CATALOG.find(a => a.category === 'Mouse' && a.entry[1] === b1 && a.entry[2] === b2)
    return found ? found.label : `Mouse (${b1}, ${b2})`
  }
  return `Custom [${t.toString(16)} ${b1.toString(16)} ${b2.toString(16)}]`
}
