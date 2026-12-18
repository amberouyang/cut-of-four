import { FaceLandmarker, FilesetResolver, type NormalizedLandmark } from '@mediapipe/tasks-vision'

type Connection = { start: number; end: number }

// Served from /public so GitHub Pages doesn't depend on Google storage at runtime
const WASM_ROOT = `${import.meta.env.BASE_URL}mediapipe/wasm`
const MODEL = `${import.meta.env.BASE_URL}models/face_landmarker.task`

let landmarker: FaceLandmarker | null = null
let loading: Promise<FaceLandmarker | null> | null = null
let lastError = ''

export function faceLandmarkerError() {
  return lastError
}

/** Start loading the face model (safe to call more than once). */
export function ensureFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (landmarker) return Promise.resolve(landmarker)
  if (loading) return loading
  lastError = ''
  loading = (async () => {
    const create = async (delegate: 'GPU' | 'CPU') => {
      const vision = await FilesetResolver.forVisionTasks(WASM_ROOT)
      return FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'IMAGE',
        numFaces: 1,
        minFaceDetectionConfidence: 0.3,
        minFacePresenceConfidence: 0.3,
        minTrackingConfidence: 0.3,
      })
    }
    try {
      landmarker = await create('GPU')
      return landmarker
    } catch (gpuErr) {
      try {
        landmarker = await create('CPU')
        return landmarker
      } catch (cpuErr) {
        lastError = cpuErr instanceof Error ? cpuErr.message : 'face model failed to load'
        console.warn('[soft skin] face model failed', gpuErr, cpuErr)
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
  let result
  try {
    result = lm.detect(canvas)
  } catch (e) {
    console.warn('[soft skin] detect failed', e)
    return null
  }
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
  // shrink inside the oval so blur stays on skin and doesn't spill past the face edge
  fillRegion(ctx, FaceLandmarker.FACE_LANDMARKS_FACE_OVAL, landmarks, w, h, 0.9)

  // keep eyes, brows, and lips sharp so the face doesn't turn into a flat mask
  ctx.globalCompositeOperation = 'destination-out'
  fillRegion(ctx, FaceLandmarker.FACE_LANDMARKS_LEFT_EYE, landmarks, w, h, 1.4)
  fillRegion(ctx, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE, landmarks, w, h, 1.4)
  fillRegion(ctx, FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW, landmarks, w, h, 1.35)
  fillRegion(ctx, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW, landmarks, w, h, 1.35)
  fillRegion(ctx, FaceLandmarker.FACE_LANDMARKS_LIPS, landmarks, w, h, 1.2)
  ctx.globalCompositeOperation = 'source-over'

  // tiny feather only, so the silhouette stays crisp
  const soft = document.createElement('canvas')
  soft.width = w
  soft.height = h
  const sctx = soft.getContext('2d')!
  const feather = Math.max(1.5, Math.min(w, h) / 120)
  sctx.filter = `blur(${feather.toFixed(1)}px)`
  sctx.drawImage(mask, 0, 0)

  const data = sctx.getImageData(0, 0, w, h).data
  const alpha = new Uint8ClampedArray(w * h)
  for (let i = 0, p = 0; i < data.length; i += 4, p++) alpha[p] = data[i + 3]
  return alpha
}
