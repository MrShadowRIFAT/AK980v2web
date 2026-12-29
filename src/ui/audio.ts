// Real-time Web Audio analyzer for Music Rhythm (19 bars, 0..6) and USB-C audio-reactive RGB.

export type AudioSourceKind = 'demo' | 'mic' | 'system'

export class MusicAnalyzer {
  private ctx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private stream: MediaStream | null = null
  private bins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(256))
  public source: AudioSourceKind = 'demo'

  get active(): boolean {
    return this.source !== 'demo' && Boolean(this.analyser)
  }

  async start(kind: AudioSourceKind): Promise<void> {
    this.stop()
    this.source = kind
    if (kind === 'demo') return

    const stream =
      kind === 'mic'
        ? await navigator.mediaDevices.getUserMedia({ audio: true })
        : await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })

    const audioTracks = stream.getAudioTracks()
    if (!audioTracks.length) {
      stream.getTracks().forEach(t => t.stop())
      throw new Error('No audio track was shared. Select a tab/screen with "Share audio" enabled.')
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AudioCtx()
    const src = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    analyser.smoothingTimeConstant = 0.72
    src.connect(analyser)

    this.ctx = ctx
    this.analyser = analyser
    this.stream = stream
    this.bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
  }

  stop(): void {
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop())
      this.stream = null
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {})
      this.ctx = null
    }
    this.analyser = null
    this.source = 'demo'
  }

  /** Returns 19 equalizer bar levels (0..6) and normalized bass energy (0..1). */
  sample(tSec: number, gain = 1.0): { bars: number[]; bass: number; energy: number } {
    if (!this.analyser || this.source === 'demo') {
      const bars = Array.from({ length: 19 }, (_, i) => {
        const wave = 0.5 + 0.5 * Math.sin(tSec * 5.0 + i * 0.52) * Math.cos(tSec * 1.7 + i * 0.19)
        return Math.max(0, Math.min(6, Math.round(wave * 6 * gain)))
      })
      const bass = Math.max(0, Math.min(1, 0.5 + 0.5 * Math.sin(tSec * 6.2)))
      const energy = bars.reduce((a, b) => a + b, 0) / (19 * 6)
      return { bars, bass, energy }
    }

    this.analyser.getByteFrequencyData(this.bins)
    const n = this.bins.length
    const bars: number[] = []
    for (let i = 0; i < 19; i++) {
      // Logarithmic-ish grouping so bass & mids map naturally across 19 columns
      const start = Math.floor(Math.pow(i / 19, 1.75) * (n * 0.72))
      const end = Math.max(start + 1, Math.floor(Math.pow((i + 1) / 19, 1.75) * (n * 0.72)))
      let sum = 0
      for (let j = start; j < end && j < n; j++) sum += this.bins[j]
      const avg = sum / Math.max(1, end - start) / 255
      bars.push(Math.max(0, Math.min(6, Math.round(avg * 6.4 * gain))))
    }
    let bassSum = 0
    const bassEnd = Math.min(12, n)
    for (let i = 1; i < bassEnd; i++) bassSum += this.bins[i]
    const bass = Math.max(0, Math.min(1, (bassSum / Math.max(1, bassEnd - 1) / 255) * gain))
    const energy = Math.max(0, Math.min(1, bars.reduce((a, b) => a + b, 0) / (19 * 6)))
    return { bars, bass, energy }
  }
}
