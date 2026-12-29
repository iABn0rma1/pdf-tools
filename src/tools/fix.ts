import type { Tool } from '../kit/types'
import { Friendly } from '../kit/types'
import { stem } from '../kit/dom'
import { bytes, encode, finish, free, openDoc, openView, PDFDocument, pdfBlob, render } from '../engine/pdf'
import { squeeze } from '../engine/squeeze'

const LEVEL: Record<string, [quality: number, most: number]> = { light: [0.82, 2400], balanced: [0.68, 1600], smallest: [0.45, 1000] }
export const compress: Tool = {
  action: 'Compress PDF',
  fields: [{ id: 'level', label: 'Strength', type: 'select', value: 'balanced', choices: [['light', 'Light, best pictures'], ['balanced', 'Balanced'], ['smallest', 'Smallest file']] }],
  async run(files, o, ctx) {
    const outs = []
    for (const [i, f] of files.entries()) {
      ctx.progress(i / files.length, `Squeezing ${f.name}`)
      const doc = await openDoc(f); await squeeze(doc, ...LEVEL[String(o.level)], (n) => ctx.progress((i + n) / files.length))
      const blob = pdfBlob(await doc.save({ useObjectStreams: true, updateFieldAppearances: false })), better = blob.size < f.size * 0.99
      outs.push(better ? { name: `${stem(f.name)}-compressed.pdf`, blob, note: `${Math.round((1 - blob.size / f.size) * 100)}% smaller` } : { name: f.name, blob: pdfBlob(await bytes(f)), note: 'It was already small, so this is your original' })
    }
    return outs
  },
}
export const protect: Tool = {
  action: 'Protect PDF',
  fields: [
    { id: 'a', label: 'Password', type: 'password', value: '' }, { id: 'b', label: 'Password again', type: 'password', value: '' },
  ],
  async run(files, o) {
    if (!o.a) throw new Friendly('Type a password first.')
    if (o.a !== o.b) throw new Friendly('The two passwords are different. Type them again.')
    return Promise.all(files.map(async (f) => {
      const doc = await openDoc(f); doc.encrypt({ userPassword: String(o.a), ownerPassword: String(o.a), algorithm: 'AES-256', permissions: { printing: 'highResolution', modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true } })
      return { name: `${stem(f.name)}-protected.pdf`, blob: pdfBlob(await doc.save({ useObjectStreams: true, updateFieldAppearances: false })) }
    }))
  },
}
export const unlock: Tool = {
  action: 'Unlock PDF',
  fields: [{ id: 'password', label: 'Password', type: 'password', value: '', hint: 'Leave it empty if the file opens without one but blocks copying or printing.' }],
  async run(files, o) {
    return Promise.all(files.map(async (f) => {
      const doc = await openDoc(f, String(o.password)).catch((e) => { throw e instanceof Friendly && !o.password ? new Friendly('This file needs its password. Type it in the box.') : e })
      return { name: `${stem(f.name)}-unlocked.pdf`, blob: pdfBlob(await doc.save({ useObjectStreams: true, updateFieldAppearances: false })), note: new TextDecoder('latin1').decode(await bytes(f)).includes('/Encrypt') ? undefined : 'It wasn’t locked' }
    }))
  },
}
export const repair: Tool = {
  action: 'Repair PDF',
  async run([file], _, ctx) {
    const view = await openView(file).catch((e) => { if (e instanceof Friendly && /locked/.test(e.message)) throw e; return null }), pages = view?.numPages ?? 0
    try { // first try: rebuild the structure, keep everything
      const doc = await PDFDocument.load(await bytes(file), { updateMetadata: false, throwOnInvalidObject: false }), n = doc.getPageCount()
      if (n && n >= pages) {
        const blob = pdfBlob(await doc.save({ useObjectStreams: false, updateFieldAppearances: false })), check = await openView(blob)
        let good = check.numPages === n; for (let i = 1; good && i <= n; i++) { const ops = await (await check.getPage(i)).getOperatorList(); if (!ops.fnArray.length && view) good = !(await (await view.getPage(i)).getOperatorList()).fnArray.length }
        check.loadingTask.destroy(); if (good) return [{ name: `${stem(file.name)}-repaired.pdf`, blob, note: `${n} page${n > 1 ? 's' : ''}, text kept` }]
      }
    } catch { /* on to the second try */ }
    if (!view || !pages) throw new Friendly('No readable pages were found in this file. If you can, get a fresh copy of it.')
    const out = await PDFDocument.create(); let lost = 0
    for (let i = 1; i <= pages; i++) {
      ctx.progress((i - 1) / pages, `Saving page ${i} of ${pages}`)
      try { const p = await view.getPage(i), v = p.getViewport({ scale: 1 }), c = await render(p, 200 / 72); out.addPage([v.width, v.height]).drawImage(await out.embedJpg(await bytes(await encode(c, 'image/jpeg', 0.9))), { x: 0, y: 0, width: v.width, height: v.height }); free(c) } catch { lost++ }
    }
    view.loadingTask.destroy(); if (!out.getPageCount()) throw new Friendly('No readable pages were found in this file.')
    return [{ name: `${stem(file.name)}-repaired.pdf`, blob: await finish(out), note: `${pages - lost} of ${pages} pages saved as pictures` }]
  },
}
