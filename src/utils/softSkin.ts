/**
 * Light skin softening inside a detected face.
 * Only knocks down fine texture (blemishes / small wrinkles).
 * Keeps nose, brows, and overall face shape.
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

  // Small blur = texture only. Big blur was wiping out the nose and looking scary.
  const blurPx = 1.2 + t * 2.8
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
  // Gentle mix even at 100 — still looks like you, just smoother
  const mix = 0.18 + t * 0.32

  let touched = false
  for (let i = 0, p = 0; i < out.length; i += 4, p++) {
    const face = faceMask[p] / 255
    if (face < 0.05) continue
    touched = true
    const m = mix * face
    // Soften brightness detail only so color stays natural
    const r = out[i]
    const g = out[i + 1]
    const b = out[i + 2]
    const y = 0.299 * r + 0.587 * g + 0.114 * b
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
    const blurY = 0.299 * bd[i] + 0.587 * bd[i + 1] + 0.114 * bd[i + 2]
    // Pull only a little of the high-frequency bump toward the blur
    const newY = y * (1 - m) + blurY * m
    out[i] = clamp(newY + 1.402 * (cr - 128))
    out[i + 1] = clamp(newY - 0.344136 * (cb - 128) - 0.714136 * (cr - 128))
    out[i + 2] = clamp(newY + 1.772 * (cb - 128))
  }

  if (!touched) return false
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
