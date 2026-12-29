import DOMPurify from 'dompurify'
import mammoth from 'mammoth/mammoth.browser.js'
import { marked } from 'marked'
import type { Field, Options, Tool } from '../kit/types'
import { Friendly } from '../kit/types'
import { el } from '../kit/dom'
import { esc } from '../kit/html'
import { bytes } from '../engine/pdf'
import { fromCsv, readXlsx, type Sheet } from '../engine/sheet'

const PAPER: Field[] = [
  { id: 'paper', label: 'Paper size', type: 'select', value: 'A4', choices: [['A4', 'A4'], ['letter', 'US Letter'], ['legal', 'US Legal'], ['A3', 'A3'], ['A5', 'A5']] },
  { id: 'way', label: 'Direction', type: 'select', value: 'portrait', choices: [['portrait', 'Portrait'], ['landscape', 'Landscape']] },
]
const base = (o: Options) => `@page{size:${o.paper} ${o.way};margin:18mm}*{box-sizing:border-box}html{color-scheme:light}body{margin:0;background:#fff;color:#111;font:${o.size ?? 11}pt/1.5 Georgia,"Times New Roman",serif;overflow-wrap:break-word}h1,h2,h3,h4{line-height:1.2;break-after:avoid;font-family:Arial,sans-serif}img{max-width:100%;height:auto}pre{white-space:pre-wrap;background:#f3f5f7;padding:.8em;border-radius:4px;font-size:.88em}code,pre{font-family:Consolas,Menlo,monospace}blockquote{margin:1em 0;padding-left:1em;border-left:3px solid #aab}table{border-collapse:collapse;width:100%;margin:1em 0}td,th{border:1px solid #9aa5b1;padding:.35em .5em;text-align:left;vertical-align:top}thead{display:table-header-group}tr{break-inside:avoid}@media screen{body{padding:10mm}}`
const clean = (html: string) => DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'link', 'form', 'input', 'button', 'iframe'], FORBID_ATTR: ['srcset'], WHOLE_DOCUMENT: false })

/** Shows a document in a frame with no scripts, and prints exactly that frame. */
function sheet(host: HTMLElement, make: (o: Options) => { title: string; html: string; css?: string }, options: () => Options) {
  const frame = el<'iframe'>('iframe', { title: 'Preview', style: { width: '100%', height: '36rem', border: '0', borderRadius: '.6rem', background: '#fff' } }); frame.setAttribute('sandbox', 'allow-same-origin allow-modals')
  const draw = () => { const d = make(options()); frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(d.title)}</title><style>${base(options())}${d.css ?? ''}</style></head><body>${d.html}</body></html>` }
  host.replaceChildren(frame); draw()
  return { get: () => frame, changed: draw }
}
const run = async (_f: File[], _o: Options, _c: unknown, frame: HTMLIFrameElement) => {
  // The PDF's suggested file name comes from the title of the page
  const title = document.title; document.title = frame.contentDocument?.title ?? title
  try { frame.contentWindow!.focus(); frame.contentWindow!.print() } finally { setTimeout(() => (document.title = title), 1500) }
  return []
}
const name = (f: File) => f.name.replace(/\.[^.]+$/, '')

export const word: Tool<HTMLIFrameElement> = {
  action: 'Save as PDF', prints: true, fields: PAPER, run,
  async stage(host, [file], options) {
    let html = ''
    try { html = (await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })).value } catch { throw new Friendly('This isn’t a readable .docx file. If it’s an older .doc, save it as .docx first.') }
    if (!html.trim()) throw new Friendly('This document looks empty.')
    html = clean(html); return sheet(host, () => ({ title: name(file), html }), options)
  },
}
export const excel: Tool<HTMLIFrameElement> = {
  action: 'Save as PDF', prints: true, run,
  fields: [{ id: 'sheet', label: 'Sheets', type: 'select', value: 'all', choices: [['all', 'All sheets']] }, PAPER[0], { ...PAPER[1], value: 'landscape' }, { id: 'head', label: 'The first row is a heading', type: 'check', value: true }],
  async stage(host, [file], options) {
    const sheets: Sheet[] = (/\.csv$/i.test(file.name) ? [{ name: name(file), rows: fromCsv(await file.text()) }] : readXlsx(await bytes(file))).filter((s) => s.rows.some((r) => r.some(Boolean)))
    if (!sheets.length) throw new Friendly('This spreadsheet looks empty.')
    const pick = document.querySelector<HTMLSelectElement>('#o-sheet'); pick?.append(...sheets.map((s, i) => el('option', { value: String(i), textContent: s.name })))
    return sheet(host, (o) => {
      const some = o.sheet === 'all' ? sheets : [sheets[Number(o.sheet)]], wide = Math.max(...some.map((s) => Math.max(...s.rows.map((r) => r.length)))), pt = Math.max(5, Math.min(10, (o.way === 'landscape' ? 130 : 88) / wide))
      const cell = (t: string, c: string) => `<${t}${/^-?[\d,]+(\.\d+)?%?$/.test(c.trim()) ? ' class="n"' : ''}>${esc(c)}</${t}>`, full = (r: string[], n: number) => Array.from({ length: n }, (_, i) => r[i] ?? '')
      return { title: name(file), css: `body{font:${pt}pt/1.35 Arial,sans-serif}h2{font-size:14pt}section+section{break-before:page}.n{text-align:right;white-space:nowrap}th{background:#e8eef4}`, html: some.map((s) => { const n = Math.max(...s.rows.map((r) => r.length)), head = o.head ? s.rows[0] : null; return `<section><h2>${esc(s.name)}</h2><table>${head ? `<thead><tr>${full(head, n).map((c) => cell('th', c)).join('')}</tr></thead>` : ''}<tbody>${s.rows.slice(head ? 1 : 0).map((r) => `<tr>${full(r, n).map((c) => cell('td', c)).join('')}</tr>`).join('')}</tbody></table></section>` }).join('') }
    }, options)
  },
}
export const text: Tool<HTMLIFrameElement> = {
  action: 'Save as PDF', prints: true, run, fields: [...PAPER, { id: 'size', label: 'Text size', type: 'range', value: 11, min: 8, max: 18, step: 1, unit: ' pt' }],
  async stage(host, [file], options) {
    const raw = await file.text(); if (!raw.trim()) throw new Friendly('This file is empty.')
    const html = /\.(md|markdown)$/i.test(file.name) ? clean(await marked.parse(raw, { gfm: true })) : /\.html?$/i.test(file.name) ? clean(raw) : `<div style="white-space:pre-wrap">${esc(raw)}</div>`
    return sheet(host, () => ({ title: name(file), html }), options)
  },
}
