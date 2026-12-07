import { fileURLToPath } from "node:url"
import { chromium, expect, firefox, test, type Page } from "@playwright/test"

const FIXTURE_01 = "01-indexed-8colors.png"
const FIXTURE_02 = "02-gamma-4colors.png"
const FIXTURE_03 = "03-alpha-same-rgb.png"
const FIXTURE_04 = "04-gif-3frames.gif"

async function inspect(page: Page, name: string) {
  const path = fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url))
  await page.goto("image-inspector")
  await page.getByTestId("file-input").setInputFiles(path)
  await page.getByRole("button", { name: "Inspect" }).click()
  await expect(page.getByTestId("dimensions")).toBeVisible()
}

async function readRows(page: Page) {
  return page.getByTestId("color-row").evaluateAll((rows) =>
    rows.map((row) => {
      const read = (id: string) =>
        row.querySelector(`[data-testid="${id}"]`)!.textContent!
      return {
        hex: read("color-hex"),
        pixels: Number(read("color-pixels")),
        alpha: Number(read("color-alpha")),
      }
    })
  )
}

async function showFrame(page: Page, number: number) {
  const next = page.getByRole("button", { name: "Next frame" })
  await expect(next).toBeVisible()
  await next.click()
  await expect(page.getByTestId("frame-current")).toHaveText(String(number))
}

async function readReport(page: Page) {
  const frameCount = Number(await page.getByTestId("frame-count").innerText())
  const frames = []
  for (let number = 1; number <= frameCount; number++) {
    if (number > 1) await showFrame(page, number)
    frames.push({
      colorCount: await page.getByTestId("color-count").innerText(),
      colors: await readRows(page),
    })
  }
  return {
    dimensions: await page.getByTestId("dimensions").innerText(),
    mode: await page.getByTestId("color-mode").innerText(),
    frames,
  }
}

const dimensions = [
  [FIXTURE_01, "16 × 16"],
  [FIXTURE_02, "8 × 16"],
  [FIXTURE_03, "20 × 4"],
  [FIXTURE_04, "12 × 12"],
]

for (const [name, size] of dimensions) {
  test(`${name.slice(0, 2)} dimensions`, async ({ page }) => {
    await inspect(page, name)
    await expect(page.getByTestId("dimensions")).toHaveText(size)
  })
}

test("01 is indexed with exactly its 8 palette colors", async ({ page }) => {
  await inspect(page, FIXTURE_01)
  await expect(page.getByTestId("color-mode")).toHaveText("Indexed")
  await expect(page.getByTestId("color-count")).toHaveText("8")
  const rows = await readRows(page)
  expect(rows.map(({ hex }) => hex).sort()).toEqual(
    [
      "#000000",
      "#ffffff",
      "#be2633",
      "#e06f8b",
      "#493c2b",
      "#a46422",
      "#eb8931",
      "#f7e26b",
    ].sort()
  )
})

for (const name of [FIXTURE_02, FIXTURE_03]) {
  test(`${name.slice(0, 2)} is truecolor`, async ({ page }) => {
    await inspect(page, name)
    await expect(page.getByTestId("color-mode")).toHaveText("Truecolor")
  })
}

test("03 pixels with alpha 128, 64 and 3 report C85028", async ({ page }) => {
  await inspect(page, FIXTURE_03)
  const preview = page.getByTestId("preview")
  const box = (await preview.boundingBox())!
  const samples = [
    { x: 5, alpha: "128" },
    { x: 9, alpha: "64" },
    { x: 13, alpha: "3" },
  ]
  for (const { x, alpha } of samples) {
    await preview.click({
      position: {
        x: ((x + 0.5) * box.width) / 20,
        y: (1.5 * box.height) / 4,
      },
    })
    await expect(page.getByTestId("picked-alpha")).toHaveText(alpha)
    await expect(page.getByTestId("picked-hex")).toHaveText("#c85028")
  }
})

test("04 has 3 frames", async ({ page }) => {
  await inspect(page, FIXTURE_04)
  await expect(page.getByTestId("frame-count")).toHaveText("3")
})

const frames: Record<string, number>[] = [
  { "#141414": 128, "#ff0000": 16 },
  { "#141414": 112, "#ff0000": 16, "#00ff00": 16 },
  { "#141414": 80, "#ff0000": 12, "#0000ff": 16 },
]

for (const [index, colors] of frames.entries()) {
  test(`04 frame ${index + 1} composited colors`, async ({ page }) => {
    await inspect(page, FIXTURE_04)
    for (let number = 2; number <= index + 1; number++) {
      await showFrame(page, number)
    }
    const rows = await readRows(page)
    const visible = rows.filter(({ alpha }) => alpha > 0)
    expect(
      Object.fromEntries(visible.map(({ hex, pixels }) => [hex, pixels]))
    ).toEqual(colors)
  })
}

for (const name of [FIXTURE_01, FIXTURE_02, FIXTURE_03, FIXTURE_04]) {
  test(`${name.slice(0, 2)} reports the same in chromium and firefox`, async ({
    page,
    browserName,
    baseURL,
  }) => {
    test.slow()
    const engine = browserName === "chromium" ? firefox : chromium
    const other = await engine.launch()
    try {
      const otherPage = await other.newPage({ baseURL })
      await inspect(page, name)
      await inspect(otherPage, name)
      expect(await readReport(otherPage)).toEqual(await readReport(page))
    } finally {
      await other.close()
    }
  })
}

test.fixme("02 reported hex values", async () => {})

test.fixme("03 color count and alpha handling", async () => {})

test.fixme("preview color picking matches the table", async () => {})
