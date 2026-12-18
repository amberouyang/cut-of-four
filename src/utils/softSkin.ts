/**
 * Soften blemishes and wrinkles inside a detected face.
 * Uses a real blur on the face, then locks the face's overall color
 * so it doesn't drift orange or more saturated.
 */
import { buildFaceMask, peekFaceLandmarker } from './faceLandmarker'

function clamp(n: number) {
  return n < 0 ? 0 : n > 255 ? 255 : n
}

/** Mutates `canvas` in place. `amount` is 0–100. Returns whether a face was softened. */
export function applySoftSkin(canvas: HTMLCanvasElement, amount: number): boolean {
  if (amount <= 0) return false
  const lm = peekFaceLandmarker()
  if (!lm) return false

  const faceMask = buildFaceMask(canvas, lm)
  if (!faceMask) return false

  const t = Math.min(100, amount) / 100
  const w = canvas.width
  const h = canvas.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return false

  // Stronger, bigger blur so pimples and fine wrinkles actually smooth out
  const blurPx = Math.max(4, (Math.min(w, h) / 90) * (3 + t * 10))
  const blurred = document.createElement('canvas')
  blurred.width = w
  blurred.height = h
  const bctx = blurred.getContext('2d')!
  bctx.filter = `blur(${blurPx.toFixed(2)}px)`
  bctx.drawImage(canvas, 0, 0)

  const orig = ctx.getImageData(0, 0, w, h)
  const soft = bctx.getImageData(0, 0, w, h)
  const out = orig.data
  const bd = soft.data
  const mix = 0.45 + t * 0.5

  let sumR = 0
  let sumG = 0
  let sumB = 0
  let sumW = 0

  for (let i = 0, p = 0; i < out.length; i += 4, p++) {
    const face = faceMask[p] / 255
    if (face < 0.04) continue
    const m = mix * face
    const r0 = out[i]
    const g0 = out[i + 1]
    const b0 = out[i + 2]
    sumR += r0 * face
    sumG += g0 * face
    sumB += b0 * face
    sumW += face
    out[i] = r0 * (1 - m) + bd[i] * m
    out[i + 1] = g0 * (1 - m) + bd[i + 1] * m
    out[i + 2] = b0 * (1 - m) + bd[i + 2] * m
  }

  if (sumW < 1) {
    ctx.putImageData(orig, 0, 0)
    return false
  }

  // Put the face's overall color back so blur can't warm or oversaturate it
  let newR = 0
  let newG = 0
  let newB = 0
  for (let i = 0, p = 0; i < out.length; i += 4, p++) {
    const face = faceMask[p] / 255
    if (face < 0.04) continue
    newR += out[i] * face
    newG += out[i + 1] * face
    newB += out[i + 2] * face
  }
  const dR = sumR / sumW - newR / sumW
  const dG = sumG / sumW - newG / sumW
  const dB = sumB / sumW - newB / sumW
  for (let i = 0, p = 0; i < out.length; i += 4, p++) {
    const face = faceMask[p] / 255
    if (face < 0.04) continue
    out[i] = clamp(out[i] + dR * face)
    out[i + 1] = clamp(out[i + 1] + dG * face)
    out[i + 2] = clamp(out[i + 2] + dB * face)
  }

  ctx.putImageData(orig, 0, 0)
  return true
}

/** Same 4:3 crop + mirror as captureFrame. Soft skin is optional. Returns face-found when amount > 0. */
export function drawSoftSkinPreview(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  amount: number,
): boolean {
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (!vw || !vh) return false
  const target = 4 / 3
  let sw = vw
  let sh = vw / target
  if (sh > vh) {
    sh = vh
    sw = vh * target
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return false
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.translate(canvas.width, 0)
  ctx.scale(-1, 1)
  ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  if (amount <= 0) return false
  return applySoftSkin(canvas, amount)
}
