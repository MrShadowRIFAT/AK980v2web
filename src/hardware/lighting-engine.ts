// Real-time effect preview engine for the 97-key AK980 V2 grid.

import { AK980_KEYS, BOARD_HEIGHT_U, BOARD_WIDTH_U, EFFECT_PER_KEY } from '../protocol/constants.ts'
import type { LightingState, RGB } from '../protocol/codecs.ts'

function hslToRgb(h: number, s: number, l: number): RGB {
  const hue = ((h % 360) + 360) % 360
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = l - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (hue < 60) [r, g, b] = [c, x, 0]
  else if (hue < 120) [r, g, b] = [x, c, 0]
  else if (hue < 180) [r, g, b] = [0, c, x]
  else if (hue < 240) [r, g, b] = [0, x, c]
  else if (hue < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
}

function scale(rgb: RGB, k: number): RGB {
  const f = Math.max(0, Math.min(1, k))
  return [Math.round(rgb[0] * f), Math.round(rgb[1] * f), Math.round(rgb[2] * f)]
}

export type LiveMode = 'off' | 'rainbow' | 'aurora' | 'fire' | 'ocean' | 'matrix' | 'pulse' | 'audio'

export type AudioSample = {
  bars: readonly number[]
  bass: number
  energy: number
}

export function computeFrame(
  lighting: LightingState,
  perKey: Record<number, RGB>,
  tSec: number,
  liveMode: LiveMode = 'off',
  activePresses?: ReadonlyMap<number, number>,
  audio?: AudioSample,
): Record<number, RGB> {
  const out: Record<number, RGB> = {}
  const br = lighting.brightness / 5
  const spd = 0.5 + lighting.speed * 0.45
  const t = tSec * spd
  const dir = lighting.direction ? -1 : 1

  for (const key of AK980_KEYS) {
    const nx = key.x / BOARD_WIDTH_U
    const ny = key.y / BOARD_HEIGHT_U
    let rgb: RGB = [0, 0, 0]

    if (liveMode !== 'off') {
      if (liveMode === 'rainbow') rgb = hslToRgb(nx * 360 - t * 110, 0.95, 0.55)
      else if (liveMode === 'audio') {
        const colIdx = Math.min(18, Math.max(0, Math.floor(nx * 19)))
        const bar = (audio?.bars[colIdx] ?? 2) / 6
        const rowThresh = 1 - ny
        if (bar >= rowThresh - 0.08) {
          rgb = hslToRgb(140 - bar * 130 + (audio?.bass ?? 0) * 20, 0.95, 0.52)
        } else {
          rgb = [8, 12, 18]
        }
      } else if (liveMode === 'aurora') {
        const w = Math.sin(nx * 6 + t * 1.4) * Math.cos(ny * 4 - t * 0.9)
        rgb = hslToRgb(145 + w * 65 + Math.sin(t * 0.4) * 30, 0.85, 0.42 + w * 0.18)
      } else if (liveMode === 'fire') {
        const flick = 0.55 + 0.45 * Math.sin(t * 8 + key.keyIndex * 1.7 + (1 - ny) * 5)
        rgb = hslToRgb(5 + (1 - ny) * 38, 1, 0.25 + flick * 0.35 * (0.35 + ny * 0.65))
      } else if (liveMode === 'ocean') {
        const wave = 0.5 + 0.5 * Math.sin(nx * 7 + t * 1.8 + ny * 2.5)
        rgb = hslToRgb(185 + wave * 42, 0.9, 0.26 + wave * 0.34)
      } else if (liveMode === 'matrix') {
        const col = Math.floor(key.x)
        const drop = (t * 2.2 + (col * 0.71) % 1) % 1.4
        const d = Math.abs(ny - drop)
        const glow = d < 0.25 ? 1 - d / 0.25 : 0.08
        rgb = [Math.round(glow * 30), Math.round(glow * 255), Math.round(glow * 120)]
      } else if (liveMode === 'pulse') {
        const p = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 2.6))
        rgb = scale(lighting.rgb, p)
      }
      out[key.lightIndex] = scale(rgb, Math.max(0.25, br))
      continue
    }

    if (br <= 0.001) {
      out[key.lightIndex] = [0, 0, 0]
      continue
    }

    const base: RGB = lighting.colorful
      ? hslToRgb((nx * 260 + ny * 80 + t * 60) % 360, 0.92, 0.55)
      : lighting.rgb

    if (lighting.effect === EFFECT_PER_KEY) {
      rgb = perKey[key.lightIndex] ?? [0, 0, 0]
    } else if (lighting.effect === 1) {
      // Static
      rgb = lighting.rgb
    } else if (lighting.effect === 7 || lighting.effect === 17) {
      // Breath / Pulsating
      const b = 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(t * 1.8))
      rgb = scale(base, b)
    } else if (lighting.effect === 8 || lighting.effect === 6) {
      // Spectrum / Colourful
      rgb = hslToRgb((t * 70 + (lighting.effect === 6 ? nx * 180 : 0)) % 360, 0.92, 0.55)
    } else if (lighting.effect === 10 || lighting.effect === 11 || lighting.effect === 16 || lighting.effect === 19) {
      // Scrolling / Rolling / Flowing / Shuttle
      const pos = (nx * 3.2 * dir - t * 1.2)
      const wave = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(pos * Math.PI))
      rgb = lighting.colorful ? hslToRgb((pos * 90) % 360, 0.95, 0.52) : scale(base, wave)
    } else if (lighting.effect === 12) {
      // Rotating
      const angle = Math.atan2(ny - 0.5, nx - 0.5)
      rgb = hslToRgb(((angle * 180) / Math.PI + t * 120 * dir) % 360, 0.95, 0.55)
    } else if (lighting.effect === 9 || lighting.effect === 13 || lighting.effect === 15) {
      // Outward / Explode / Ripples
      const dist = Math.hypot(nx - 0.5, ny - 0.5)
      const ring = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(dist * 16 - t * 3.2))
      rgb = scale(base, ring)
    } else if (lighting.effect === 4 || lighting.effect === 5) {
      // Glittering / Fluttering
      const twinkle = 0.18 + 0.82 * Math.max(0, Math.sin(t * 4.5 + key.keyIndex * 2.3)) ** 3
      rgb = scale(base, twinkle)
    } else if (lighting.effect === 18) {
      // Tilt
      const diag = nx * 0.7 + ny * 0.7
      const wave = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(diag * 9 * dir - t * 2.5))
      rgb = scale(base, wave)
    } else if (lighting.effect === 14) {
      // Launch
      const wave = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(ny * 8 - t * 3.0))
      rgb = scale(base, wave)
    } else {
      // Reactive effects (SingleOn/SingleOff) dim gently unless pressed
      rgb = lighting.effect === 3 ? scale(base, 0.85) : scale(base, 0.22)
    }

    if (activePresses && activePresses.has(key.keyIndex)) {
      const age = (performance.now() - activePresses.get(key.keyIndex)!) / 700
      if (age < 1) {
        const boost = 1 - age
        rgb = [
          Math.min(255, Math.round(rgb[0] + (255 - rgb[0]) * boost * 0.8)),
          Math.min(255, Math.round(rgb[1] + (255 - rgb[1]) * boost * 0.8)),
          Math.min(255, Math.round(rgb[2] + (255 - rgb[2]) * boost * 0.8)),
        ]
      }
    }

    out[key.lightIndex] = scale(rgb, br)
  }

  return out
}
