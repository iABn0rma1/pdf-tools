import { defineConfig, type Plugin } from 'vite'
import { cpSync, mkdirSync, readdirSync } from 'node:fs'

// pdf.js needs its font and picture decoders next to it, and the text reader (OCR) its own programs. They come from
// this site, never from someone else's.
const extras = (): Plugin => ({
  name: 'extras', apply: 'build',
  closeBundle() {
    if (this.environment.config.build.ssr) return
    for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) cpSync(`node_modules/pdfjs-dist/${d}`, `dist/pdfjs/${d}`, { recursive: true })
    mkdirSync('dist/ocr', { recursive: true })
    cpSync('node_modules/tesseract.js/dist/worker.min.js', 'dist/ocr/worker.min.js')
    for (const f of readdirSync('node_modules/tesseract.js-core')) if (/-lstm\.wasm\.js$/.test(f)) cpSync(`node_modules/tesseract.js-core/${f}`, `dist/ocr/${f}`)
  },
})
export default defineConfig({ base: '/pdf/', plugins: [extras()], build: { target: 'es2022', chunkSizeWarningLimit: 3000 }, worker: { format: 'es' } })
