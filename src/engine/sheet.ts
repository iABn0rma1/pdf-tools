import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { Friendly } from '../kit/types'
export interface Sheet { name: string; rows: string[][] }
const x = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const letter = (n: number): string => (n < 26 ? '' : letter(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26))
/** "1,250.00", "(45)", "-3.5" → a number; anything else (dates, codes with leading zeros) stays text. */
export function number(s: string): number | null {
  const t = s.trim(), neg = /^\(.*\)$/.test(t), u = t.replace(/^\(|\)$/g, '')
  if (!/^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(u) || /^-?0\d/.test(u) || u.replace(/\D/g, '').length > 15) return null
  return Number(u.replace(/,/g, '')) * (neg ? -1 : 1)
}
export function writeXlsx(sheets: Sheet[]): Uint8Array {
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006'
  const seen = new Set<string>(), names = sheets.map((s, i) => { let n = s.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 28).trim() || `Sheet ${i + 1}`; while (seen.has(n)) n = `${n.slice(0, 25)} ${i + 1}`; seen.add(n); return n })
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`${H}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    '_rels/.rels': strToU8(`${H}<Relationships xmlns="${P}/relationships"><Relationship Id="r1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`${H}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${names.map((n, i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`${H}<Relationships xmlns="${P}/relationships">${sheets.map((_, i) => `<Relationship Id="r${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`),
  }
  sheets.forEach((s, i) => {
    const wide = s.rows.reduce<number[]>((w, r) => { r.forEach((c, k) => (w[k] = Math.max(w[k] ?? 8, Math.min(60, c.length + 2)))); return w }, [])
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(`${H}<worksheet xmlns="${M}">${wide.length ? `<cols>${wide.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${s.rows.map((r, y) => `<row r="${y + 1}">${r.map((c, k) => { if (!c) return ''; const n = number(c), at = `${letter(k)}${y + 1}`; return n === null ? `<c r="${at}" t="inlineStr"><is><t xml:space="preserve">${x(c)}</t></is></c>` : `<c r="${at}"><v>${n}</v></c>` }).join('')}</row>`).join('')}</sheetData></worksheet>`)
  })
  return zipSync(files)
}
export const toCsv = (rows: string[][]) => '\ufeff' + rows.map((r) => r.map((c) => (/[",\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\r\n')
export function fromCsv(text: string): string[][] {
  text = text.replace(/^\ufeff/, ''); const first = text.split('\n', 1)[0], sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0]
  const rows: string[][] = [[]]; let cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false }
    else if (c === '"' && !cell) quoted = true
    else if (c === sep) { rows.at(-1)!.push(cell); cell = '' }
    else if (c === '\n') { rows.at(-1)!.push(cell.replace(/\r$/, '')); cell = ''; rows.push([]) } else cell += c
  }
  rows.at(-1)!.push(cell); if (rows.at(-1)!.length === 1 && !rows.at(-1)![0]) rows.pop()
  return rows
}
const DAY = 86400_000, builtinDates = new Set([14, 15, 16, 17, 22])
export function readXlsx(data: Uint8Array): Sheet[] {
  let zip: Record<string, Uint8Array>
  try { zip = unzipSync(data) } catch { throw new Friendly('This isn’t an .xlsx file. If it’s an older .xls, save it as .xlsx first.') }
  const xml = (p: string) => (zip[p] ? new DOMParser().parseFromString(strFromU8(zip[p]), 'application/xml') : null), all = (d: Document | Element | null, t: string) => (d ? [...d.getElementsByTagNameNS('*', t)] : [])
  const book = xml('xl/workbook.xml'); if (!book) throw new Friendly('This spreadsheet can’t be read. It may be locked with a password.')
  const text = (e: Element) => all(e, 't').filter((t) => (t.parentNode as Element).localName !== 'rPh').map((t) => t.textContent).join('')
  const shared = all(xml('xl/sharedStrings.xml'), 'si').map(text), styles = xml('xl/styles.xml')
  const custom = new Map(all(styles, 'numFmt').map((f) => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? ''])), formats = all(all(styles, 'cellXfs')[0] ?? null, 'xf').map((f) => Number(f.getAttribute('numFmtId')))
  const isDate = (s: number) => builtinDates.has(formats[s]) || /[dy]/i.test((custom.get(formats[s]) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')), isPercent = (s: number) => [9, 10].includes(formats[s]) || (custom.get(formats[s]) ?? '').includes('%')
  const rels = new Map(all(xml('xl/_rels/workbook.xml.rels'), 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')!])), old = all(book, 'workbookPr')[0]?.getAttribute('date1904') === '1'
  return all(book, 'sheet').map((s) => {
    const target = rels.get(s.getAttribute('r:id')) ?? '', doc = xml(target.startsWith('/') ? target.slice(1) : `xl/${target}`), rows: string[][] = []
    for (const c of all(doc, 'c')) {
      const m = /^([A-Z]+)(\d+)$/.exec(c.getAttribute('r') ?? ''); if (!m) continue
      const col = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1, row = Number(m[2]) - 1, kind = c.getAttribute('t'), v = all(c, 'v')[0]?.textContent ?? '', st = Number(c.getAttribute('s') ?? 0)
      let out = v
      if (kind === 's') out = shared[Number(v)] ?? ''; else if (kind === 'inlineStr') out = text(c); else if (kind === 'b') out = v === '1' ? 'TRUE' : 'FALSE'
      else if (!kind || kind === 'n') { const n = Number(v); if (v && isDate(st)) { const d = new Date(Date.UTC(1899, 11, 30) + (n + (old ? 1462 : 0)) * DAY); out = d.toISOString().slice(0, n % 1 ? 16 : 10).replace('T', ' ') } else if (v) out = isPercent(st) ? `${+(n * 100).toFixed(2)}%` : String(+n.toPrecision(12)) }
      while (rows.length <= row) rows.push([]); while (rows[row].length < col) rows[row].push(''); rows[row][col] = out
    }
    return { name: s.getAttribute('name') ?? 'Sheet', rows: Array.from(rows, (r) => Array.from(r, (c) => c ?? '')) }
  })
}
