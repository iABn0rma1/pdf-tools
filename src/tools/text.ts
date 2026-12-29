import type { Tool } from '../kit/types'
import { Friendly } from '../kit/types'
import { el, stem } from '../kit/dom'
import { openView } from '../engine/pdf'
import { diff, readLines, table, type Line } from '../engine/words'
import { toCsv, writeXlsx } from '../engine/sheet'

export const SCAN = 'There’s no text in this PDF. It’s probably a scan, so run it through OCR PDF first.'
/** Lines of text on every page */
export async function allLines(file: File, tick?: (n: number, of: number) => void, styles = false): Promise<Line[][]> {
  const view = await openView(file), out: Line[][] = []
  try { for (let n = 1; n <= view.numPages; n++) { tick?.(n, view.numPages); out.push(await readLines(await view.getPage(n), styles)) } } finally { view.loadingTask.destroy() }
  if (!out.some((p) => p.length)) throw new Friendly(SCAN)
  return out
}
export const toText: Tool = {
  action: 'Get the text',
  fields: [{ id: 'mark', label: 'Mark where each page starts', type: 'check', value: false }],
  async run(files, o, ctx) {
    const outs = []
    for (const [i, f] of files.entries()) {
      const pages = await allLines(f, (n, of) => ctx.progress((i + n / of) / files.length, `Page ${n} of ${of}`))
      const text = pages.map((lines, n) => (o.mark ? `--- Page ${n + 1} ---\n` : '') + lines.map((l, k) => (k && l.y - lines[k - 1].y > Math.max(l.size, lines[k - 1].size) * 1.9 ? '\n' : '') + l.text).join('\n')).join('\n\n')
      outs.push({ name: `${stem(f.name)}.txt`, blob: new Blob([text], { type: 'text/plain;charset=utf-8' }), note: `${text.split(/\s+/).filter(Boolean).length} words` })
    }
    return outs
  },
}
export const toExcel: Tool = {
  action: 'Convert to Excel',
  fields: [{ id: 'as', label: 'Save as', type: 'select', value: 'xlsx', choices: [['xlsx', 'Excel, one sheet per page'], ['csv', 'CSV, all pages in one']] }],
  async run([file], o, ctx) {
    const pages = (await allLines(file, (n, of) => ctx.progress(n / of, `Page ${n} of ${of}`))).map(table)
    if (o.as === 'csv') return [{ name: `${stem(file.name)}.csv`, blob: new Blob([toCsv(pages.flat())], { type: 'text/csv;charset=utf-8' }) }]
    return [{ name: `${stem(file.name)}.xlsx`, blob: new Blob([writeXlsx(pages.map((rows, i) => ({ name: `Page ${i + 1}`, rows }))) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), note: `${pages.length} sheet${pages.length > 1 ? 's' : ''}` }]
  },
}

export const compare: Tool<string> = {
  action: 'Save report',
  async stage(host, files) {
    if (files.length < 2) throw new Friendly('That’s the older one. Now press Add more files and choose the newer one.')
    const words = async (f: File) => (await allLines(f)).map((p) => p.flatMap((l) => l.text.split(/\s+/).filter(Boolean)))
    const [a, b] = [await words(files[0]), await words(files[1])], ch = diff(a.flat(), b.flat()), ends: number[] = []; b.reduce((n, p) => (ends.push(n + p.length), n + p.length), 0)
    const added = ch.reduce((n, [k, w]) => n + (k === 1 ? w.length : 0), 0), gone = ch.reduce((n, [k, w]) => n + (k === -1 ? w.length : 0), 0)
    const s = (n: number) => `${n} word${n === 1 ? '' : 's'}`, head = el('p', { style: { fontWeight: '600', marginBottom: '1rem' } }, added + gone ? `${s(gone)} removed, ${s(added)} added.` : 'The words in these two files are the same.')
    const box = el('div.out', { style: { maxHeight: '34rem', whiteSpace: 'normal', lineHeight: '1.75' } }); let at = 0, page = 0, titled = -1
    // Pages where nothing changed are left out, so the changes are easy to find
    const put = (...n: (Node | string)[]) => { while (page < ends.length - 1 && at >= ends[page]) page++; if (titled !== page) { titled = page; box.append(el('h3', { style: { margin: '1rem 0 .3rem', fontSize: '1rem' } }, `Page ${page + 1}`)) } box.append(...n, ' ') }
    ch.forEach(([k, w], ci) => {
      if (k === -1) return put(el('del', { style: { color: 'var(--bad)', background: 'var(--bad-bg)' } }, w.join(' ')))
      for (let i = 0; i < w.length; ) {
        while (page < ends.length - 1 && at >= ends[page]) page++
        const stop = Math.min(w.length, i + Math.max(1, ends[page] - at)), part = w.slice(i, stop)
        if (k === 1) put(el('ins', { style: { color: 'var(--good)', textUnderlineOffset: '.2em' } }, part.join(' ')))
        else { const near = 14, head = ci > 0 && i === 0 ? part.slice(0, near) : [], tail = ci < ch.length - 1 && stop === w.length ? part.slice(Math.max(head.length, part.length - near)) : [], cut = part.length - head.length - tail.length; if (head.length + tail.length && (tail.length || titled === page)) put([...head, ...(cut > 0 ? ['…'] : []), ...tail].join(' ')) }
        at += part.length; i = stop
      }
    })
    host.replaceChildren(head, ...(added + gone ? [box] : []))
    const e = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;'), report = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Changes in ${e(files[1].name)}</title><style>:root{--bad:#a3182c;--bad-bg:#ffe9ec;--good:#0c6b45}body{font:16px/1.7 system-ui;max-width:46rem;margin:2rem auto;padding:0 1rem}</style><h1>What changed</h1><p>Older: ${e(files[0].name)}<br>Newer: ${e(files[1].name)}</p>${head.outerHTML}${added + gone ? box.innerHTML : ''}</html>`
    return { get: () => report }
  },
  async run(files, _, __, report) { return [{ name: `${stem(files[1].name)}-changes.html`, blob: new Blob([report], { type: 'text/html' }), note: 'Opens in any browser' }] },
}
