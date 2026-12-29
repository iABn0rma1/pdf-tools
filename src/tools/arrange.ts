import type { Tool } from '../kit/types'
import { Friendly } from '../kit/types'
import { drag, el, stem } from '../kit/dom'
import { copyInto, degrees, finish, openDoc, openView, PDFDocument, pick, ranges, subset, thumbnail } from '../engine/pdf'

export const merge: Tool = {
  action: 'Merge PDFs',
  async run(files, _, ctx) {
    if (files.length < 2) throw new Friendly('Add at least two PDFs to merge.')
    const out = await PDFDocument.create()
    for (const [i, f] of files.entries()) {
      ctx.progress(i / files.length, `Adding ${f.name}`)
      const doc = await openDoc(f).catch((e) => { throw e instanceof Friendly ? new Friendly(`${f.name}: ${e.message}`) : e })
      await copyInto(out, doc, doc.getPageIndices().map((n) => n + 1))
    }
    return [{ name: 'merged.pdf', blob: await finish(out), note: `${out.getPageCount()} pages` }]
  },
}

export const split: Tool = {
  action: 'Split PDF',
  fields: [
    { id: 'how', label: 'Split into', type: 'select', value: 'each', choices: [['each', 'Single pages'], ['every', 'Every few pages'], ['ranges', 'My own ranges']] },
    { id: 'every', label: 'Pages in each file', type: 'number', value: 2, min: 1, when: (o) => o.how === 'every' },
    { id: 'ranges', label: 'Ranges', type: 'text', value: '1-3, 4-6', hint: 'A comma starts a new file.', when: (o) => o.how === 'ranges' },
  ],
  async run([file], o, ctx) {
    const doc = await openDoc(file), n = doc.getPageCount(), step = o.how === 'each' ? 1 : Math.max(1, Math.floor(Number(o.every)) || 1)
    if (o.how === 'ranges' && !String(o.ranges).trim()) throw new Friendly('Type at least one range, such as 1-3.')
    const parts = o.how === 'ranges' ? ranges(String(o.ranges), n) : Array.from({ length: Math.ceil(n / step) }, (_, i) => Array.from({ length: Math.min(step, n - i * step) }, (_, k) => i * step + k + 1))
    const outs = []
    for (const [i, p] of parts.entries()) {
      ctx.progress(i / parts.length, `File ${i + 1} of ${parts.length}`)
      const [a, b] = [p[0], p.at(-1)!].map((x) => String(x).padStart(String(n).length, '0'))
      outs.push({ name: `${stem(file.name)}-${a === b ? `page-${a}` : `pages-${a}-${b}`}.pdf`, blob: await finish(await subset(doc, p)) })
    }
    return outs
  },
}

export const rotate: Tool = {
  action: 'Rotate PDF',
  fields: [
    { id: 'turn', label: 'Turn', type: 'select', value: '90', choices: [['90', 'A quarter turn right'], ['270', 'A quarter turn left'], ['180', 'Upside down']] },
    { id: 'pages', label: 'Pages', type: 'text', value: '', hint: 'Leave empty for all pages, or type 2, 5-7.' },
  ],
  async run(files, o) {
    return Promise.all(files.map(async (f) => {
      const doc = await openDoc(f)
      for (const n of new Set(pick(String(o.pages), doc.getPageCount()))) { const p = doc.getPage(n - 1); p.setRotation(degrees((((p.getRotation().angle + Number(o.turn)) % 360) + 360) % 360)) }
      return { name: `${stem(f.name)}-rotated.pdf`, blob: await finish(doc) }
    }))
  },
}

interface Card { page: number; turn: number; on: boolean }
/** Every page as a small picture. `cards` is the live list that run() reads. */
async function table(host: HTMLElement, file: File, mode: 'organize' | 'delete' | 'extract') {
  const view = await openView(file), doc = await openDoc(file), pics = new Map<number, Promise<string>>()
  const cards: Card[] = Array.from({ length: view.numPages }, (_, i) => ({ page: i + 1, turn: 0, on: mode !== 'extract' })), grid = el('ol.pages'), told = el('p', { role: 'status', style: { marginBottom: '1rem', fontWeight: '600' } })
  let queue = Promise.resolve(), closed = false
  const pic = (n: number) => { if (!pics.has(n)) pics.set(n, (queue = queue.then(async () => { if (closed) return }).catch(() => {})).then(async () => { if (closed) return ''; const c = await thumbnail(await view.getPage(n), 300); return c.toDataURL('image/jpeg', 0.85) })); return pics.get(n)! }
  const eye = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; eye.unobserve(e.target); const i = e.target as HTMLImageElement; pic(Number(i.dataset.n)).then((u) => { if (u) i.src = u }).catch(() => {}) }), { rootMargin: '400px' })
  const count = () => { const on = cards.filter((c) => c.on).length; told.textContent = mode === 'organize' ? `${cards.length} pages` : mode === 'delete' ? `${cards.length - on} to delete, ${on} left` : `${on} chosen` }
  let held: Card | undefined
  function draw() {
    grid.replaceChildren(...cards.map((c, i) => {
      const img = el<'img'>('img', { alt: '', draggable: false, style: { transform: `rotate(${c.turn}deg)${c.turn % 180 ? ' scale(.75)' : ''}`, minWidth: '4rem', minHeight: '5rem' } }); img.dataset.n = String(c.page); eye.observe(img)
      const li = el('li.pg'), sheet = el('button.sheet', { type: 'button', 'aria-label': mode === 'organize' ? `Page ${c.page}` : `Page ${c.page}, ${mode === 'delete' ? 'delete' : 'choose'}`, ...(mode !== 'organize' && { 'aria-pressed': String(mode === 'delete' ? !c.on : c.on) }) }, img)
      const paint = () => { li.classList.toggle('off', mode === 'delete' && !c.on); li.classList.toggle('on', mode === 'extract' && c.on); if (mode !== 'organize') sheet.setAttribute('aria-pressed', String(mode === 'delete' ? !c.on : c.on)) }
      paint(); li.append(sheet, el('small', {}, `Page ${c.page}`))
      if (mode !== 'organize') sheet.onclick = () => { c.on = !c.on; paint(); count() }
      else {
        const shift = (to: number) => { cards.splice(i, 1); cards.splice(to, 0, c); draw(); (grid.children[to]?.querySelector('.tools button:not([disabled])') as HTMLElement)?.focus() }
        li.append(el('div.tools', {},
          el('button.tiny', { type: 'button', 'aria-label': `Move page ${c.page} earlier`, disabled: !i, onclick: () => shift(i - 1) }, '←'),
          el('button.tiny', { type: 'button', 'aria-label': `Turn page ${c.page}`, onclick: () => { c.turn = (c.turn + 90) % 360; draw() } }, '↻'),
          el('button.tiny', { type: 'button', 'aria-label': `Copy page ${c.page}`, onclick: () => { cards.splice(i + 1, 0, { ...c }); draw() } }, '⧉'),
          el('button.tiny', { type: 'button', 'aria-label': `Remove page ${c.page}`, onclick: () => { if (cards.length > 1) { cards.splice(i, 1); draw() } } }, '✕'),
          el('button.tiny', { type: 'button', 'aria-label': `Move page ${c.page} later`, disabled: i === cards.length - 1, onclick: () => shift(i + 1) }, '→')))
        if (matchMedia('(pointer: fine)').matches) drag(sheet, () => {
          held = c; li.classList.add('lift'); let to = i
          stop = () => { li.classList.remove('lift'); if (held && to !== i) { cards.splice(i, 1); cards.splice(to > i ? to - 1 : to, 0, c); draw() } held = undefined }
          return (_x, _y, e) => {
            const over = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.classList.contains('pg')) as HTMLElement | undefined
            ;[...grid.children].forEach((n) => n.classList.remove('before'))
            if (!over) return
            const at = [...grid.children].indexOf(over), r = over.getBoundingClientRect(); to = at + (e.clientX > r.left + r.width / 2 ? 1 : 0); grid.children[to]?.classList.add('before')
          }
        }, () => stop())
      }
      return li
    })); count()
  }
  let stop = () => {}
  draw(); host.replaceChildren(told, grid)
  return { doc, cards, draw, get: () => ({ doc, cards }), close() { closed = true; eye.disconnect(); view.loadingTask.destroy() } }
}
type State = { doc: PDFDocument; cards: Card[] }

export const organize: Tool<State> = {
  action: 'Save PDF', stage: (host, [f]) => table(host, f, 'organize'),
  async run([file], _, __, { doc, cards }) {
    const out = await PDFDocument.create(), made = await copyInto(out, doc, cards.map((c) => c.page))
    made.forEach((p, i) => p.setRotation(degrees((((p.getRotation().angle + cards[i].turn) % 360) + 360) % 360)))
    return [{ name: `${stem(file.name)}-organized.pdf`, blob: await finish(out), note: `${made.length} pages` }]
  },
}
export const remove: Tool<State> = {
  action: 'Delete pages', stage: (host, [f]) => table(host, f, 'delete'),
  async run([file], _, __, { doc, cards }) {
    const keep = cards.filter((c) => c.on).map((c) => c.page)
    if (!keep.length) throw new Friendly('A PDF needs at least one page. Keep one.')
    if (keep.length === cards.length) throw new Friendly('Tap the pages you want to delete first.')
    return [{ name: `${stem(file.name)}-shorter.pdf`, blob: await finish(await subset(doc, keep)), note: `${keep.length} pages left` }]
  },
}
let live: Awaited<ReturnType<typeof table>> | undefined
export const extract: Tool<State> = {
  action: 'Extract pages',
  fields: [
    { id: 'pages', label: 'Pages', type: 'text', value: '', hint: 'Tap pages, or type 5-12 here.' },
    { id: 'each', label: 'Save each page as its own file', type: 'check', value: false },
  ],
  async stage(host, [f]) {
    const t = (live = await table(host, f, 'extract')); let last = ''
    return { ...t, changed(o) { const s = String(o.pages); if (s === last) return; last = s; try { const on = s.trim() ? new Set(pick(s, t.cards.length)) : new Set(); t.cards.forEach((c) => (c.on = on.has(c.page))); live!.draw() } catch { /* still typing */ } } }
  },
  async run([file], o, ctx, { doc, cards }) {
    if (String(o.pages).trim()) pick(String(o.pages), cards.length) // says what's wrong with the range
    const keep = cards.filter((c) => c.on).map((c) => c.page)
    if (!keep.length) throw new Friendly('Tap the pages you want first.')
    if (!o.each) return [{ name: `${stem(file.name)}-pages.pdf`, blob: await finish(await subset(doc, keep)), note: `${keep.length} page${keep.length > 1 ? 's' : ''}` }]
    const outs = []
    for (const [i, n] of keep.entries()) { ctx.progress(i / keep.length); outs.push({ name: `${stem(file.name)}-page-${n}.pdf`, blob: await finish(await subset(doc, [n])) }) }
    return outs
  },
}
