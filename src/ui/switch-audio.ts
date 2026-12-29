// Synthetic mechanical switch sound preview using Web Audio API (no audio asset downloads).

export type SwitchProfile = 'off' | 'thock' | 'tactile' | 'clicky'

export class SwitchAudio {
  private ctx: AudioContext | null = null
  public profile: SwitchProfile = 'off'

  private ensureContext(): AudioContext | null {
    if (this.profile === 'off' || typeof window === 'undefined') return null
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return null
      this.ctx = new AudioCtx()
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
    return this.ctx
  }

  play(isSpace = false): void {
    const ctx = this.ensureContext()
    if (!ctx) return

    const now = ctx.currentTime
    const pitchScale = isSpace ? 0.72 : 0.94 + Math.random() * 0.14

    // Low body thud
    const osc = ctx.createOscillator()
    const oscGain = ctx.createGain()
    osc.type = this.profile === 'thock' ? 'triangle' : 'sine'
    const baseFreq = this.profile === 'thock' ? 145 : this.profile === 'tactile' ? 190 : 260
    osc.frequency.setValueAtTime(baseFreq * pitchScale, now)
    osc.frequency.exponentialRampToValueAtTime(52 * pitchScale, now + 0.045)
    oscGain.gain.setValueAtTime(this.profile === 'thock' ? 0.16 : 0.09, now)
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05)
    osc.connect(oscGain).connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.055)

    // Crisp transient click for clicky / tactile
    if (this.profile === 'clicky' || this.profile === 'tactile') {
      const bufSize = Math.floor(ctx.sampleRate * 0.015)
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.25))
      }
      const noise = ctx.createBufferSource()
      noise.buffer = buf
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = (this.profile === 'clicky' ? 3200 : 1800) * pitchScale
      filter.Q.value = this.profile === 'clicky' ? 2.4 : 1.1
      const nGain = ctx.createGain()
      nGain.gain.value = this.profile === 'clicky' ? 0.14 : 0.06
      noise.connect(filter).connect(nGain).connect(ctx.destination)
      noise.start(now)
    }
  }
}
