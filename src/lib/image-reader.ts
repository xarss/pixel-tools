import { countColors } from "@/lib/palette-utils"

export type ColorMode = "Indexed" | "Truecolor"

export interface ImageFrame {
  pixels: ImageData
  duration: number
}

export interface ImageInfo {
  width: number
  height: number
  mode: ColorMode
  frames: ImageFrame[]
}

const MAX_INDEXED_COLORS = 256

async function readPixels(file: File): Promise<ImageData> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()

    const canvas = document.createElement("canvas")
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!
    ctx.drawImage(image, 0, 0)
    return ctx.getImageData(0, 0, canvas.width, canvas.height)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function readImage(file: File): Promise<ImageInfo> {
  const pixels = await readPixels(file)
  const { width, height, data } = pixels
  const mode =
    countColors(data).length <= MAX_INDEXED_COLORS ? "Indexed" : "Truecolor"
  return { width, height, mode, frames: [{ pixels, duration: 0 }] }
}
