import { PDFName, concatTransformationMatrix, degrees, drawObject, popGraphicsState, pushGraphicsState } from '@cantoo/pdf-lib'
import type { Field, Options, Output, Tool } from '../kit/types'
import { Friendly } from '../kit/types'
import { el, stem } from '../kit/dom'
import { bytes, encode, finish, free, openView, PDFDocument, pick, render } from '../engine/pdf'
import { orientation } from '../engine/exif'

const sharp: Field = { id: 'dpi', label: 'Sharpness', type: 'select', value: '150', choices: [['96', '96 dots per inch, small'], ['150', '150 dots per inch, for screens'], ['300', '300 dots per inch, for print'], ['600', '600 dots per inch, very large']] }
const pages: Field = { id: 'pages', label: 'Pages', type: 'text', value: '', hint: 'Leave empty for all pages, or type 1, 4-6.' }
const each = (type: 'image/jpeg' | 'image/png') => async (files: File[], o: Options, ctx: { progress(n: number, t?: string): void }) => {
  const outs: Output[] = []
  for (const [i, f] of files.entries()) {
    const view = await openView(f), list = [...new Set(pick(String(o.pages), view.numPages))]
    for (const [k, n] of list.entries()) {
      ctx.progress((i + k / list.length) / files.length, `Page ${n}${files.length > 1 ? ` of ${f.name}` : ''}`)
      const c = await render(await view.getPage(n), Number(o.dpi) / 72, !!o.clear)
      outs.push({ name: `${stem(f.name)}${view.numPages > 1 ? `-page-${String(n).padStart(String(view.numPages).length, '0')}` : ''}.${type === 'image/png' ? 'png' : 'jpg'}`, note: `${c.width} × ${c.height}`, blob: await encode(c, type, Number(o.quality ?? 90) / 100) }); free(c)
    }
    view.loadingTask.destroy()
  }
  return outs
}
export const toJpg: Tool = { action: 'Convert to JPG', fields: [sharp, { id: 'quality', label: 'Quality', type: 'range', value: 90, min: 40, max: 100, step: 5, unit: '%' }, pages], run: each('image/jpeg') }
export const toPng: Tool = { action: 'Convert to PNG', fields: [sharp, { id: 'clear', label: 'Clear background', type: 'check', value: false }, pages], run: each('image/png') }

async function redraw(file: Blob) {
  const img = new Image(), url = URL.createObjectURL(file); img.src = url
  try { await img.decode() } catch { throw new Friendly('This picture can’t be opened. If it’s a HEIC photo, convert it with HEIC to JPG in the image tools first.') }
  const svg = file.type.includes('svg'), k = svg ? 2 : 1, c = el<'canvas'>('canvas', { width: (img.naturalWidth || 800) * k, height: (img.naturalHeight || 600) * k }), x = c.getContext('2d')!; x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); return c
}
const PAPER: Record<string, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] }
export const fromImages: Tool = {
  action: 'Make PDF',
  fields: [
    { id: 'paper', label: 'Page size', type: 'select', value: 'same', choices: [['same', 'Same as picture'], ['a4', 'A4'], ['letter', 'US Letter']] },
    { id: 'way', label: 'Direction', type: 'select', value: 'auto', choices: [['auto', 'Fit each picture'], ['tall', 'Portrait'], ['wide', 'Landscape']], when: (o) => o.paper !== 'same' },
    { id: 'margin', label: 'Margin', type: 'number', value: 0, min: 0, max: 50, unit: 'mm' },
  ],
  async run(files, o, ctx) {
    const out = await PDFDocument.create(), m = (Number(o.margin) * 72) / 25.4
    for (const [i, f] of files.entries()) {
      ctx.progress(i / files.length, `Adding ${f.name}`)
      const b = await bytes(f), jpg = b[0] === 0xff && b[1] === 0xd8, png = b[0] === 0x89 && b[1] === 0x50
      let turn = 0, img
      const way = jpg ? orientation(b) : 1
      try { if (jpg && [1, 3, 6, 8].includes(way)) { img = await out.embedJpg(b); turn = { 1: 0, 6: 90, 3: 180, 8: 270 }[way]! } else if (png) img = await out.embedPng(b) } catch { img = undefined }
      if (!img) { turn = 0; try { const c = await redraw(f); img = jpg ? await out.embedJpg(await bytes(await encode(c, 'image/jpeg', 0.95))) : await out.embedPng(await bytes(await encode(c, 'image/png'))); free(c) } catch (e) { throw e instanceof Friendly ? new Friendly(`${f.name}: ${e.message}`) : e } }
      const [iw, ih] = turn % 180 ? [img.height, img.width] : [img.width, img.height], fit = Math.min(1, 14000 / (Math.max(iw, ih) * 0.75))
      let [W, H] = o.paper === 'same' ? [iw * 0.75 * fit + 2 * m, ih * 0.75 * fit + 2 * m] : PAPER[String(o.paper)]
      if (o.paper !== 'same' && (o.way === 'wide' || (o.way === 'auto' && iw > ih))) [W, H] = [H, W]
      const k = Math.min((W - 2 * m) / iw, (H - 2 * m) / ih), w = iw * k, h = ih * k, x = (W - w) / 2, y = (H - h) / 2, p = out.addPage([W, H])
      // turn is clockwise; the picture is drawn from whichever corner ends up bottom left
      const at = { 0: [x, y], 90: [x, y + h], 180: [x + w, y + h], 270: [x + w, y] }[turn]!
      p.drawImage(img, { x: at[0], y: at[1], width: img.width * k, height: img.height * k, rotate: degrees(-turn) })
    }
    return [{ name: files.length === 1 ? `${stem(files[0].name)}.pdf` : 'pictures.pdf', blob: await finish(out), note: `${files.length} page${files.length > 1 ? 's' : ''}` }]
  },
}

export const grey: Tool = {
  action: 'Remove colour',
  fields: [
    { id: 'how', label: 'Turn it into', type: 'select', value: 'grey', choices: [['grey', 'Shades of grey'], ['bw', 'Pure black and white']] },
    { id: 'cut', label: 'Darkness', type: 'range', value: 60, min: 20, max: 90, step: 5, unit: '%', hint: 'Higher turns more of the page black.', when: (o) => o.how === 'bw' },
    { ...sharp, value: '200', choices: [['150', '150 dots per inch'], ['200', '200 dots per inch'], ['300', '300 dots per inch']] },
  ],
  async run(files, o, ctx) {
    const outs = []
    for (const [i, f] of files.entries()) {
      const view = await openView(f), out = await PDFDocument.create()
      for (let n = 1; n <= view.numPages; n++) {
        ctx.progress((i + (n - 1) / view.numPages) / files.length, `Page ${n} of ${view.numPages}`)
        const page = await view.getPage(n), v = page.getViewport({ scale: 1 }), c = await render(page, Number(o.dpi) / 72), x = c.getContext('2d')!, p = out.addPage([v.width, v.height])
        x.setTransform(1, 0, 0, 1, 0, 0); const d = x.getImageData(0, 0, c.width, c.height), px = d.data, grey = (q: number) => px[q] * 0.299 + px[q + 1] * 0.587 + px[q + 2] * 0.114
        if (o.how === 'bw') {
          const row = Math.ceil(c.width / 8), bits = new Uint8Array(row * c.height), cut = (Number(o.cut) / 100) * 255
          for (let y = 0, q = 0; y < c.height; y++) for (let k = 0; k < c.width; k++, q += 4) if (grey(q) >= cut) bits[y * row + (k >> 3)] |= 128 >> (k & 7)
          const ref = out.context.register(out.context.flateStream(bits, { Type: 'XObject', Subtype: 'Image', Width: c.width, Height: c.height, ColorSpace: 'DeviceGray', BitsPerComponent: 1 }))
          p.node.setXObject(PDFName.of('Im0'), ref); p.pushOperators(pushGraphicsState(), concatTransformationMatrix(v.width, 0, 0, v.height, 0, 0), drawObject('Im0'), popGraphicsState())
        } else { for (let q = 0; q < px.length; q += 4) px[q] = px[q + 1] = px[q + 2] = grey(q); x.putImageData(d, 0, 0); p.drawImage(await out.embedJpg(await bytes(await encode(c, 'image/jpeg', 0.82))), { x: 0, y: 0, width: v.width, height: v.height }) }
        free(c)
      }
      view.loadingTask.destroy(); outs.push({ name: `${stem(f.name)}-${o.how === 'bw' ? 'black-and-white' : 'grey'}.pdf`, blob: await finish(out) })
    }
    return outs
  },
}
