export const PALETTE = {
  ink: '#141414',
  cream: '#FFF6E5',
  orange: '#F05A28',
  pink: '#F7A8D8',
  hotpink: '#FF5DB1',
  green: '#22B35E',
  mint: '#5CC489',
  lime: '#C6F432',
  yellow: '#FFD93B',
  blue: '#3D7BFF',
  sky: '#8EC9FF',
  lilac: '#C9B6FF',
  purple: '#6B4EFF',
  coral: '#FF8A73',
}

/** calm, illustration-friendly tones for generated covers & collections */
export const BLOCK_COLORS = ['#F2895B', '#6FB08F', '#6F8FE8', '#9C86D9', '#F0BC5E', '#E98FA7', '#F4A08A', '#5FAFB0', '#8DB8E8']

export function colorFromString(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return BLOCK_COLORS[h % BLOCK_COLORS.length]
}

function rgbToHsl(r: number, g: number, b: number) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  let h = 0
  let s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h /= 6
  }
  return [h * 360, s, l]
}

export function hslToHex(h: number, s: number, l: number) {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(255 * c)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

/** Pick a vivid, poster-like color from a cover image */
export async function colorFromCover(blob: Blob): Promise<string> {
  const bmp = await createImageBitmap(blob)
  const c = document.createElement('canvas')
  c.width = 32
  c.height = 32
  const ctx = c.getContext('2d')!
  ctx.drawImage(bmp, 0, 0, 32, 32)
  bmp.close?.()
  const d = ctx.getImageData(0, 0, 32, 32).data
  // bucket hues, weight each pixel by its saturation
  const buckets = new Map<number, { weight: number; hue: number; count: number }>()
  for (let i = 0; i < d.length; i += 4) {
    const [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2])
    if (s < 0.25 || l < 0.15 || l > 0.9) continue
    const key = Math.floor(h / 20)
    const b = buckets.get(key) || { weight: 0, hue: 0, count: 0 }
    b.weight += s
    b.hue += h
    b.count++
    buckets.set(key, b)
  }
  let best: { weight: number; hue: number; count: number } | undefined
  for (const b of buckets.values()) if (!best || b.weight > best.weight) best = b
  if (!best || best.count < 8) throw new Error('grey cover')
  return hslToHex(best.hue / best.count, 0.72, 0.58)
}

/** Is a hex color light (so text on it should be dark)? */
export function isLight(hex: string) {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.replace(/./g, (c) => c + c)
  const n = parseInt(h.slice(0, 6), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return (r * 299 + g * 587 + b * 114) / 1000 > 150
}

export function shade(hex: string, amt: number) {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.replace(/./g, (c) => c + c)
  const n = parseInt(h.slice(0, 6), 16)
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + 255 * amt)))
  const r = f((n >> 16) & 255)
  const g = f((n >> 8) & 255)
  const b = f(n & 255)
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}
