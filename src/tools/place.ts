import type { Tool } from '../kit/types'
import { Friendly } from '../kit/types'
import { drag, el, stem } from '../kit/dom'
import { board } from '../engine/board'
import { boxed, type Rect } from '../kit/box'
import { bytes, copyInto, encode, finish, free, openDoc, openView, PDFDocument, placeImage, placeRect, point, render, seen, Writer } from '../engine/pdf'

type Item = Rect & { page: number } & ({ kind: 'text'; text: string; size: number; color: string } | { kind: 'image'; url: string; png: Uint8Array } | { kind: 'cover'; color: string })
/** Any picture → PNG bytes and its shape. Goes through a canvas so every format works. */
async function toPng(src: Blob, clearWhite = false) {
  const url = URL.createObjectURL(src), img = new Image(); img.src = url
  try { await img.decode() } catch { throw new Friendly('That picture can’t be opened. Try a PNG or JPG.') }
  const k = Math.min(1, 2400 / Math.max(img.naturalWidth || 800, img.naturalHeight || 600)), c = el<'canvas'>('canvas', { width: Math.round((img.naturalWidth || 800) * k), height: Math.round((img.naturalHeight || 600) * k) }), x = c.getContext('2d')!
  x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url)
  if (clearWhite) { const d = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) { const l = Math.min(d.data[i], d.data[i + 1], d.data[i + 2]); if (l > 200) d.data[i + 3] = 0; else if (l > 140) d.data[i + 3] = Math.min(d.data[i + 3], ((200 - l) / 60) * 255) } x.putImageData(d, 0, 0) }
  return trimmed(c, clearWhite)
}
async function trimmed(c: HTMLCanvasElement, trim: boolean) {
  if (trim) {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let [l, t, r, b] = [c.width, c.height, -1, -1]
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 20) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y) }
    if (r < 0) return null
    const n = el<'canvas'>('canvas', { width: r - l + 9, height: b - t + 9 }); n.getContext('2d')!.drawImage(c, 4 - l, 4 - t); c = n
  }
  const blob = await encode(c, 'image/png'); return { png: await bytes(blob), url: URL.createObjectURL(blob), w: c.width, h: c.height }
}
const ask = (accept: string) => new Promise<File | undefined>((ok) => { const i = el<'input'>('input', { type: 'file', accept }); i.onchange = () => ok(i.files?.[0]); i.addEventListener('cancel', () => ok(undefined)); i.click() })

async function apply(file: File, items: Item[], suffix: string) {
  const doc = await openDoc(file), pen = new Writer(doc)
  for (const i of items) {
    const p = doc.getPage(i.page - 1)
    if (i.kind === 'cover') placeRect(p, i.x, i.y, i.w, i.h, i.color)
    else if (i.kind === 'image') await placeImage(p, i.png, i.x, i.y, i.w, i.h)
    else if (i.text.trim()) await pen.write(p, i.text.replace(/\n+$/, ''), i.x, i.y, i.size, i.color)
  }
  return [{ name: `${stem(file.name)}-${suffix}.pdf`, blob: await finish(doc) }]
}
function drawItem(b: { redraw(): void }, items: Item[], i: Item, layer: HTMLElement, size: { w: number; h: number }) {
  const kill = () => { items.splice(items.indexOf(i), 1); b.redraw() }
  if (i.kind === 'cover') return boxed(layer, size, i, { label: 'Cover-up box', kill }).style.background = i.color
  if (i.kind === 'image') return boxed(layer, size, i, { label: 'Picture', ratio: true, kill, inside: el('img', { src: i.url, alt: '' }) })
  const t = el('div.txt', { contentEditable: 'plaintext-only', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Text on the page', spellcheck: false, textContent: i.text, style: { font: `${(i.size / size.w) * 100}cqw/1.2 "Helvetica Neue", Arial, "Noto Sans", sans-serif`, color: i.color, minWidth: '1ch', cursor: 'text' } })
  t.oninput = () => (i.text = t.innerText); t.onblur = () => { if (!i.text.trim()) kill() }
  boxed(layer, size, i, { label: 'Text', fixed: true, kill, inside: t }); return t
}

export const edit: Tool<Item[]> = {
  action: 'Save PDF',
  fields: [
    { id: 'size', label: 'Text size', type: 'number', value: 14, min: 4, max: 200, unit: 'pt' },
    { id: 'color', label: 'Text colour', type: 'color', value: '#111111' },
    { id: 'cover', label: 'Cover-up colour', type: 'color', value: '#ffffff' },
  ],
  async stage(host, [file], options) {
    const items: Item[] = []; let last: Item | undefined
    const b = await board(host, file, (layer, page, size) => items.filter((i) => i.page === page).forEach((i) => { const n = drawItem(ref, items, i, layer, size); if (n instanceof HTMLElement) n.addEventListener('pointerdown', () => (last = i), true) }))
    const add = (i: Item) => { items.push(i); last = i; b.redraw(); return b.layer.lastElementChild as HTMLElement }
    const spot = (w: number, h: number) => ({ page: b.page, x: (b.size.w - w) / 2, y: Math.min(b.size.h * 0.2 + (items.length % 8) * 34, Math.max(0, b.size.h - h)), w, h })
    b.bar.hidden = false
    b.bar.append(
      el('button.btn.small', { type: 'button', onclick: () => { const s = Number(options().size) || 14; const n = add({ kind: 'text', text: 'Type here', size: s, color: String(options().color), ...spot(s * 5, s * 1.2) }).querySelector<HTMLElement>('.txt')!; n.focus(); getSelection()?.selectAllChildren(n) } }, 'Add text'),
      el('button.btn.line.small', { type: 'button', onclick: async () => { const f = await ask('image/*'); if (!f) return; const p = (await toPng(f))!, w = Math.min(b.size.w * 0.4, p.w), h = (w * p.h) / p.w; add({ kind: 'image', png: p.png, url: p.url, ...spot(w, h) }) } }, 'Add picture'),
      el('button.btn.line.small', { type: 'button', onclick: () => add({ kind: 'cover', color: String(options().cover), ...spot(b.size.w * 0.3, 20) }) }, 'Cover up'))
    const ref = b
    return { get: () => items, close: b.close, changed(o) { if (!last) return; if (last.kind === 'text') { last.size = Math.max(4, Number(o.size) || 14); last.color = String(o.color) } else if (last.kind === 'cover') last.color = String(o.cover); b.redraw() } }
  },
  run([file], _, __, items) { if (!items.length) throw new Friendly('Add some text, a picture or a cover-up box first.'); return apply(file, items, 'edited') },
}

const HANDS: [string, string][] = [['"Segoe Script", "Snell Roundhand", "Dancing Script", cursive', 'Flowing'], ['"Brush Script MT", "Apple Chancery", cursive', 'Brush'], ['"Ink Free", "Bradley Hand", "Comic Sans MS", cursive', 'Casual']]
export const sign: Tool<Item[]> = {
  action: 'Save signed PDF',
  fields: [
    { id: 'how', label: 'Signature', type: 'select', value: 'draw', choices: [['draw', 'Draw it'], ['type', 'Type it'], ['photo', 'Use a picture of it']] },
    { id: 'name', label: 'Your name', type: 'text', value: '', when: (o) => o.how === 'type' },
    { id: 'hand', label: 'Handwriting', type: 'select', value: '0', choices: HANDS.map(([, n], i) => [String(i), n]), when: (o) => o.how === 'type' },
    { id: 'ink', label: 'Ink', type: 'color', value: '#0b2a6b', when: (o) => o.how !== 'photo' },
  ],
  async stage(host, [file], options) {
    const items: Item[] = [], pad = el<'canvas'>('canvas.pad', { width: 1200, height: 420, 'aria-label': 'Draw your signature here' }), x = pad.getContext('2d')!, note = el('p', { role: 'status' }), above = el('div', { style: { display: 'grid', gap: '.8rem', marginBottom: '1.4rem' } }), page = el('div')
    let photo: Blob | undefined, lines: [number, number][][] = []
    const ink = () => { x.clearRect(0, 0, pad.width, pad.height); x.strokeStyle = x.fillStyle = String(options().ink); x.lineWidth = 7; x.lineCap = x.lineJoin = 'round'; for (const l of lines) { x.beginPath(); x.moveTo(...l[0]); for (let i = 1; i < l.length; i++) x.quadraticCurveTo(l[i - 1][0], l[i - 1][1], (l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2); x.lineTo(...l.at(-1)!); x.stroke() } }
    const typed = () => { x.clearRect(0, 0, pad.width, pad.height); const s = String(options().name).trim(); if (!s) return; let px = 190; const f = () => (x.font = `${px}px ${HANDS[Number(options().hand)][0]}`); f(); px = Math.min(190, (px * 1080) / x.measureText(s).width); f(); x.fillStyle = String(options().ink); x.textBaseline = 'middle'; x.fillText(s, 50, 210) }
    drag(pad, (e) => { if (options().how !== 'draw') return; const r = pad.getBoundingClientRect(), k = pad.width / r.width, h = pad.height / r.height, at = (q: PointerEvent): [number, number] => [(q.clientX - r.left) * k, (q.clientY - r.top) * h]; const l = [at(e)]; lines.push(l); ink(); return (_a, _b, m) => { l.push(at(m)); ink() } })
    const put = el('button.btn.small', { type: 'button' }, 'Add to page'), wipe = el('button.btn.line.small', { type: 'button', onclick: () => { lines = []; ink() } }, 'Clear'), choose = el('button.btn.line.small', { type: 'button', onclick: async () => { photo = (await ask('image/*')) ?? photo; if (photo) put.click() } }, 'Choose a picture')
    const show = () => { const how = options().how; pad.hidden = how === 'photo'; wipe.hidden = how !== 'draw'; choose.hidden = how !== 'photo'; put.hidden = how === 'photo'; if (how === 'draw') ink(); else if (how === 'type') typed(); note.textContent = how === 'draw' ? 'Draw with your mouse or finger.' : how === 'type' ? 'Type your name in the box, then add it.' : 'A photo of your signature on white paper works. The paper is made see-through.' }
    host.replaceChildren(above, page); above.append(note, pad, el('div.row', {}, put, wipe, choose)); show()
    const b = await board(page, file, (layer, n, size) => items.filter((i) => i.page === n).forEach((i) => drawItem(ref, items, i, layer, size))), ref = b
    put.onclick = async () => {
      try {
        const p = options().how === 'photo' ? (photo ? await toPng(photo, true) : null) : await trimmed(pad, true)
        if (!p) { note.textContent = options().how === 'photo' ? 'No ink was found in that picture. Try a darker one.' : 'There’s no signature yet.'; return }
        const w = Math.min(b.size.w * 0.32, 220), h = (w * p.h) / p.w; items.push({ kind: 'image', png: p.png, url: p.url, page: b.page, x: b.size.w * 0.55, y: Math.max(0, b.size.h * 0.75 - h / 2), w, h }); b.redraw()
        const n = b.layer.lastElementChild as HTMLElement; n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'center', behavior: 'smooth' }); note.textContent = 'Added. Drag it into place on the page.'
      } catch (e) { note.textContent = e instanceof Friendly ? e.message : 'That picture can’t be used.' }
    }
    return { get: () => items, close: b.close, changed: show }
  },
  run([file], _, __, items) { if (!items.length) throw new Friendly('Make your signature and press Add to page first.'); return apply(file, items, 'signed') },
}

export const crop: Tool<{ box: Rect; page: number; size: { w: number; h: number } }> = {
  action: 'Crop PDF',
  fields: [{ id: 'which', label: 'Crop', type: 'select', value: 'all', choices: [['all', 'All pages'], ['one', 'Only the page shown']], hint: 'On other pages the same share is cut from each side.' }],
  async stage(host, [file]) {
    let box: Rect | undefined, last = { w: 0, h: 0 }
    const b = await board(host, file, (layer, _p, size) => {
      if (!box) box = { x: size.w * 0.08, y: size.h * 0.08, w: size.w * 0.84, h: size.h * 0.84 }
      else if (last.w !== size.w || last.h !== size.h) Object.assign(box, { x: (box.x / last.w) * size.w, y: (box.y / last.h) * size.h, w: (box.w / last.w) * size.w, h: (box.h / last.h) * size.h })
      last = { ...size }; boxed(layer, size, box, { cls: 'shade', label: 'The part to keep', both: true })
    })
    return { get: () => ({ box: box!, page: b.page, size: b.size }), close: b.close }
  },
  async run([file], o, _, { box, page, size }) {
    const doc = await openDoc(file)
    doc.getPages().forEach((p, i) => {
      if (o.which === 'one' && i !== page - 1) return
      const s = seen(p), kx = s.w / size.w, ky = s.h / size.h, a = point(p, box.x * kx, box.y * ky), c = point(p, (box.x + box.w) * kx, (box.y + box.h) * ky), x = Math.min(a[0], c[0]), y = Math.min(a[1], c[1])
      p.setCropBox(x, y, Math.abs(a[0] - c[0]), Math.abs(a[1] - c[1]))
    })
    return [{ name: `${stem(file.name)}-cropped.pdf`, blob: await finish(doc) }]
  },
}

type Black = Rect & { page: number }
export const redact: Tool<Black[]> = {
  action: 'Redact PDF',
  async stage(host, [file]) {
    const boxes: Black[] = [], hint = el('p', { role: 'status', style: { marginBottom: '.8rem' } }, 'Drag on the page to draw a black box.'), under = el('div')
    host.replaceChildren(hint, under)
    const b = await board(under, file, (layer, page, size) => boxes.filter((x) => x.page === page).forEach((r) => boxed(layer, size, r, { cls: 'solid', label: 'Black box', both: true, kill: () => { boxes.splice(boxes.indexOf(r), 1); ref.redraw() } }))), ref = b
    b.layer.style.cursor = 'crosshair'; b.bar.hidden = false
    b.bar.append(el('button.btn.line.small', { type: 'button', onclick: () => { boxes.push({ page: b.page, x: b.size.w * 0.3, y: b.size.h * 0.2, w: b.size.w * 0.4, h: 24 }); b.redraw(); (b.layer.lastElementChild as HTMLElement).focus() } }, 'Add a box'))
    drag(b.layer, (e) => {
      const r = b.layer.getBoundingClientRect(), k = b.size.w / r.width, [x, y] = [(e.clientX - r.left) * k, (e.clientY - r.top) * k], ghost = el('div.box.solid'); let box: Black | undefined
      b.layer.append(ghost); end = () => { ghost.remove(); if (box && box.w > 4 && box.h > 4) { boxes.push(box); const n = new Set(boxes.map((q) => q.page)).size; hint.textContent = `${boxes.length} box${boxes.length > 1 ? 'es' : ''} on ${n} page${n > 1 ? 's' : ''}.` } b.redraw() }
      return (dx, dy) => { const x2 = Math.max(0, Math.min(b.size.w, x + dx * k)), y2 = Math.max(0, Math.min(b.size.h, y + dy * k)); box = { page: b.page, x: Math.min(x, x2), y: Math.min(y, y2), w: Math.abs(x2 - x), h: Math.abs(y2 - y) }; Object.assign(ghost.style, { left: `${(box.x / b.size.w) * 100}%`, top: `${(box.y / b.size.h) * 100}%`, width: `${(box.w / b.size.w) * 100}%`, height: `${(box.h / b.size.h) * 100}%` }) }
    }, () => end())
    let end = () => {}
    return { get: () => boxes, close: b.close }
  },
  async run([file], _, ctx, boxes) {
    if (!boxes.length) throw new Friendly('Draw a box over what you want to remove first.')
    const doc = await openDoc(file), view = await openView(file), out = await PDFDocument.create()
    for (let n = 1; n <= view.numPages; n++) {
      ctx.progress((n - 1) / view.numPages, `Page ${n} of ${view.numPages}`)
      const mine = boxes.filter((b) => b.page === n)
      if (!mine.length) { await copyInto(out, doc, [n]); continue }
      const page = await view.getPage(n), v = page.getViewport({ scale: 1 }), c = await render(page, 200 / 72), x = c.getContext('2d')!, k = c.width / v.width
      x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#000'; for (const b of mine) x.fillRect(Math.floor(b.x * k), Math.floor(b.y * k), Math.ceil(b.w * k) + 1, Math.ceil(b.h * k) + 1)
      const img = await out.embedJpg(await bytes(await encode(c, 'image/jpeg', 0.92))); free(c)
      out.addPage([v.width, v.height]).drawImage(img, { x: 0, y: 0, width: v.width, height: v.height })
    }
    view.loadingTask.destroy()
    return [{ name: `${stem(file.name)}-redacted.pdf`, blob: await finish(out), note: 'Look through it before you share it.' }]
  },
}
