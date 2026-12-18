import { FaceLandmarker, FilesetResolver, type NormalizedLandmark } from '@mediapipe/tasks-vision'

type Connection = { start: number; end: number }

const WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm'
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.tflite'

let landmarker: FaceLandmarker | null = null
let loading: Promise<FaceLandmarker | null> | null = null

/** Start loading the face model (safe to call more than once). */
export function ensureFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (landmarker) return Promise.resolve(landmarker)
  if (loading) return loading
  loading = (async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks(WASM_ROOT)
      landmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
        runningMode: 'IMAGE',
        numFaces: 1,
      })
      return landmarker
    } catch {
      // GPU can fail on some machines; try CPU once
      try {
        const vision = await FilesetResolver.forVisionTasks(WASM_ROOT)
        landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' },
          runningMode: 'IMAGE',
          numFaces: 1,
        })
        return landmarker
      } catch {
        loading = null
        return null
      }
    }
  })()
  return loading
}

export function peekFaceLandmarker(): FaceLandmarker | null {
  return landmarker
}

function regionPoints(connections: Connection[], landmarks: NormalizedLandmark[]) {
  const ids = new Set<number>()
  for (const c of connections) {
    ids.add(c.start)
    ids.add(c.end)
  }
  const pts = [...ids].map((i) => landmarks[i])
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length
  return pts.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx))
}

function fillRegion(
  ctx: CanvasRenderingContext2D,
  connections: Connection[],
  landmarks: NormalizedLandmark[],
  width: number,
  height: number,
  scale = 1,
) {
  const pts = regionPoints(connections, landmarks)
  if (pts.length < 3) return
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length
  ctx.beginPath()
  pts.forEach((p, i) => {
    const x = (cx + (p.x - cx) * scale) * width
    const y = (cy + (p.y - cy) * scale) * height
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.closePath()
  ctx.fill()
}

/**
 * Build a soft face mask (0–255 per pixel) for the mirrored canvas image.
 * Returns null when no face is found so soft skin won't touch the background.
 */
export function buildFaceMask(canvas: HTMLCanvasElement, lm: FaceLandmarker): Uint8ClampedArray | null {
  const result = lm.detect(canvas)
  const landmarks = result.faceLandmarks[0]
  if (!landmarks?.length) return null

  const w = canvas.width
  const h = canvas.height
  const mask = document.createElement('canvas')
  mask.width = w
  mask.height = h
  const ctx = mask.getContext('2d')!
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = '#fff'
  // slightly inflate the oval so cheeks near the edge still soften
  fillRegion(ctx, FaceLandmarker.FACE_LANDMARKS_FACE_OVAL, landmarks, w, h, 1.04)

  // keep eyes and lips sharp
  ctx.globalCompositeOperation = 'destination-out'
  fillRegion(ctx, FaceLandmarker.FACE_LANDMARKS_LEFT_EYE, landmarks, w, h, 1.35)
  fillRegion(ctx, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE, landmarks, w, h, 1.35)
  fillRegion(ctx, FaceLandmarker.FACE_LANDMARKS_LIPS, landmarks, w, h, 1.15)
  ctx.globalCompositeOperation = 'source-over'

  // feather the edge so it doesn't look cut out
  const soft = document.createElement('canvas')
  soft.width = w
  soft.height = h
  const sctx = soft.getContext('2d')!
  const feather = Math.max(4, Math.min(w, h) / 50)
  sctx.filter = `blur(${feather.toFixed(1)}px)`
  sctx.drawImage(mask, 0, 0)

  const data = sctx.getImageData(0, 0, w, h).data
  const alpha = new Uint8ClampedArray(w * h)
  for (let i = 0, p = 0; i < data.length; i += 4, p++) alpha[p] = data[i + 3]
  return alpha
}
