export interface ColorEntry {
  key: number
  hex: string
  r: number
  g: number
  b: number
  alpha: number
  count: number
}

export function colorKey(r: number, g: number, b: number, a: number): number {
  return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0
}

export function rgbToHex(r: number, g: number, b: number): string {
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")
}

export function countColors(data: Uint8ClampedArray): ColorEntry[] {
  const counts = new Map<number, number>()
  for (let i = 0; i < data.length; i += 4) {
    const key = colorKey(data[i], data[i + 1], data[i + 2], data[i + 3])
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return Array.from(counts, ([key, count]) => {
    const r = key >>> 24
    const g = (key >>> 16) & 255
    const b = (key >>> 8) & 255
    const alpha = key & 255
    return { key, hex: rgbToHex(r, g, b), r, g, b, alpha, count }
  }).sort((a, b) => b.count - a.count || a.key - b.key)
}

export function toGimpPalette(colors: ColorEntry[], name: string): string {
  const rows = colors.map(({ r, g, b, hex }) => {
    const channels = [r, g, b].map((v) => String(v).padStart(3)).join(" ")
    return `${channels}\t${hex}`
  })
  return ["GIMP Palette", `Name: ${name}`, "Columns: 0", ...rows, ""].join("\n")
}

export function toJascPalette(colors: ColorEntry[]): string {
  const rows = colors.map(({ r, g, b }) => `${r} ${g} ${b}`)
  return ["JASC-PAL", "0100", String(colors.length), ...rows, ""].join("\r\n")
}

export function toHexList(colors: ColorEntry[]): string {
  return colors.map(({ hex }) => hex.slice(1)).join("\n") + "\n"
}
