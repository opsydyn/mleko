import { type Motion, parseMotion, motionKey } from "./motion.ts"
import { type Bank, parseBank, storageKey } from "./patterns.ts"

declare const __WORKER__: string

// Files are local. Neither the score nor recorded movements leave this browser.
export function exportPair(
  module: WebAssembly.Module, take: unknown, accent: boolean, square: boolean, fitted: boolean,
  finish: (message: string) => void, line?: { score: unknown, bank: Bank, motion?: Motion },
) {
  const url = URL.createObjectURL(new Blob([__WORKER__], { type: "text/javascript" }))
  try {
    const worker = new Worker(url)
    worker.onerror = () => { worker.terminate(); finish("Export failed. Check browser worker support.") }
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (data.error) return finish(data.error)
      const anchor = document.createElement("a")
      anchor.download = (line?.motion ? "Pressure-Motion-" : line ? "Pressure-Steps-" : "Pressure-") + (fitted ? "Fit" : accent ? "Accent" : "Filter") + "-" + (square ? "Square" : "Saw") + ".zip"
      anchor.href = URL.createObjectURL(new Blob([data.bytes], {type: "application/zip"}))
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(anchor.href), 60000)
      finish(line?.motion ? "Both WAVs and a replayable motion file are in the ZIP." : line ? "A/B ZIP ready with both WAVs, the score and your bank." :
        "A/B export ready. The ZIP includes the take and both 24-bit WAVs.")
    }
    worker.postMessage({ module, take, accent, square, fitted, line })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function chooseJson(open: (data: unknown) => void, fail: () => void, limit = 4 * 1024 * 1024) {
  const picker = document.createElement("input")
  picker.type = "file"
  picker.accept = ".json,application/json"
  picker.onchange = async () => {
    const file = picker.files?.[0]
    if (!file) return
    if (file.size > limit) return fail()
    try { open(JSON.parse(await file.text())) } catch { fail() }
  }
  picker.click()
}

const slot = "acid-pal.pressure.patch.1"
let memory: readonly number[] | undefined
export function savePatch(values: readonly number[]) {
  memory = values
  try {
    localStorage.setItem(slot, JSON.stringify(values))
    return "Patch saved in this browser."
  } catch { return "Patch saved for this session." }
}

export function readPatch(): readonly number[] | undefined {
  if (memory) return memory
  try {
    const values = JSON.parse(localStorage.getItem(slot) || "null")
    if (Array.isArray(values) && values.length === 5 && values.every(Number.isFinite)) return values
  } catch { /* Local storage can be disabled on file origins. */ }
}

export function readBank(fallback: Bank, bars: number) {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw === null) return { bank: fallback, storage: "local" }
    const bank = raw.length <= 65536 && parseBank(JSON.parse(raw), bars)
    if (bank) return { bank, storage: "local" }
  } catch { /* A file origin or a damaged bank can disable persistence. */ }
  return { bank: fallback, storage: "session" }
}

export function persist(bank: Bank) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(bank))
    return "local"
  } catch { return "session" }
}

export function downloadJson(name: string, data: unknown) {
  const link = document.createElement("a")
  link.download = name
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: "application/json"}))
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

export function lastMotion(score: Parameters<typeof parseMotion>[1]) {
  try {
    const data = localStorage.getItem(motionKey)
    if (data && data.length < 4 * 1024 * 1024) return parseMotion(JSON.parse(data), score)
  } catch { /* A manual export is available without browser storage. */ }
}

export function storeMotion(motion: Motion) {
  try {
    localStorage.setItem(motionKey, JSON.stringify(motion))
    return true
  } catch { return false }
}
