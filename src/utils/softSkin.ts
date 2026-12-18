/**
 * Soften skin-looking pixels by blending a blurred copy over them.
 * Eyes, hair, clothes, and background stay mostly sharp.
 */

function skinWeight(r: number, g: number, b: number): number {
  const y = 0.299 * r + 0.587 * g + 0.114 * b
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
  if (y < 45 || y > 245) return 0
  // skip strong greens / blues (clothes, background)
  if (b > r + 25 && b > g + 10) return 0
  if (g > r + 20 && g > b + 10) return 0
  const dCr = Math.abs(cr - 148)
  const dCb = Math.abs(cb - 108)
  if (dCr > 42 || dCb > 32) return 0
  const score = 1 - Math.max(dCr / 42, dCb / 32)
  // ease off on very dark pixels (lashes, brows, hair edges)
  const yFactor = y < 80 ? (y - 45) / 35 : 1
  return Math.max(0, Math.min(1, score * yFactor))
}

/** Mutates `canvas` in place. `amount` is 0–100. */
export function applySoftSkin(canvas: HTMLCanvasElement, amount: number) {
  if (amount <= 0) return
  const t = Math.min(100, amount) / 100
  const w = canvas.width
  const h = canvas.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return

  // blur radius scales with size so 640 previews and 960 captures feel similar
  const blurPx = Math.max(2, (Math.min(w, h) / 180) * (2 + t * 8))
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
  const mix = 0.3 + t * 0.55

  for (let i = 0; i < out.length; i += 4) {
    const weight = skinWeight(out[i], out[i + 1], out[i + 2])
    if (weight < 0.04) continue
    const m = mix * weight
    out[i] = out[i] * (1 - m) + bd[i] * m
    out[i + 1] = out[i + 1] * (1 - m) + bd[i + 1] * m
    out[i + 2] = out[i + 2] * (1 - m) + bd[i + 2] * m
  }
  ctx.putImageData(orig, 0, 0)
}

/** Same 4:3 crop + mirror as captureFrame, then soft-skin for the live preview. */
export function drawSoftSkinPreview(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  amount: number,
) {
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (!vw || !vh) return
  const target = 4 / 3
  let sw = vw
  let sh = vw / target
  if (sh > vh) {
    sh = vh
    sw = vh * target
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.translate(canvas.width, 0)
  ctx.scale(-1, 1)
  ctx.drawImage(video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height)
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  applySoftSkin(canvas, amount)
}
