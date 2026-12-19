// Offline OCR with Tesseract.js. All assets come from /tesseract/ (copied at build time).
import type { Worker } from 'tesseract.js'

let worker: Worker | null = null
let workerLang = ''
let progressCb: ((p: number) => void) | null = null

const base = () => new URL('./tesseract/', location.href).href

async function getWorker(lang: string): Promise<Worker> {
  if (worker && workerLang === lang) return worker
  if (worker) { await worker.terminate(); worker = null }
  const { createWorker } = await import('tesseract.js')
  worker = await createWorker(lang, 1 /* OEM LSTM */, {
    workerPath: base() + 'worker.min.js',
    corePath: base() + 'core',
    langPath: base() + 'lang',
    gzip: true,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => { if (m.status === 'recognizing text') progressCb?.(m.progress) },
  })
  workerLang = lang
  return worker
}

export async function recognize(image: HTMLCanvasElement, lang: string, onProgress: (p: number) => void): Promise<{ text: string; confidence: number }> {
  const w = await getWorker(lang)
  progressCb = onProgress
  try {
    const { data } = await w.recognize(image)
    return { text: data.text, confidence: data.confidence }
  } finally { progressCb = null }
}

export async function stopOcr() {
  if (worker) { await worker.terminate(); worker = null; workerLang = '' }
}
