// Multi-frame GIF / static image decoder & template card renderer for the 240x135 TFT screen.

import { SCREEN_HEIGHT, SCREEN_MAX_FRAMES, SCREEN_WIDTH } from '../protocol/constants.ts'
import { rgbaToRgb565LE } from '../protocol/codecs.ts'

export type ScreenFrameSet = {
  rgb565: Uint8Array[]
  previews: string[] // data URLs for filmstrip preview
  delayMs: number
  sourceName: string
}

function drawCover(ctx: CanvasRenderingContext2D, source: CanvasImageSource, sw: number, sh: number) {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
  const scale = Math.max(SCREEN_WIDTH / sw, SCREEN_HEIGHT / sh)
  const dw = sw * scale
  const dh = sh * scale
  ctx.drawImage(source, (SCREEN_WIDTH - dw) / 2, (SCREEN_HEIGHT - dh) / 2, dw, dh)
}

export async function decodeImageFileToFrames(file: File, maxFrames = SCREEN_MAX_FRAMES): Promise<ScreenFrameSet> {
  const canvas = document.createElement('canvas')
  canvas.width = SCREEN_WIDTH
  canvas.height = SCREEN_HEIGHT
  const ctx = canvas.getContext('2d')!

  // Prefer native WebCodecs ImageDecoder for animated GIF/WebP in Chrome/Edge
  const ImageDecoderCtor = (globalThis as unknown as {
    ImageDecoder?: new (init: { data: BufferSource; type: string }) => {
      tracks: { ready: Promise<void>; selectedTrack?: { frameCount: number } }
      decode: (opts: { frameIndex: number }) => Promise<{
        image: VideoFrame & { displayWidth: number; displayHeight: number; duration?: number | null; close: () => void }
      }>
      close: () => void
    }
  }).ImageDecoder

  if (ImageDecoderCtor && (file.type === 'image/gif' || file.type === 'image/webp')) {
    try {
      const buf = await file.arrayBuffer()
      const decoder = new ImageDecoderCtor({ data: buf, type: file.type })
      await decoder.tracks.ready
      const total = Math.min(maxFrames, decoder.tracks.selectedTrack?.frameCount || 1)
      const rgb565: Uint8Array[] = []
      const previews: string[] = []
      let delayMs = 100

      for (let i = 0; i < total; i++) {
        const res = await decoder.decode({ frameIndex: i })
        const img = res.image
        if (i === 0 && img.duration && img.duration > 0) {
          delayMs = Math.max(40, Math.min(500, Math.round(img.duration / 1000)))
        }
        drawCover(ctx, img, img.displayWidth, img.displayHeight)
        img.close()
        rgb565.push(rgbaToRgb565LE(ctx.getImageData(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT).data))
        if (previews.length < 16) previews.push(canvas.toDataURL('image/png'))
      }
      decoder.close()
      return { rgb565, previews, delayMs, sourceName: file.name }
    } catch {
      // Fall back to standard single-frame Image load below
    }
  }

  // Fallback: single static image
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not decode image file'))
      el.src = url
    })
    drawCover(ctx, img, img.naturalWidth || img.width, img.naturalHeight || img.height)
    const frame = rgbaToRgb565LE(ctx.getImageData(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT).data)
    return {
      rgb565: [frame],
      previews: [canvas.toDataURL('image/png')],
      delayMs: 120,
      sourceName: file.name,
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function renderCardTemplate(
  ctx: CanvasRenderingContext2D,
  template: 'clock' | 'cyber' | 'minimal' | 'banner',
  titleText: string,
  subText: string,
): Uint8Array {
  ctx.clearRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
  const now = new Date()
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
  const dateStr = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })

  if (template === 'cyber') {
    const g = ctx.createLinearGradient(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
    g.addColorStop(0, '#100422')
    g.addColorStop(1, '#032933')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
    ctx.strokeStyle = '#ff4fd8'
    ctx.lineWidth = 3
    ctx.strokeRect(4, 4, SCREEN_WIDTH - 8, SCREEN_HEIGHT - 8)
    ctx.fillStyle = '#5ef2ff'
    ctx.font = 'bold 42px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(timeStr, SCREEN_WIDTH / 2, 66)
    ctx.fillStyle = '#ff8fe7'
    ctx.font = 'bold 14px monospace'
    ctx.fillText(titleText || 'AK980 V2', SCREEN_WIDTH / 2, 98)
    ctx.fillStyle = '#baf9ff'
    ctx.font = '11px monospace'
    ctx.fillText(subText || dateStr, SCREEN_WIDTH / 2, 118)
  } else if (template === 'minimal') {
    ctx.fillStyle = '#090b0d'
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
    ctx.fillStyle = '#f5fbfa'
    ctx.font = 'bold 46px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(timeStr, SCREEN_WIDTH / 2, 74)
    ctx.fillStyle = '#9eb7b4'
    ctx.font = '13px system-ui, sans-serif'
    ctx.fillText(subText || dateStr, SCREEN_WIDTH / 2, 102)
  } else if (template === 'banner') {
    const g = ctx.createLinearGradient(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
    g.addColorStop(0, '#1b130a')
    g.addColorStop(1, '#0c201b')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
    ctx.fillStyle = '#ffb85a'
    ctx.font = 'bold 26px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(titleText || 'AK980 V2', SCREEN_WIDTH / 2, 64)
    ctx.fillStyle = '#5be8ae'
    ctx.font = '14px monospace'
    ctx.fillText(subText || timeStr, SCREEN_WIDTH / 2, 94)
  } else {
    const g = ctx.createLinearGradient(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
    g.addColorStop(0, '#0a171c')
    g.addColorStop(1, '#16323a')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
    ctx.strokeStyle = '#5be8ae66'
    ctx.lineWidth = 2
    ctx.strokeRect(8, 8, SCREEN_WIDTH - 16, SCREEN_HEIGHT - 16)
    ctx.fillStyle = '#ffb85a'
    ctx.font = 'bold 38px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(timeStr, SCREEN_WIDTH / 2, 66)
    ctx.fillStyle = '#cce0de'
    ctx.font = '14px sans-serif'
    ctx.fillText(subText || dateStr, SCREEN_WIDTH / 2, 92)
    ctx.fillStyle = '#5be8ae'
    ctx.font = 'bold 12px monospace'
    ctx.fillText(titleText || 'AK980 V2', SCREEN_WIDTH / 2, 116)
  }

  return rgbaToRgb565LE(ctx.getImageData(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT).data)
}

export function estimateUploadSeconds(frameCount: number, isV2: boolean): number {
  const frameBytes = SCREEN_WIDTH * SCREEN_HEIGHT * 2
  const chunks = Math.ceil((256 + frameCount * frameBytes) / 4096)
  const paceMs = isV2 ? 165 : 145
  return Math.max(1, Math.round((chunks * paceMs) / 1000))
}
