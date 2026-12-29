// Command allowlist and ISP/bootloader safety guard for AJAZZ AK980 V2.
// No handle, session, or I/O lives in this module.

import type { TransportKey } from './constants.ts'

// Known Sonix ISP / bootloader trigger sequences — NEVER allow these bytes to leave the app.
const BOOTLOADER_SEQUENCES: readonly (readonly number[])[] = [
  [0xaa, 0x42, 0x89, 0x5a, 0xff, 0x71, 0x62, 0xcc],
  [0xaa, 0x55, 0xa5, 0x5a, 0xff, 0x00, 0x33, 0xcc],
]

export const WIRED_ALLOWED_CMDS = new Set([
  0x02, // status / commit realtime frame
  0x11, // top keymap header
  0x13, // lighting header
  0x15, // macro header
  0x17, // system settings header
  0x18, // transaction begin / ready poll
  0x20, // realtime lighting frame header
  0x23, // per-key RGB header
  0x27, // fn keymap header
  0x28, // clock header
  0x72, // TFT screen upload header
  0xf0, // transaction end
])

export const WIRED_V2_READ_CMDS = new Set([
  0x11, 0x12, 0x13, 0x15, 0x16, 0x1c, 0x1f,
])

export const WIRED_V2_WRITE_CMDS = new Set([
  0x21, // system settings
  0x22, // top keymap
  0x23, // lighting effect
  0x24, // per-key RGB table
  0x25, // macros
  0x26, // fn keymap
  0x32, // realtime RGB frame
  0x34, // clock
])

export const WIRELESS_ALLOWED_CMDS = new Set([
  0x02, // wake
  0x03, // single top key
  0x05, // lighting
  0x07, // system settings
  0x09, // macros bulk
  0x0b, // music rhythm equalizer
  0x0c, // clock
  0x0d, // single fn key
  0x12, // fn table bulk clear
  0x14, // per-key RGB bulk
  0x20, // keep-alive / wake
])

export const WIRELESS_WRITE_CMDS = new Set([
  0x03, 0x05, 0x07, 0x09, 0x0b, 0x0c, 0x0d, 0x12, 0x14,
])

/** Throws if the packet resembles a firmware-update / bootloader sequence. */
export function assertNotBootloader(packet: Uint8Array): Uint8Array {
  const candidates = packet.length > 1 ? [packet, packet.subarray(1)] : [packet]
  for (const q of candidates) {
    for (const seq of BOOTLOADER_SEQUENCES) {
      if (q.length >= seq.length && seq.every((b, i) => q[i] === b)) {
        throw new Error('Blocked firmware-update (bootloader) sequence')
      }
    }
    if (q.length >= 3 && (q[0] === 0x01 || q[0] === 0x05 || q[0] === 0x07) && q[1] === 0xaa && q[2] === 0x55) {
      throw new Error('Blocked firmware-update marker sequence')
    }
  }
  return packet
}

/** Validates a command header before any write leaves a transport. */
export function assertCommandAllowed(
  transport: TransportKey,
  cmd: number,
  opts: { allowWrites?: boolean; isDataChunk?: boolean } = {},
): void {
  if (opts.isDataChunk) {
    if (!opts.allowWrites) throw new Error('Writes are locked. Allow writing before sending data.')
    return
  }

  if (transport === 'wired') {
    if (!WIRED_ALLOWED_CMDS.has(cmd)) {
      throw new Error(`Command 0x${cmd.toString(16).padStart(2, '0')} is not allowed on wired standard transport`)
    }
    const isReadOnly = cmd === 0x18 || cmd === 0x02 || cmd === 0xf0
    if (!isReadOnly && !opts.allowWrites) {
      throw new Error('Writes are locked. Allow writing before changing keyboard settings.')
    }
    return
  }

  if (transport === 'wiredV2') {
    if (cmd === 0x0f) {
      throw new Error('Factory reset command (0x0F) is permanently blocked')
    }
    if (WIRED_V2_READ_CMDS.has(cmd)) return
    if (WIRED_V2_WRITE_CMDS.has(cmd)) {
      if (!opts.allowWrites) throw new Error('Writes are locked. Allow writing before changing keyboard settings.')
      return
    }
    throw new Error(`Command 0x${cmd.toString(16).padStart(2, '0')} is not allowed on FW 769/770 transport`)
  }

  if (transport === 'wireless') {
    if (!WIRELESS_ALLOWED_CMDS.has(cmd)) {
      throw new Error(`Command 0x${cmd.toString(16).padStart(2, '0')} is not allowed on 2.4 GHz transport`)
    }
    if (WIRELESS_WRITE_CMDS.has(cmd) && !opts.allowWrites) {
      throw new Error('Writes are locked. Allow writing before changing keyboard settings.')
    }
    return
  }

  throw new Error(`Unknown transport: ${String(transport)}`)
}
