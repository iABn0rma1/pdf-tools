import { createWorker, OEM } from 'tesseract.js'
import { degrees } from '@cantoo/pdf-lib'
import type { Tool } from '../kit/types'
import { Friendly } from '../kit/types'
import { el, stem } from '../kit/dom'
import { bytes, encode, finish, free, openDoc, openView, PDFDocument, point, render, seen } from '../engine/pdf'
import { readLines } from '../engine/words'

const LANGS: [string, string][] = [['eng', 'English'], ['spa', 'Spanish'], ['fra', 'French'], ['deu', 'German'], ['ita', 'Italian'], ['por', 'Portuguese'], ['nld', 'Dutch'], ['rus', 'Russian'], ['hin', 'Hindi'], ['ara', 'Arabic'], ['chi_sim', 'Chinese (Simplified)'], ['jpn', 'Japanese']]
/** A photo as a one-page PDF, turned the right way up */
async function pictured(file: File) {
  const img = new Image(), url = URL.createObjectURL(file); img.src = url
  try { await img.decode() } catch { throw new Friendly('This picture can’t be opened. Try a JPG or PNG.') }
  const k = Math.min(1, 4000 / Math.max(img.naturalWidth, img.naturalHeight)), c = el<'canvas'>('canvas', { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) }), x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url)
  const doc = await PDFDocument.create(), s = 842 / Math.max(c.width, c.height), p = doc.addPage([c.width * s, c.height * s]); p.drawImage(await doc.embedJpg(await bytes(await encode(c, 'image/jpeg', 0.9))), { x: 0, y: 0, width: c.width * s, height: c.height * s }); free(c)
  return new File([await finish(doc)], `${stem(file.name)}.pdf`, { type: 'application/pdf' })
}
export const ocr: Tool = {
  action: 'Read the text',
  fields: [
    { id: 'lang', label: 'Language', type: 'select', value: 'eng', choices: LANGS },
    { id: 'as', label: 'Save as', type: 'select', value: 'pdf', choices: [['pdf', 'Searchable PDF'], ['txt', 'Plain text']] },
    { id: 'skip', label: 'Skip pages that already have text', type: 'check', value: true, when: (o) => o.as === 'pdf' },
  ],
  async run([input], o, ctx) {
    const file = /\.pdf$/i.test(input.name) || input.type === 'application/pdf' ? input : await pictured(input)
    const doc = await openDoc(file), view = await openView(file), base = new URL(`${import.meta.env.BASE_URL}ocr/`, location.href).href
    let page = 1; const count = view.numPages, texts: string[] = []
    ctx.progress(0, 'Fetching the reading model')
    let worker: Awaited<ReturnType<typeof createWorker>>
    try { worker = await createWorker(String(o.lang), OEM.LSTM_ONLY, { workerPath: `${base}worker.min.js`, corePath: base, workerBlobURL: false, errorHandler: () => {}, logger: (m: { status: string; progress: number }) => { if (m.status === 'recognizing text') ctx.progress((page - 1 + m.progress) / count, `Reading page ${page} of ${count}`) } } as any) } catch { throw new Friendly('The reading model couldn’t be fetched. Check your connection and try again.') }
    let read = 0
    try {
      for (; page <= count; page++) {
        const p = await view.getPage(page), old = await readLines(p)
        if (o.as === 'pdf' && o.skip && old.map((l) => l.text).join('').length > 20) continue
        const v = p.getViewport({ scale: 1 }), c = await render(p, Math.min(300 / 72, 3800 / Math.max(v.width, v.height)))
        const { data } = await worker.recognize(await encode(c, 'image/png'), { pdfTextOnly: true } as any, { text: true, pdf: o.as === 'pdf' }); free(c); read++; texts.push(data.text.trim())
        if (o.as === 'pdf' && data.pdf) {
          // The words go on top of the page, see-through, exactly over the ones in the picture
          const [layer] = await doc.embedPdf(new Uint8Array(data.pdf)), q = doc.getPage(page - 1), s = seen(q), [x, y] = point(q, 0, s.h)
          q.drawPage(layer, { x, y, width: s.w, height: s.h, rotate: degrees(s.r) })
        }
      }
    } finally { worker.terminate(); view.loadingTask.destroy() }
    if (o.as === 'txt') { if (!texts.some(Boolean)) throw new Friendly('No words were found. Check that the right language is chosen and the scan is clear.'); return [{ name: `${stem(input.name)}.txt`, blob: new Blob([texts.join('\n\n')], { type: 'text/plain;charset=utf-8' }) }] }
    if (!read) throw new Friendly('Every page already has text you can select. To read them again anyway, turn off “Skip pages that already have text”.')
    return [{ name: `${stem(input.name)}-searchable.pdf`, blob: await finish(doc), note: `${read} page${read > 1 ? 's' : ''} read` }]
  },
}
