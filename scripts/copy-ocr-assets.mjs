// Copies the Tesseract worker, WASM core and ben/eng language data into
// client/public/tesseract/ so OCR runs with no CDN calls.
import { mkdirSync, copyFileSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const nm = 'node_modules'
const out = 'client/public/tesseract'
mkdirSync(join(out, 'core'), { recursive: true })
mkdirSync(join(out, 'lang'), { recursive: true })

// Worker. Patch: when languages are passed as {code, data} objects the worker
// joins l.data instead of l.code.
const worker = readFileSync(join(nm, 'tesseract.js/dist/worker.min.js'), 'utf8')
const patched = worker.replace(
  /("string"==typeof (\w)\?\2:\2)\.data(\}\)\)\.join\("\+"\))/,
  '$1.code$3',
)
writeFileSync(join(out, 'worker.min.js'), patched)

// LSTM-only cores (OEM 1)
const coreDir = join(nm, 'tesseract.js-core')
for (const f of readdirSync(coreDir)) {
  if (/lstm\.(wasm\.js|wasm|js)$/.test(f)) copyFileSync(join(coreDir, f), join(out, 'core', f))
}

for (const lang of ['ben', 'eng']) {
  const src = join(nm, `@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`)
  if (!existsSync(src)) throw new Error(`missing ${src}`)
  copyFileSync(src, join(out, 'lang', `${lang}.traineddata.gz`))
}
console.log('OCR assets copied to', out, patched === worker ? '(worker patch not needed)' : '(worker patched)')
