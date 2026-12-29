// WebHID transport layer for AJAZZ AK980 V2 (0C45:8009, 0C45:8039 FW 769/770, 0C45:FEFE 2.4G).
// Writes always start locked on connect and every packet passes transport-policy guards.

import {
  AK980_KEYS,
  EFFECT_PER_KEY,
  TABLE_BYTES,
  TRANSPORTS,
  VID_SONIX,
  defaultKeyEntry,
  type KeyEntry,
  type TransportKey,
} from '../protocol/constants.ts'
import {
  buildMusicRhythmPacket,
  buildV2Frame,
  buildWirelessPacket,
  encodeClockPacket,
  encodeKeymapTable,
  encodeLightingPayload,
  encodeMacroTable,
  encodePerKeyTable,
  encodeRealtimeFrame,
  encodeScreenStream,
  encodeSystemBody,
  type LightingState,
  type Macro,
  type ProfileState,
  type RGB,
  type SystemState,
} from '../protocol/codecs.ts'
import { assertCommandAllowed, assertNotBootloader } from '../protocol/transport-policy.ts'

export type LogEntry = {
  ts: string
  level: 'info' | 'ok' | 'warn' | 'err'
  message: string
}

export type ConnectionInfo = {
  transport: TransportKey
  label: string
  productName: string
  vid: number
  pid: number
  hasScreenChannel: boolean
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function pad64(data: Uint8Array | readonly number[]): Uint8Array {
  const out = new Uint8Array(64)
  const src = data instanceof Uint8Array ? data : Uint8Array.from(data)
  out.set(src.subarray(0, 64))
  return out
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

function detectTransport(device: HIDDevice): TransportKey | null {
  if (device.vendorId !== VID_SONIX) return null
  if (device.productId === 0x8009) {
    return device.collections?.some(c => c.usagePage === 0xff13) ? 'wired' : null
  }
  if (device.productId === 0x8039) {
    return device.collections?.some(c => c.usagePage === 0xff68) ? 'wiredV2' : null
  }
  if (device.productId === 0xfefe) {
    return device.collections?.some(c => c.usagePage === 0xff60) ? 'wireless' : null
  }
  return null
}

function findScreenDevice(devices: HIDDevice[], transport: TransportKey): HIDDevice | null {
  const spec = TRANSPORTS[transport]
  if (!spec.supportsScreen) return null
  return (
    devices.find(
      d =>
        d.vendorId === VID_SONIX &&
        d.productId === spec.pid &&
        d.collections?.some(c => c.usagePage === spec.screenUsagePage),
    ) ?? null
  )
}

export class AK980Client {
  private device: HIDDevice | null = null
  private screenDevice: HIDDevice | null = null
  private transport: TransportKey | null = null
  private writesAllowed = false
  private busy = false
  private rxQueue: Uint8Array[] = []
  private onInput = (ev: HIDInputReportEvent) => {
    const bytes = new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength)
    this.rxQueue.push(new Uint8Array(bytes))
    if (this.rxQueue.length > 64) this.rxQueue.shift()
  }
  private onLog: (entry: LogEntry) => void

  constructor(onLog: (entry: LogEntry) => void) {
    this.onLog = onLog
  }

  private log(level: LogEntry['level'], message: string) {
    this.onLog({
      ts: new Date().toLocaleTimeString([], { hour12: false }),
      level,
      message,
    })
  }

  get connected(): boolean {
    return Boolean(this.device?.opened && this.transport)
  }

  get isWriteUnlocked(): boolean {
    return this.writesAllowed
  }

  setWriteUnlocked(unlocked: boolean) {
    this.writesAllowed = unlocked
    this.log(unlocked ? 'warn' : 'info', unlocked ? 'Hardware writes unlocked for this session' : 'Hardware writes locked')
  }

  get info(): ConnectionInfo | null {
    if (!this.device || !this.transport) return null
    const spec = TRANSPORTS[this.transport]
    return {
      transport: this.transport,
      label: spec.label,
      productName: this.device.productName || 'AJAZZ AK980 V2',
      vid: this.device.vendorId,
      pid: this.device.productId,
      hasScreenChannel: Boolean(this.screenDevice),
    }
  }

  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'hid' in navigator
  }

  async connect(): Promise<ConnectionInfo> {
    if (!AK980Client.isSupported()) {
      throw new Error('WebHID is not available in this browser. Open in desktop Chrome, Edge, or Brave.')
    }
    const picked = await navigator.hid.requestDevice({
      filters: [
        { vendorId: VID_SONIX, productId: 0x8009, usagePage: 0xff13 },
        { vendorId: VID_SONIX, productId: 0x8039, usagePage: 0xff68 },
        { vendorId: VID_SONIX, productId: 0xfefe, usagePage: 0xff60 },
      ],
    })
    if (!picked.length) throw new Error('No keyboard selected.')

    const dev = picked.find(d => detectTransport(d) !== null)
    if (!dev) {
      throw new Error('Selected interface is not a supported AK980 V2 command channel.')
    }
    const transport = detectTransport(dev)!
    if (!dev.opened) await dev.open()

    // Check if the browser already granted the screen bulk interface too.
    const granted = await navigator.hid.getDevices()
    const scrDev = findScreenDevice(granted, transport)
    if (scrDev && !scrDev.opened) {
      try {
        await scrDev.open()
      } catch {
        this.log('warn', 'TFT screen bulk interface found but could not be opened.')
      }
    }

    this.device = dev
    this.screenDevice = scrDev?.opened ? scrDev : null
    this.transport = transport
    this.writesAllowed = false // Always start locked on connect
    this.rxQueue = []
    dev.addEventListener('inputreport', this.onInput)

    const info = this.info!
    this.log('ok', `Connected to ${info.productName} via ${info.label} (${info.vid.toString(16).toUpperCase()}:${info.pid.toString(16).toUpperCase()})`)
    return info
  }

  async requestScreenChannel(): Promise<boolean> {
    if (!this.transport || !TRANSPORTS[this.transport].supportsScreen) {
      throw new Error('TFT screen upload is only available over USB-C.')
    }
    const spec = TRANSPORTS[this.transport]
    const picked = await navigator.hid.requestDevice({
      filters: [{ vendorId: VID_SONIX, productId: spec.pid, usagePage: spec.screenUsagePage }],
    })
    const scr = picked[0]
    if (!scr) return false
    if (!scr.opened) await scr.open()
    this.screenDevice = scr
    this.log('ok', 'TFT screen bulk interface connected (240×135 RGB565 ready)')
    return true
  }

  async disconnect(): Promise<void> {
    this.writesAllowed = false
    if (this.device) {
      this.device.removeEventListener('inputreport', this.onInput)
      try {
        if (this.device.opened) await this.device.close()
      } catch {
        // ignore close errors
      }
    }
    if (this.screenDevice && this.screenDevice !== this.device) {
      try {
        if (this.screenDevice.opened) await this.screenDevice.close()
      } catch {
        // ignore close errors
      }
    }
    this.device = null
    this.screenDevice = null
    this.transport = null
    this.rxQueue = []
    this.log('info', 'Disconnected (writes locked)')
  }

  // --- Low-level guarded packet helpers ---

  private async setFeature(payload: Uint8Array, cmd?: number, isDataChunk = false): Promise<void> {
    if (!this.device || !this.transport) throw new Error('Keyboard not connected')
    assertNotBootloader(payload)
    if (cmd !== undefined) {
      assertCommandAllowed(this.transport, cmd, { allowWrites: this.writesAllowed, isDataChunk })
    }
    await this.device.sendFeatureReport(0x00, toArrayBuffer(pad64(payload)))
  }

  private async getFeature(): Promise<Uint8Array> {
    if (!this.device) throw new Error('Keyboard not connected')
    const view = await this.device.receiveFeatureReport(0x00)
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
  }

  private async wiredWaitReady(timeoutMs = 1500): Promise<void> {
    const end = Date.now() + timeoutMs
    while (Date.now() < end) {
      await this.setFeature(pad64([0x04, 0x18]), 0x18)
      await sleep(10)
      try {
        const rd = await this.getFeature()
        const status = rd.length > 3 ? rd[3] : 1
        if (status === 0x01) return
      } catch {
        return
      }
      await sleep(25)
    }
  }

  private async wiredTransaction(
    headerCmd: number,
    headerBytes: readonly number[],
    packets: readonly Uint8Array[],
    endTransaction = true,
  ): Promise<void> {
    assertCommandAllowed('wired', headerCmd, { allowWrites: this.writesAllowed })
    await this.wiredWaitReady(1200)
    await this.setFeature(pad64(headerBytes), headerCmd)
    await sleep(36)
    for (const pkt of packets) {
      await this.setFeature(pad64(pkt), undefined, true)
      await sleep(36)
    }
    if (endTransaction) {
      await this.setFeature(pad64([0x04, 0xf0]), 0xf0)
      await sleep(40)
    }
  }

  private async wirelessSend(body: Uint8Array | readonly number[], retries = 4): Promise<Uint8Array> {
    if (!this.device || this.transport !== 'wireless') throw new Error('2.4 GHz dongle not connected')
    const cmd = body[0]
    assertCommandAllowed('wireless', cmd, { allowWrites: this.writesAllowed })
    const pkt = buildWirelessPacket(body)
    assertNotBootloader(pkt)
    for (let attempt = 0; attempt < retries; attempt++) {
      this.rxQueue = []
      await this.device.sendReport(0x00, toArrayBuffer(pkt))
      const end = Date.now() + 750
      while (Date.now() < end) {
        if (this.rxQueue.length) {
          const r = this.rxQueue.shift()!
          if (r[0] === cmd) return r
        }
        await sleep(12)
      }
    }
    throw new Error('Keyboard did not reply via 2.4 GHz dongle. Press a key to wake it.')
  }

  private async wirelessBulkTable(cmd: number, table576: Uint8Array): Promise<void> {
    if (!this.device || this.transport !== 'wireless') throw new Error('2.4 GHz dongle not connected')
    assertCommandAllowed('wireless', cmd, { allowWrites: this.writesAllowed })
    for (let seq = 0; seq < 20; seq++) {
      const body = new Uint8Array(31)
      body[0] = cmd
      body[1] = 0x1c
      body[2] = seq
      body.set(table576.subarray(seq * 28, seq * 28 + 28), 3)
      const pkt = buildWirelessPacket(body)
      assertNotBootloader(pkt)
      await this.device.sendReport(0x00, toArrayBuffer(pkt))
      await sleep(25)
    }
    const foot = new Uint8Array(23)
    foot[0] = cmd
    foot[1] = 0x10
    foot[2] = 20
    foot.set(table576.subarray(560, 576), 3)
    foot.set([0, cmd, 0x10, 20], 19)
    const fpkt = buildWirelessPacket(foot)
    assertNotBootloader(fpkt)
    await this.device.sendReport(0x00, toArrayBuffer(fpkt))
  }

  private async v2Exchange(cmd: number, data: Uint8Array, addrStart = 0, lastFlag = true): Promise<Uint8Array> {
    if (!this.device || this.transport !== 'wiredV2') throw new Error('FW 769/770 device not connected')
    assertCommandAllowed('wiredV2', cmd, { allowWrites: this.writesAllowed })
    const chunkSize = 56
    const chunks = Math.max(1, Math.ceil(data.length / chunkSize))
    const out = new Uint8Array(data.length)

    for (let i = 0; i < chunks; i++) {
      const off = i * chunkSize
      const part = data.subarray(off, off + chunkSize)
      const addr = addrStart + off
      const frame = buildV2Frame(cmd, addr, part, lastFlag && i === chunks - 1)
      assertNotBootloader(frame)

      let got: Uint8Array | null = null
      for (let attempt = 0; attempt < 4 && !got; attempt++) {
        this.rxQueue = []
        await this.device.sendReport(0x00, toArrayBuffer(frame))
        const end = Date.now() + 600
        while (Date.now() < end && !got) {
          if (this.rxQueue.length) {
            const r = this.rxQueue.shift()!
            if (r[0] === 0x55 && r[1] === cmd && r[3] === frame[3] && r[4] === frame[4]) {
              got = r
              break
            }
          }
          await sleep(10)
        }
      }
      if (!got) throw new Error(`No response for FW 769/770 command 0x${cmd.toString(16)}`)
      out.set(got.subarray(8, 8 + part.length), off)
    }
    return out
  }

  // --- High-level operations ---

  async applyLighting(state: LightingState): Promise<void> {
    if (!this.connected || !this.transport) throw new Error('Keyboard not connected')
    if (this.busy) throw new Error('Another transfer is in progress')
    this.busy = true
    try {
      const isV2 = this.transport === 'wiredV2'
      const payload = encodeLightingPayload(state, isV2)
      if (this.transport === 'wired') {
        await this.wiredTransaction(0x13, [0x04, 0x13, 0, 0, 0, 0, 0, 0, 0x01], [pad64(payload)])
      } else if (this.transport === 'wiredV2') {
        await this.v2Exchange(0x23, payload)
      } else {
        const body = new Uint8Array(19)
        body.set([0x05, 0x10, 0x00], 0)
        body.set(payload, 3)
        await this.wirelessSend(body)
      }
      this.log('ok', `Applied lighting (effect ${state.effect === EFFECT_PER_KEY ? 'Per-Key' : state.effect}, brightness ${state.brightness}/5)`)
    } finally {
      this.busy = false
    }
  }

  async applyPerKey(colors: Record<number, RGB>, brightness = 5): Promise<void> {
    if (!this.connected || !this.transport) throw new Error('Keyboard not connected')
    if (this.busy) throw new Error('Another transfer is in progress')
    this.busy = true
    try {
      if (this.transport === 'wired') {
        const tab = encodePerKeyTable(colors)
        const pkts = Array.from({ length: 9 }, (_, i) => tab.subarray(i * 64, i * 64 + 64))
        await this.wiredTransaction(0x23, [0x04, 0x23, 0, 0, 0, 0, 0, 0, 0x09], pkts)
        await this.wiredWaitReady(1500)
        const mode = encodeLightingPayload({ effect: EFFECT_PER_KEY, rgb: [0, 0, 0], colorful: false, brightness, speed: 3, direction: 0 })
        await this.wiredTransaction(0x13, [0x04, 0x13, 0, 0, 0, 0, 0, 0, 0x01], [pad64(mode)])
      } else if (this.transport === 'wiredV2') {
        const tab = encodePerKeyTable(colors).subarray(0, 512)
        await this.v2Exchange(0x24, tab)
        await sleep(60)
        const mode = encodeLightingPayload({ effect: EFFECT_PER_KEY, rgb: [0, 0, 0], colorful: false, brightness, speed: 3, direction: 0 }, true)
        await this.v2Exchange(0x23, mode)
      } else {
        const tab = encodePerKeyTable(colors)
        const modeBody = new Uint8Array(19)
        modeBody.set([0x05, 0x10, 0x00, EFFECT_PER_KEY], 0)
        modeBody[12] = Math.max(0, Math.min(5, brightness))
        modeBody[17] = 0xaa
        modeBody[18] = 0x55
        await this.wirelessSend(modeBody)
        await this.wirelessBulkTable(0x14, tab)
        await sleep(300)
      }
      this.log('ok', 'Applied per-key RGB map')
    } finally {
      this.busy = false
    }
  }

  async applyKeymap(overrides: Record<number, KeyEntry>, layer: 'top' | 'fn'): Promise<void> {
    if (!this.connected || !this.transport) throw new Error('Keyboard not connected')
    if (this.busy) throw new Error('Another transfer is in progress')
    this.busy = true
    try {
      if (this.transport === 'wired') {
        const tab = encodeKeymapTable(overrides)
        const cmd = layer === 'top' ? 0x11 : 0x27
        const pkts = Array.from({ length: 9 }, (_, i) => tab.subarray(i * 64, i * 64 + 64))
        await this.wiredTransaction(cmd, [0x04, cmd, 0, 0, 0, 0, 0, 0, 0x09], pkts)
      } else if (this.transport === 'wiredV2') {
        const cmd = layer === 'top' ? 0x22 : 0x26
        const tab = encodeKeymapTable(overrides).subarray(0, 512)
        await this.v2Exchange(cmd, tab)
      } else {
        if (layer === 'fn') {
          try {
            await this.wirelessSend([0x20, 0x01], 2)
          } catch {
            // wake link best effort
          }
          const empty = new Uint8Array(TABLE_BYTES)
          empty[574] = 0xaa
          empty[575] = 0x55
          await this.wirelessBulkTable(0x12, empty)
          await sleep(1400)
        }
        const cmd = layer === 'top' ? 0x03 : 0x0d
        const entries = Object.entries(overrides)
        if (!entries.length && layer === 'top') {
          // Restore Space as safe no-op confirmation
          const space = AK980_KEYS.find(k => k.keyIndex === 94)!
          const def = defaultKeyEntry(space)
          await this.wirelessSend([cmd, 0x04, space.keyIndex, def[0], def[1], def[2]])
        }
        for (const [idxStr, e] of entries) {
          await this.wirelessSend([cmd, 0x04, Number(idxStr), e[0], e[1], e[2]])
        }
      }
      this.log('ok', `Applied ${layer === 'top' ? 'Base' : 'FN'} keymap (${Object.keys(overrides).length} overrides)`)
    } finally {
      this.busy = false
    }
  }

  async applyMacros(macros: readonly Macro[]): Promise<void> {
    if (!this.connected || !this.transport) throw new Error('Keyboard not connected')
    if (this.busy) throw new Error('Another transfer is in progress')
    this.busy = true
    try {
      const table = encodeMacroTable(macros)
      if (this.transport === 'wired') {
        const pktsCount = table.length / 64
        const pkts = Array.from({ length: pktsCount }, (_, i) => table.subarray(i * 64, i * 64 + 64))
        await this.wiredTransaction(0x15, [0x04, 0x15, 0, 0, 0, 0, 0, 0, pktsCount], pkts)
      } else if (this.transport === 'wiredV2') {
        await this.v2Exchange(0x25, table)
      } else {
        const chunks = Math.ceil(table.length / 28)
        for (let seq = 0; seq < chunks; seq++) {
          const isLast = seq === chunks - 1
          const body = new Uint8Array(31)
          body[0] = 0x09
          body[1] = isLast ? 0x14 : 0x1c
          body[2] = seq
          body.set(table.subarray(seq * 28, seq * 28 + 28), 3)
          if (isLast) {
            body[29] = 0xaa
            body[30] = 0x55
          }
          const pkt = buildWirelessPacket(body)
          assertNotBootloader(pkt)
          await this.device!.sendReport(0x00, toArrayBuffer(pkt))
          await sleep(25)
        }
      }
      this.log('ok', `Applied ${macros.filter(m => m.events.length).length} macro(s) (${table.length} bytes)`)
    } finally {
      this.busy = false
    }
  }

  async applySystem(state: SystemState): Promise<void> {
    if (!this.connected || !this.transport) throw new Error('Keyboard not connected')
    if (this.busy) throw new Error('Another transfer is in progress')
    this.busy = true
    try {
      const body = encodeSystemBody(state)
      if (this.transport === 'wired') {
        await this.wiredTransaction(0x17, [0x04, 0x17, 0x01, 0, 0, 0, 0, 0, 0x01], [body])
      } else if (this.transport === 'wiredV2') {
        const v2 = new Uint8Array(56)
        v2[2] = state.fnToggle ? 1 : 0
        v2[3] = state.sleep === 0 ? 0 : state.sleep === 1 ? 1 : state.sleep === 2 ? 5 : 30
        v2[4] = Math.max(1, Math.min(5, state.level))
        await this.v2Exchange(0x21, v2)
      } else {
        const pkt = new Uint8Array(19)
        pkt.set([0x07, 0x10, 0x00], 0)
        pkt.set(body.subarray(0, 14), 3)
        pkt[17] = 0xaa
        pkt[18] = 0x55
        await sleep(300)
        await this.wirelessSend(pkt)
      }
      this.log('ok', `Applied system settings (sleep=${state.sleep}, response=${state.level}, FN toggle=${state.fnToggle})`)
    } finally {
      this.busy = false
    }
  }

  async syncClock(when: Date = new Date()): Promise<void> {
    if (!this.connected || !this.transport) throw new Error('Keyboard not connected')
    const pkt = encodeClockPacket(when, this.transport === 'wiredV2')
    if (this.transport === 'wired') {
      await this.wiredTransaction(0x28, [0x04, 0x28, 0, 0, 0, 0, 0, 0, 0x01], [pkt])
    } else if (this.transport === 'wiredV2') {
      await this.v2Exchange(0x34, pkt)
    } else {
      const body = new Uint8Array(19)
      body.set([0x0c, 0x10, 0x00], 0)
      body.set(pkt.subarray(0, 14), 3)
      body[17] = 0xaa
      body[18] = 0x55
      await this.wirelessSend(body)
    }
    this.log('ok', `Synced TFT clock to ${when.toLocaleString()}`)
  }

  async sendRealtimeFrame(colors: Record<number, RGB>): Promise<void> {
    if (!this.connected || !this.transport || !this.writesAllowed) return
    const frame = encodeRealtimeFrame(colors)
    if (this.transport === 'wired') {
      await this.setFeature(pad64([0x04, 0x20, 0, 0, 0, 0, 0, 0, 0x08]), 0x20)
      await sleep(6)
      for (let i = 0; i < 8; i++) {
        await this.setFeature(frame.subarray(i * 64, i * 64 + 64), undefined, true)
        await sleep(3)
      }
      await this.setFeature(pad64([0x04, 0x02]), 0x02)
    } else if (this.transport === 'wiredV2') {
      await this.v2Exchange(0x32, frame)
    }
  }

  async sendMusicRhythmFrame(scheme: number, bg: number, ampPct: number, levels: readonly number[]): Promise<void> {
    if (!this.device || this.transport !== 'wireless' || !this.writesAllowed) return
    const pkt = buildMusicRhythmPacket(scheme, bg, ampPct, levels)
    assertNotBootloader(pkt)
    await this.device.sendReport(0x00, toArrayBuffer(pkt))
  }

  async readLighting(): Promise<Uint8Array | null> {
    if (!this.connected || this.transport !== 'wiredV2') return null
    const data = await this.v2Exchange(0x13, new Uint8Array(16))
    this.log('info', `Read lighting back (effect=${data[0]}, brightness=${data[9]}/5, speed=${data[10]}/5)`)
    return data
  }

  async readKeymap(layer: 'top' | 'fn'): Promise<Uint8Array | null> {
    if (!this.connected || this.transport !== 'wiredV2') return null
    const cmd = layer === 'top' ? 0x12 : 0x16
    const data = await this.v2Exchange(cmd, new Uint8Array(512))
    this.log('info', `Read ${layer === 'top' ? 'Base' : 'FN'} keymap (${data.length} bytes)`)
    return data
  }

  async uploadScreen(
    framesRgb565: readonly Uint8Array[],
    delayMs: number,
    onProgress: (pct: number, chunk: number, totalChunks: number) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    if (!this.connected || !this.transport) throw new Error('Keyboard not connected')
    if (!TRANSPORTS[this.transport].supportsScreen) {
      throw new Error('TFT screen upload is not supported over the 2.4 GHz dongle.')
    }
    if (!this.screenDevice) {
      const ok = await this.requestScreenChannel()
      if (!ok || !this.screenDevice) throw new Error('TFT screen bulk interface was not granted.')
    }
    assertCommandAllowed(this.transport, this.transport === 'wired' ? 0x72 : 0x50, { allowWrites: this.writesAllowed })

    const stream = encodeScreenStream(framesRgb565, delayMs)
    const chunks = stream.length / 4096
    this.log('info', `Uploading ${framesRgb565.length} frame(s) (${chunks} chunks) to TFT screen...`)

    if (this.transport === 'wired') {
      await this.wiredWaitReady(1500)
      await this.setFeature(pad64([0x04, 0x72, 0x02, 0, 0, 0, 0, 0, chunks & 0xff, (chunks >> 8) & 0xff]), 0x72)
      await sleep(80)
      for (let i = 0; i < chunks; i++) {
        if (signal?.aborted) {
          this.log('warn', `TFT screen upload cancelled at chunk ${i}/${chunks}`)
          throw new Error('Upload cancelled')
        }
        const chunk = stream.subarray(i * 4096, i * 4096 + 4096)
        await this.screenDevice.sendReport(0x00, toArrayBuffer(chunk))
        onProgress(Math.round(((i + 1) / chunks) * 100), i + 1, chunks)
        await sleep(140) // Critical: sending faster stalls keyboard at ~93%
      }
    } else {
      for (let i = 0; i < chunks; i++) {
        if (signal?.aborted) {
          this.log('warn', `TFT screen upload cancelled at chunk ${i}/${chunks}`)
          throw new Error('Upload cancelled')
        }
        const out = new Uint8Array(4104)
        out[0] = 0xaa
        out[1] = 0x50
        out[2] = i & 0xff
        out[3] = (i >> 8) & 0xff
        out[4] = chunks & 0xff
        out[5] = (chunks >> 8) & 0xff
        out[6] = 0x50
        out[7] = 0x06
        out.set(stream.subarray(i * 4096, i * 4096 + 4096), 8)
        assertNotBootloader(out)
        await this.screenDevice.sendReport(0x00, toArrayBuffer(out))
        onProgress(Math.round(((i + 1) / chunks) * 100), i + 1, chunks)
        await sleep(160)
      }
    }
    this.log('ok', `TFT screen upload complete (${chunks} chunks)`)
  }

  async applyProfile(profile: ProfileState, onStep?: (label: string) => void): Promise<void> {
    if (!this.writesAllowed) throw new Error('Writes are locked. Allow writing before applying changes.')
    onStep?.('Saving lighting...')
    await this.applyLighting(profile.lighting)
    if (profile.lighting.effect === EFFECT_PER_KEY) {
      onStep?.('Saving per-key RGB...')
      await this.applyPerKey(profile.perKey, profile.lighting.brightness)
    }
    if (Object.keys(profile.keymapTop).length > 0) {
      onStep?.('Saving Base keymap...')
      await this.applyKeymap(profile.keymapTop, 'top')
    }
    if (Object.keys(profile.keymapFn).length > 0) {
      onStep?.('Saving FN keymap...')
      await this.applyKeymap(profile.keymapFn, 'fn')
    }
    if (profile.macros.some(m => m.events.length > 0)) {
      onStep?.('Saving macros...')
      await this.applyMacros(profile.macros)
    }
    onStep?.('Saving system settings...')
    await this.applySystem(profile.system)
  }
}
