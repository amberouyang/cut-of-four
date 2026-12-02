export type FrameId = 'strip' | 'student-id' | 'music' | 'instagram'

export interface FrameTemplate {
  id: FrameId
  name: string
  photoCount: number
}

export const FRAMES: FrameTemplate[] = [
  { id: 'strip', name: 'classic 4 strip', photoCount: 4 },
  { id: 'student-id', name: 'student ID', photoCount: 1 },
  { id: 'music', name: 'music player', photoCount: 1 },
  { id: 'instagram', name: 'instagram post', photoCount: 1 },
]
