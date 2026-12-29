import { PDFButton, PDFCheckBox, PDFDropdown, PDFName, PDFOptionList, PDFRadioGroup, PDFSignature, PDFString, PDFHexString, PDFTextField, PDFBool, clip, endPath, popGraphicsState, pushGraphicsState, scale, rectangle, type PDFDocument, type PDFField } from '@cantoo/pdf-lib'
import type { Tool } from '../kit/types'
import { Friendly } from '../kit/types'
import { el, stem } from '../kit/dom'
import { finish, latin, openDoc, pdfBlob, pick, seen, Writer } from '../engine/pdf'

const N = PDFName.of
export const watermark: Tool = {
  action: 'Add watermark',
  fields: [
    { id: 'text', label: 'Text', type: 'text', value: 'CONFIDENTIAL' },
    { id: 'how', label: 'Place it', type: 'select', value: 'once', choices: [['once', 'Once, in the middle'], ['tile', 'Repeated over the page']] },
    { id: 'turn', label: 'Angle', type: 'range', value: 45, min: -90, max: 90, step: 5, unit: '°' },
    { id: 'size', label: 'Size', type: 'range', value: 60, min: 10, max: 100, step: 5, unit: '% of the page' },
    { id: 'opacity', label: 'Strength', type: 'range', value: 20, min: 5, max: 100, step: 5, unit: '%' },
    { id: 'color', label: 'Colour', type: 'color', value: '#c0142b' },
    { id: 'pages', label: 'Pages', type: 'text', value: '', hint: 'Leave empty for all pages.' },
  ],
  async run(files, o, ctx) {
    const text = String(o.text).trim(); if (!text) throw new Friendly('Type the watermark text first.')
    const outs = []
    for (const [fi, f] of files.entries()) {
      const doc = await openDoc(f), pen = new Writer(doc), pages = pick(String(o.pages), doc.getPageCount()), unit = await pen.measure(text, 100), a = (Number(o.turn) * Math.PI) / 180
      for (const [i, n] of pages.entries()) {
        ctx.progress((fi + i / pages.length) / files.length)
        const p = doc.getPage(n - 1), { w, h } = seen(p), room = Math.min(w / Math.max(0.05, Math.abs(Math.cos(a))), h / Math.max(0.05, Math.abs(Math.sin(a)))), tile = o.how === 'tile'
        const size = Math.min((100 * room * (Number(o.size) / 100) * (tile ? 0.4 : 1)) / unit.w, h * 0.5), tw = (unit.w * size) / 100, th = size * 1.2
        const at = (cx: number, cy: number) => pen.write(p, text, cx - (tw / 2) * Math.cos(a) - (th / 2) * Math.sin(a), cy + (tw / 2) * Math.sin(a) - (th / 2) * Math.cos(a), size, String(o.color), Number(o.opacity) / 100, Number(o.turn))
        if (!tile) await at(w / 2, h / 2)
        else { const gx = tw * Math.abs(Math.cos(a)) + th * Math.abs(Math.sin(a)) + size, gy = tw * Math.abs(Math.sin(a)) + th * Math.abs(Math.cos(a)) + size; for (let r = 0, y = gy / 2; y < h + gy / 2; y += gy, r++) for (let x = r % 2 ? 0 : gx / 2; x < w + gx / 2; x += gx) await at(x, y) }
      }
      outs.push({ name: `${stem(f.name)}-watermarked.pdf`, blob: await finish(doc) })
    }
    return outs
  },
}

export const numbers: Tool = {
  action: 'Add page numbers',
  fields: [
    { id: 'at', label: 'Position', type: 'select', value: 'bc', choices: [['bl', 'Bottom left'], ['bc', 'Bottom middle'], ['br', 'Bottom right'], ['tl', 'Top left'], ['tc', 'Top middle'], ['tr', 'Top right']] },
    { id: 'style', label: 'Style', type: 'select', value: 'n', choices: [['n', '1'], ['page', 'Page 1'], ['of', '1 / 12'], ['pageof', 'Page 1 of 12'], ['dash', '– 1 –']] },
    { id: 'first', label: 'First page to number', type: 'number', value: 1, min: 1 },
    { id: 'start', label: 'Start counting at', type: 'number', value: 1 },
    { id: 'size', label: 'Text size', type: 'number', value: 11, min: 5, max: 60, unit: 'pt' },
    { id: 'margin', label: 'Distance from the edge', type: 'number', value: 28, min: 0, max: 200, unit: 'pt' },
    { id: 'color', label: 'Colour', type: 'color', value: '#222222' },
  ],
  async run([file], o) {
    const doc = await openDoc(file), pen = new Writer(doc), count = doc.getPageCount(), first = Math.max(1, Math.floor(Number(o.first)) || 1), start = Math.floor(Number(o.start)), last = start + count - first, size = Number(o.size) || 11, m = Number(o.margin)
    if (first > count) throw new Friendly(`This PDF has only ${count} page${count === 1 ? '' : 's'}.`)
    for (let i = first - 1; i < count; i++) {
      const n = start + i - first + 1, t = ({ n: `${n}`, page: `Page ${n}`, of: `${n} / ${last}`, pageof: `Page ${n} of ${last}`, dash: `– ${n} –` } as Record<string, string>)[String(o.style)], p = doc.getPage(i), s = seen(p), { w } = await pen.measure(t, size), at = String(o.at)
      await pen.write(p, t, at[1] === 'l' ? m : at[1] === 'r' ? s.w - m - w : (s.w - w) / 2, at[0] === 't' ? m : s.h - m - size * 1.2, size, String(o.color))
    }
    return [{ name: `${stem(file.name)}-numbered.pdf`, blob: await finish(doc) }]
  },
}

const PAPER: Record<string, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a3: [841.89, 1190.55], a5: [419.53, 595.28] }
export const resize: Tool = {
  action: 'Resize pages',
  fields: [
    { id: 'paper', label: 'Paper size', type: 'select', value: 'a4', choices: [['a4', 'A4'], ['letter', 'US Letter'], ['legal', 'US Legal'], ['a3', 'A3'], ['a5', 'A5'], ['own', 'My own size']] },
    { id: 'w', label: 'Width', type: 'number', value: 210, min: 10, max: 5000, unit: 'mm', when: (o) => o.paper === 'own' },
    { id: 'h', label: 'Height', type: 'number', value: 297, min: 10, max: 5000, unit: 'mm', when: (o) => o.paper === 'own' },
    { id: 'way', label: 'Direction', type: 'select', value: 'auto', choices: [['auto', 'Same as each page'], ['tall', 'Portrait'], ['wide', 'Landscape']], when: (o) => o.paper !== 'own' },
    { id: 'margin', label: 'Margin', type: 'number', value: 0, min: 0, max: 100, unit: 'mm' },
  ],
  async run(files, o) {
    const mm = 72 / 25.4, m = Number(o.margin) * mm
    return Promise.all(files.map(async (f) => {
      const doc = await openDoc(f)
      for (const p of doc.getPages()) {
        const s = seen(p); let [W, H] = o.paper === 'own' ? [Number(o.w) * mm, Number(o.h) * mm] : PAPER[String(o.paper)]
        if (!(W > 20 && H > 20) || m * 2 > Math.min(W, H) - 20) throw new Friendly('The margin leaves no room on that page size.')
        if (o.paper !== 'own' && (o.way === 'wide' || (o.way === 'auto' && s.w > s.h))) [W, H] = [H, W]
        const k = Math.min((W - 2 * m) / s.w, (H - 2 * m) / s.h), b = s.b, [pw, ph] = s.r % 180 ? [H, W] : [W, H], ctx = doc.context
        p.node.normalize()
        // Clip to what was visible, so parts hidden by an earlier crop don't reappear in the margin
        p.node.wrapContentStreams(ctx.register(ctx.contentStream([pushGraphicsState(), scale(k, k), rectangle(b.x, b.y, b.width, b.height), clip(), endPath(), pushGraphicsState()])), ctx.register(ctx.contentStream([popGraphicsState(), popGraphicsState()])))
        p.scaleAnnotations(k, k)
        const x = b.x * k - (pw - b.width * k) / 2, y = b.y * k - (ph - b.height * k) / 2
        for (const n of ['CropBox', 'TrimBox', 'BleedBox', 'ArtBox', 'UserUnit']) p.node.delete(N(n))
        p.setMediaBox(x, y, pw, ph); p.setCropBox(x, y, pw, ph)
      }
      return { name: `${stem(f.name)}-resized.pdf`, blob: await finish(doc) }
    }))
  },
}

const INFO: [string, string][] = [['Title', 'Title'], ['Author', 'Author'], ['Subject', 'Subject'], ['Keywords', 'Keywords'], ['Creator', 'Made with'], ['Producer', 'PDF software']]
const input = 'field'
function infoOf(doc: PDFDocument) { return (doc as any).getInfoDict() as import('@cantoo/pdf-lib').PDFDict }
const read = (doc: PDFDocument, k: string) => { const v = infoOf(doc).lookup(N(k)); return v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : '' }
export const details: Tool<{ values: Record<string, string>; wiped: boolean }> = {
  action: 'Save PDF',
  async stage(host, [file]) {
    const doc = await openDoc(file), inputs = new Map<string, HTMLInputElement>(), dates = el('p', {}); let wiped = false
    const when = (['CreationDate', 'ModDate'] as const).map((k) => { const m = /D:(\d{4})(\d\d)?(\d\d)?/.exec(read(doc, k)); return m && `${k === 'ModDate' ? 'Last changed' : 'Made'} ${m.slice(1).filter(Boolean).join('-')}` }).filter(Boolean)
    dates.textContent = when.length ? `${when.join('. ')}.` : 'No dates in this file.'
    const box = el('div', { style: { display: 'grid', gap: '1rem', maxWidth: '34rem' } }, ...INFO.map(([k, l]) => { const i = el<'input'>('input', { id: `m-${k}`, type: 'text', value: read(doc, k) }); inputs.set(k, i); return el(`div.${input}`, {}, el('label', { htmlFor: `m-${k}` }, l), i) }), dates,
      el('button.btn.line.small', { type: 'button', onclick: () => { inputs.forEach((i) => (i.value = '')); wiped = true; dates.textContent = 'Everything will be cleared, dates included.' } }, 'Clear everything'))
    host.replaceChildren(box)
    return { get: () => ({ values: Object.fromEntries([...inputs].map(([k, i]) => [k, i.value.trim()])), wiped }) }
  },
  async run([file], _, __, { values, wiped }) {
    const doc = await openDoc(file), info = infoOf(doc)
    if (wiped) for (const k of info.keys()) info.delete(k)
    for (const [k, v] of Object.entries(values)) v ? info.set(N(k), PDFHexString.fromText(v)) : info.delete(N(k))
    doc.catalog.delete(N('Metadata')) // the second copy of the same details, which would contradict the new ones
    return [{ name: file.name, blob: pdfBlob(await doc.save({ useObjectStreams: true, updateFieldAppearances: false })) }]
  },
}

type Answers = Map<string, string | boolean | string[]>
const label = (f: PDFField) => { const t = f.acroField.dict.lookup(N('TU')); const s = t instanceof PDFString || t instanceof PDFHexString ? t.decodeText().trim() : ''; return s || f.getName().split('.').pop()!.replace(/\[\d+\]/g, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim() || 'Field' }
export const fill: Tool<Answers> = {
  action: 'Save form',
  fields: [{ id: 'lock', label: 'Lock the answers', type: 'check', value: false, hint: 'Makes them part of the page, so nobody can edit them.' }],
  async stage(host, [file]) {
    const doc = await openDoc(file), out: Answers = new Map(), list = el('div', { style: { display: 'grid', gap: '1rem', maxWidth: '34rem' } })
    const fields = doc.getForm().getFields().filter((f) => !(f instanceof PDFButton) && !(f instanceof PDFSignature))
    if (!fields.length) throw new Friendly('This PDF has no form fields. Use Edit PDF to type on top of it instead.')
    fields.forEach((f, i) => {
      const id = `f-${i}`, name = f.getName(), off = f.isReadOnly()
      let node: HTMLElement
      if (f instanceof PDFTextField) { const many = f.isMultiline(), max = f.getMaxLength(), t = many ? el<'textarea'>('textarea', { id, rows: 3, value: f.getText() ?? '', disabled: off }) : el<'input'>('input', { id, type: 'text', value: f.getText() ?? '', disabled: off }); if (max) t.maxLength = max; t.oninput = () => out.set(name, t.value); node = t }
      else if (f instanceof PDFCheckBox) { const c = el<'input'>('input', { id, type: 'checkbox', checked: f.isChecked(), disabled: off }); c.onchange = () => out.set(name, c.checked); list.append(el('div.field.check', {}, c, el('label', { htmlFor: id }, label(f)))); return }
      else if (f instanceof PDFOptionList) { const now = f.getSelected(), s = el<'select'>('select', { id, multiple: true, disabled: off }, ...f.getOptions().map((o) => el('option', { value: o, textContent: o, selected: now.includes(o) }))); s.onchange = () => out.set(name, [...s.selectedOptions].map((o) => o.value)); node = s }
      else if (f instanceof PDFDropdown || f instanceof PDFRadioGroup) { const now = f instanceof PDFDropdown ? f.getSelected()[0] : f.getSelected(), s = el<'select'>('select', { id, disabled: off }, el('option', { value: '', textContent: 'No answer' }), ...f.getOptions().map((o) => el('option', { value: o, textContent: o, selected: o === now }))); s.onchange = () => out.set(name, s.value); node = s }
      else return
      list.append(el('div.field', {}, el('label', { htmlFor: id }, label(f)), node))
    })
    host.replaceChildren(list); return { get: () => out }
  },
  async run([file], o, _, answers) {
    const doc = await openDoc(file), form = doc.getForm(); let plain = true
    for (const [name, v] of answers) {
      const f = form.getField(name)
      if (typeof v === 'string' && !latin(v)) plain = false
      if (f instanceof PDFTextField) f.setText(String(v) || undefined)
      else if (f instanceof PDFCheckBox) v ? f.check() : f.uncheck()
      else if (f instanceof PDFOptionList) (v as string[]).length ? f.select(v as string[]) : f.clear()
      else if (f instanceof PDFDropdown || f instanceof PDFRadioGroup) v ? f.select(String(v)) : f.clear()
    }
    if (!plain && o.lock) throw new Friendly('Answers in this script can’t be locked here. Turn off “Lock the answers”, or type them on the page with Edit PDF.')
    if (!plain) form.acroForm.dict.set(N('NeedAppearances'), PDFBool.True) // the reader draws them with its own fonts
    if (o.lock) try { form.flatten() } catch { throw new Friendly('This form is built in a way that can’t be locked. Turn off “Lock the answers” and save again.') }
    return [{ name: `${stem(file.name)}-filled.pdf`, blob: pdfBlob(await doc.save({ useObjectStreams: true, updateFieldAppearances: plain && !o.lock })) }]
  },
}
