import { useEffect, useMemo, useRef, useState } from "react"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  ImageIcon,
  MinusIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  SearchIcon,
  UploadIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { readImage, type ImageInfo } from "@/lib/image-reader"
import {
  colorKey,
  countColors,
  rgbToHex,
  toGimpPalette,
  toHexList,
  toJascPalette,
  type ColorEntry,
} from "@/lib/palette-utils"
import { cn } from "@/lib/utils"

const ZOOM_LEVELS = [0.25, 0.5, 1, 2, 4, 8, 16, 32]
const PREVIEW_TARGET = 384
const MAX_ROWS = 512

const CHECKERBOARD =
  "repeating-conic-gradient(rgb(128 128 128 / 0.25) 0% 25%, transparent 0% 50%) 0 0 / 16px 16px"

interface Inspection {
  file: File
  info: ImageInfo
}

interface PickedColor {
  key: number
  hex: string
  alpha: number
}

function initialZoom(width: number, height: number): number {
  const size = Math.max(width, height)
  const fitting = ZOOM_LEVELS.filter((level) => size * level <= PREVIEW_TARGET)
  return fitting.at(-1) ?? ZOOM_LEVELS[0]
}

function downloadText(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }))
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
      {children}
    </p>
  )
}

function Detail({
  label,
  value,
  testId,
}: {
  label: string
  value: string | number
  testId: string
}) {
  return (
    <div className="rounded border border-border px-2 py-1.5">
      <dt className="text-[10px] tracking-wider text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="text-xs" data-testid={testId}>
        {value}
      </dd>
    </div>
  )
}

export default function ImageInspector() {
  const [file, setFile] = useState<File | null>(null)
  const [inspection, setInspection] = useState<Inspection | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [frameIndex, setFrameIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [picked, setPicked] = useState<PickedColor | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const selectedRowRef = useRef<HTMLTableRowElement>(null)
  const requestRef = useRef(0)

  const info = inspection?.info
  const frame = info?.frames[frameIndex]
  const frameCount = info?.frames.length ?? 0

  const colors = useMemo(
    () => (frame ? countColors(frame.pixels.data) : []),
    [frame]
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !frame) return
    canvas.width = frame.pixels.width
    canvas.height = frame.pixels.height
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!
    ctx.putImageData(frame.pixels, 0, 0)
  }, [frame])

  useEffect(() => {
    if (!playing || !frame || frameCount < 2) return
    const timer = window.setTimeout(() => {
      setFrameIndex((index) => (index + 1) % frameCount)
    }, frame.duration)
    return () => window.clearTimeout(timer)
  }, [playing, frame, frameCount])

  useEffect(() => {
    selectedRowRef.current?.scrollIntoView({ block: "nearest" })
  }, [picked])

  function selectFile(next: File | undefined) {
    if (!next) return
    if (!next.type.startsWith("image/")) {
      setError("Unsupported file type. Please choose an image file.")
      return
    }
    requestRef.current += 1
    setFile(next)
    setInspection(null)
    setError(null)
    setLoading(false)
    setPlaying(false)
  }

  async function handleInspect() {
    if (!file) return
    const request = ++requestRef.current
    setLoading(true)
    setError(null)
    try {
      const result = await readImage(file)
      if (request !== requestRef.current) return
      setInspection({ file, info: result })
      setFrameIndex(0)
      setPlaying(false)
      setPicked(null)
      setZoom(initialZoom(result.width, result.height))
    } catch {
      if (request === requestRef.current) setError("Could not read this image.")
    } finally {
      if (request === requestRef.current) setLoading(false)
    }
  }

  function stepFrame(offset: number) {
    setPlaying(false)
    setFrameIndex((index) => (index + offset + frameCount) % frameCount)
  }

  function stepZoom(offset: number) {
    const next = ZOOM_LEVELS[ZOOM_LEVELS.indexOf(zoom) + offset]
    if (next) setZoom(next)
  }

  function handlePick(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = e.currentTarget
    const rect = canvas.getBoundingClientRect()
    const toPixel = (position: number, length: number, size: number) =>
      Math.min(size - 1, Math.max(0, Math.floor((position / length) * size)))
    const x = toPixel(e.clientX - rect.left, rect.width, canvas.width)
    const y = toPixel(e.clientY - rect.top, rect.height, canvas.height)
    const [r, g, b, alpha] = canvas
      .getContext("2d")!
      .getImageData(x, y, 1, 1).data
    setPicked({
      key: colorKey(r, g, b, alpha),
      hex: rgbToHex(r, g, b),
      alpha,
    })
  }

  function handleExport(
    extension: string,
    format: (entries: ColorEntry[], name: string) => string
  ) {
    if (!inspection) return
    const name = inspection.file.name.replace(/\.[^.]+$/, "")
    downloadText(`${name}.${extension}`, format(colors, name))
  }

  const totalPixels = info ? info.width * info.height : 0
  const rows = colors.slice(0, MAX_ROWS)
  const hiddenPick = colors.slice(MAX_ROWS).find((c) => c.key === picked?.key)
  if (hiddenPick) rows.push(hiddenPick)

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="w-full space-y-6 px-6 py-6">
        <h1 className="text-sm font-medium">Image Inspector</h1>

        <div className="space-y-2">
          <div
            data-testid="dropzone"
            className={cn(
              "grid grid-cols-2 gap-2 rounded border border-dashed p-2 transition-colors",
              dragOver ? "border-primary bg-primary/5" : "border-border"
            )}
            onDragOver={(e) => {
              e.preventDefault()
              if (e.dataTransfer.types.includes("Files")) setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragOver(false)
              selectFile(e.dataTransfer.files[0])
            }}
          >
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadIcon className="size-3.5" />
              Choose image
            </Button>
            <Button
              size="sm"
              className="w-full"
              onClick={() => void handleInspect()}
              disabled={!file || loading}
            >
              <SearchIcon className="size-3.5" />
              {loading ? "Reading…" : "Inspect"}
            </Button>
          </div>
          <input
            ref={fileInputRef}
            data-testid="file-input"
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              selectFile(e.target.files?.[0])
              e.target.value = ""
            }}
          />
          {file && (
            <p
              className="text-[11px] text-muted-foreground"
              data-testid="file-name"
            >
              {file.name}
            </p>
          )}
          {error && (
            <p
              className="text-[11px] text-destructive"
              data-testid="error-message"
            >
              {error}
            </p>
          )}
        </div>

        {!inspection || !info ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center">
            <ImageIcon className="size-8 text-muted-foreground/30" />
            <p className="text-sm text-muted-foreground">
              Drop or choose an image, then click Inspect
            </p>
          </div>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <Detail
                label="Dimensions"
                value={`${info.width} × ${info.height}`}
                testId="dimensions"
              />
              <Detail
                label="File type"
                value={inspection.file.type}
                testId="file-type"
              />
              <Detail
                label="File size"
                value={`${(inspection.file.size / 1024).toFixed(2)} KB`}
                testId="file-size"
              />
              <Detail
                label="Color mode"
                value={info.mode}
                testId="color-mode"
              />
              <Detail
                label="Colors"
                value={colors.length}
                testId="color-count"
              />
              <Detail label="Frames" value={frameCount} testId="frame-count" />
            </dl>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="min-w-0 space-y-2">
                <SectionTitle>Preview</SectionTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="icon-sm"
                    variant="outline"
                    aria-label="Zoom out"
                    onClick={() => stepZoom(-1)}
                    disabled={zoom === ZOOM_LEVELS[0]}
                  >
                    <MinusIcon className="size-3.5" />
                  </Button>
                  <span
                    className="w-12 text-center text-xs"
                    data-testid="zoom-level"
                  >
                    {zoom}×
                  </span>
                  <Button
                    size="icon-sm"
                    variant="outline"
                    aria-label="Zoom in"
                    onClick={() => stepZoom(1)}
                    disabled={zoom === ZOOM_LEVELS.at(-1)}
                  >
                    <PlusIcon className="size-3.5" />
                  </Button>
                  {frameCount > 1 && (
                    <div className="ml-auto flex items-center gap-2">
                      <Button
                        size="icon-sm"
                        variant="outline"
                        aria-label="Previous frame"
                        onClick={() => stepFrame(-1)}
                      >
                        <ChevronLeftIcon className="size-3.5" />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="outline"
                        aria-label={playing ? "Pause" : "Play"}
                        onClick={() => setPlaying((value) => !value)}
                      >
                        {playing ? (
                          <PauseIcon className="size-3.5" />
                        ) : (
                          <PlayIcon className="size-3.5" />
                        )}
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="outline"
                        aria-label="Next frame"
                        onClick={() => stepFrame(1)}
                      >
                        <ChevronRightIcon className="size-3.5" />
                      </Button>
                      <span className="text-xs">
                        Frame{" "}
                        <span data-testid="frame-current">
                          {frameIndex + 1}
                        </span>{" "}
                        / {frameCount}
                      </span>
                    </div>
                  )}
                </div>
                <div className="max-h-[28rem] overflow-auto rounded border border-border p-2">
                  <canvas
                    ref={canvasRef}
                    data-testid="preview"
                    onClick={handlePick}
                    className="mx-auto cursor-crosshair"
                    style={{
                      width: info.width * zoom,
                      height: info.height * zoom,
                      imageRendering: "pixelated",
                      background: CHECKERBOARD,
                    }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {picked ? (
                    <>
                      Picked{" "}
                      <span
                        className="text-foreground"
                        data-testid="picked-hex"
                      >
                        {picked.hex}
                      </span>{" "}
                      · alpha{" "}
                      <span
                        className="text-foreground"
                        data-testid="picked-alpha"
                      >
                        {picked.alpha}
                      </span>
                    </>
                  ) : (
                    "Click the preview to pick a color"
                  )}
                </p>
              </section>

              <section className="min-w-0 space-y-2">
                <SectionTitle>Colors</SectionTitle>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleExport("gpl", toGimpPalette)}
                  >
                    <DownloadIcon className="size-3.5" />
                    GIMP .gpl
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleExport("pal", toJascPalette)}
                  >
                    <DownloadIcon className="size-3.5" />
                    JASC .pal
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleExport("hex", toHexList)}
                  >
                    <DownloadIcon className="size-3.5" />
                    HEX list
                  </Button>
                </div>
                <div className="max-h-[28rem] overflow-auto rounded border border-border">
                  <table className="w-full text-xs" data-testid="color-table">
                    <thead className="sticky top-0 bg-background">
                      <tr className="text-[10px] tracking-wider text-muted-foreground uppercase">
                        <th className="px-2 py-1 text-left">Hex</th>
                        <th className="px-2 py-1 text-right">Pixels</th>
                        <th className="px-2 py-1 text-right">%</th>
                        <th className="px-2 py-1 text-right">Alpha</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((color) => {
                        const selected = color.key === picked?.key
                        return (
                          <tr
                            key={color.key}
                            ref={selected ? selectedRowRef : undefined}
                            data-testid="color-row"
                            data-selected={selected}
                            className={cn(
                              "border-t border-border",
                              selected && "bg-primary text-primary-foreground"
                            )}
                          >
                            <td className="px-2 py-1">
                              <span className="flex items-center gap-2">
                                <span
                                  className="inline-block size-3 shrink-0 rounded-sm border border-border"
                                  style={{
                                    backgroundColor: color.hex,
                                    opacity: color.alpha / 255,
                                  }}
                                />
                                <span data-testid="color-hex">{color.hex}</span>
                              </span>
                            </td>
                            <td
                              className="px-2 py-1 text-right"
                              data-testid="color-pixels"
                            >
                              {color.count}
                            </td>
                            <td
                              className="px-2 py-1 text-right"
                              data-testid="color-percent"
                            >
                              {((color.count / totalPixels) * 100).toFixed(2)}%
                            </td>
                            <td
                              className="px-2 py-1 text-right"
                              data-testid="color-alpha"
                            >
                              {color.alpha}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                {colors.length > MAX_ROWS && (
                  <p
                    className="text-[11px] text-muted-foreground"
                    data-testid="table-note"
                  >
                    Showing {rows.length} of {colors.length} colors
                  </p>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
