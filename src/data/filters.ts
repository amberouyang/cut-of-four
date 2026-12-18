export interface FilterPreset {
  id: string
  name: string
  css: string
}

export const FILTERS: FilterPreset[] = [
  {
    id: 'douyin', name: 'peachy glow',
    css: 'brightness(1.12) contrast(0.95) saturate(1.1) drop-shadow(0 0 8px rgba(255,192,203,0.3))',
  },
  {
    id: 'bw', name: 'old film',
    css: 'grayscale(1) contrast(1.25) brightness(0.95)',
  },
  {
    id: 'disposable', name: 'sunny film',
    css: 'sepia(0.25) saturate(1.2) contrast(1.08) brightness(1.05)',
  },
  {
    id: 'cyber', name: 'night flash',
    css: 'contrast(1.2) brightness(1.1) hue-rotate(190deg) saturate(0.9)',
  },
  {
    id: 'matte', name: 'soft matte',
    css: 'contrast(1.05) saturate(0.85) brightness(1.02)',
  },
  {
    id: 'none', name: 'no filter',
    css: 'none',
  },
]

/** Soft-skin blur amount from a 0–100 slider. Empty string when off. */
export function softSkinCss(amount: number): string {
  if (amount <= 0) return ''
  const t = Math.min(100, amount) / 100
  const blur = (0.2 + t * 1.1).toFixed(2)
  const brightness = (1 + t * 0.08).toFixed(3)
  const contrast = (1 - t * 0.12).toFixed(3)
  const saturate = (1 - t * 0.04).toFixed(3)
  return `blur(${blur}px) brightness(${brightness}) contrast(${contrast}) saturate(${saturate})`
}

/** Stack a color filter with the soft-skin slider. */
export function liveFilterCss(base: string, softSkin: number): string {
  const parts = [base !== 'none' ? base : '', softSkinCss(softSkin)].filter(Boolean)
  return parts.length ? parts.join(' ') : 'none'
}
