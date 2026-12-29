import type { ViewPage } from './pdf'
export interface Piece { text: string; x: number; y: number; w: number; size: number; bold: boolean; italic: boolean }
export interface Line { y: number; size: number; pieces: Piece[]; text: string }

/** The text of a page as lines, top to bottom, put together by where the words sit. y grows downwards. */
export async function readLines(page: ViewPage, styles = false): Promise<Line[]> {
  const content = await page.getTextContent(), fonts = new Map<string, string>()
  if (styles) {
    await page.getOperatorList()
    for (const i of content.items as any[]) if (i.fontName && !fonts.has(i.fontName)) try { fonts.set(i.fontName, page.commonObjs.get(i.fontName)?.name ?? '') } catch { fonts.set(i.fontName, '') }
  }
  // Pages can be turned, or hold sideways text. Read along whichever direction most of the letters run.
  const turns = [0, 0, 0, 0], quarter = (t: number[]) => ((Math.round(Math.atan2(t[1], t[0]) / (Math.PI / 2)) % 4) + 4) % 4
  for (const i of content.items as any[]) if (i.str?.trim()) turns[quarter(i.transform)] += i.str.length
  const way = turns.indexOf(Math.max(...turns)), along = (e: number, f: number) => [[e, -f], [f, e], [-e, f], [-f, -e]][way]
  const pieces: Piece[] = (content.items as any[]).filter((i) => i.str?.trim()).map((i) => {
    const [a, b, , , e, f] = i.transform, [x, y] = along(e, f), font = fonts.get(i.fontName) ?? ''
    return { text: i.str, x, y, w: i.width, size: Math.hypot(a, b) || i.height || 10, bold: /bold|black|heavy|semibold|demi/i.test(font), italic: /italic|oblique/i.test(font) }
  })
  return toLines(pieces)
}
export function toLines(pieces: Piece[]): Line[] {
  const lines: Line[] = []
  for (const p of [...pieces].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const l = lines.findLast((l) => Math.abs(l.y - p.y) < Math.min(l.size, p.size) * 0.45)
    if (l) { l.pieces.push(p); l.size = Math.max(l.size, p.size) } else lines.push({ y: p.y, size: p.size, pieces: [p], text: '' })
  }
  for (const l of lines) { l.pieces.sort((a, b) => a.x - b.x); l.text = join(l.pieces) }
  return lines.sort((a, b) => a.y - b.y)
}
export const spaced = (a: Piece, b: Piece) => b.x - (a.x + a.w) > Math.min(a.size, b.size) * 0.12 && !/\s$/.test(a.text) && !/^\s/.test(b.text)
export const join = (ps: Piece[]) => ps.map((p, i) => (i && spaced(ps[i - 1], p) ? ' ' : '') + p.text).join('').replace(/\s+/g, ' ').trim()

export interface Para { pieces: Piece[]; level: 0 | 1 | 2; text: string }
/** Joins lines into paragraphs, and marks lines set clearly larger than the body text as headings. */
export function paragraphs(lines: Line[], body = bodySize(lines)): Para[] {
  const out: Para[] = [], right = Math.max(0, ...lines.map((l) => l.pieces.at(-1)!.x + l.pieces.at(-1)!.w))
  let last: Line | undefined
  for (const l of lines) {
    const level = l.size > body * 1.55 ? 1 : l.size > body * 1.18 ? 2 : 0, prev = out.at(-1)
    const end = last && last.pieces.at(-1)!.x + last.pieces.at(-1)!.w
    const goesOn = last && prev && prev.level === level && l.y - last.y < Math.max(l.size, last.size) * 1.7 && !/^([•▪◦–*-]|\d+[.)])\s/.test(l.text) && (level > 0 || (end! > right * 0.75 && l.pieces[0].x - last.pieces[0].x < l.size * 1.2))
    if (goesOn) {
      const tail = prev!.pieces.at(-1)!
      if (/[a-zà-ÿ]-$/.test(tail.text) && /^[a-zà-ÿ]/.test(l.pieces[0].text)) { prev!.pieces[prev!.pieces.length - 1] = { ...tail, text: tail.text.slice(0, -1) }; prev!.text = prev!.text.slice(0, -1) + l.text; prev!.pieces.push(...l.pieces) }
      else { prev!.pieces.push({ ...l.pieces[0], text: ` ${l.pieces[0].text}` }, ...l.pieces.slice(1)); prev!.text += ` ${l.text}` }
    } else out.push({ pieces: [...l.pieces], level: level as 0 | 1 | 2, text: l.text })
    last = l
  }
  return out
}
export function bodySize(lines: Line[]) {
  const by = new Map<number, number>(); for (const l of lines) { const s = Math.round(l.size * 2) / 2; by.set(s, (by.get(s) ?? 0) + l.text.length) }
  return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10
}

/** Finds the columns of a table: words that share a gutter down the page belong to the same column. */
export function table(lines: Line[]): string[][] {
  const rows = lines.map((l) => {
    const cells: { x: number; end: number; text: string }[] = []; let run: Piece[] = []
    const flush = () => { if (run.length) cells.push({ x: run[0].x, end: run.at(-1)!.x + run.at(-1)!.w, text: join(run) }); run = [] }
    for (const p of l.pieces) { if (run.length && p.x - (run.at(-1)!.x + run.at(-1)!.w) > l.size * 0.9) flush(); run.push(p) }
    flush(); return cells
  })
  const cols: { x: number; end: number }[] = []
  for (const c of rows.filter((r) => r.length > 1).flat().sort((a, b) => a.x - b.x)) { const hit = cols.find((k) => c.x < k.end - 1 && c.end > k.x + 1); if (hit) { hit.x = Math.min(hit.x, c.x); hit.end = Math.max(hit.end, c.end) } else cols.push({ x: c.x, end: c.end }) }
  cols.sort((a, b) => a.x - b.x)
  return rows.map((r) => {
    if (r.length < 2 || !cols.length) { const at = r.length && cols.length ? Math.max(0, cols.findLastIndex((k) => k.x <= r[0].x + 2)) : 0; const row = Array(Math.max(1, cols.length)).fill(''); row[at] = r[0]?.text ?? ''; return row }
    const row = Array(cols.length).fill('')
    for (const c of r) { let best = 0, most = -Infinity; cols.forEach((k, i) => { const o = Math.min(c.end, k.end) - Math.max(c.x, k.x); if (o > most) { most = o; best = i } }); row[best] = row[best] ? `${row[best]} ${c.text}` : c.text }
    return row
  })
}

export type Change = [kind: 0 | 1 | -1, words: string[]]
/** What changed between two lists of words (Myers' algorithm). 1 = added, -1 = removed. */
export function diff(a: string[], b: string[]): Change[] {
  let s = 0; while (s < a.length && s < b.length && a[s] === b[s]) s++
  let e = 0; while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++
  const x = a.slice(s, a.length - e), y = b.slice(s, b.length - e), n = x.length, m = y.length, trace: Map<number, number>[] = [], out: Change[] = []
  const add = (k: 0 | 1 | -1, w: string[]) => { if (!w.length) return; const l = out.at(-1); l && l[0] === k ? l[1].push(...w) : out.push([k, [...w]]) }
  add(0, a.slice(0, s))
  let v = new Map([[1, 0]]), found = false
  const LIMIT = 4000
  for (let d = 0; d <= Math.min(n + m, LIMIT) && !found; d++) {
    trace.push(new Map(v))
    for (let k = -d; k <= d; k += 2) {
      let i = k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1)) ? v.get(k + 1)! : v.get(k - 1)! + 1, j = i - k
      while (i < n && j < m && x[i] === y[j]) { i++; j++ }
      v.set(k, i); if (i >= n && j >= m) { found = true; break }
    }
  }
  if (!found) { add(-1, x); add(1, y) } else {
    const back: Change[] = []; let i = n, j = m
    for (let d = trace.length - 1; d >= 0; d--) {
      const t = trace[d], k = i - j, pk = k === -d || (k !== d && (t.get(k - 1) ?? -1) < (t.get(k + 1) ?? -1)) ? k + 1 : k - 1, pi = t.get(pk) ?? 0, pj = pi - pk
      while (i > pi && j > pj && i > 0 && j > 0) { back.push([0, [x[--i]]]); j-- }
      if (d) { if (i === pi) back.push([1, [y[--j]]]); else back.push([-1, [x[--i]]]) }
    }
    for (const [k, w] of back.reverse()) add(k, w)
  }
  add(0, a.slice(a.length - e))
  return out
}
