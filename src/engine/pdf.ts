import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, PDFStream, StandardFonts, decodePDFRawStream, degrees, rgb, type PDFFont, type PDFPage } from '@cantoo/pdf-lib'
import { Friendly } from '../kit/types'
import { el } from '../kit/dom'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
const worker = new pdfjs.PDFWorker() // Started now, so opening the first file is quick and works offline
const assets = `${import.meta.env.BASE_URL}pdfjs/`
export type View = pdfjs.PDFDocumentProxy
export type ViewPage = pdfjs.PDFPageProxy

export const bytes = async (f: Blob) => new Uint8Array(await f.arrayBuffer())
export const pdfBlob = (b: Uint8Array) => new Blob([b as BlobPart], { type: 'application/pdf' })
const LOCKED = 'This PDF is locked. Open it with Unlock PDF first, then use the unlocked copy here.'

/** Opens a PDF for looking at (pictures and text). */
export async function openView(file: Blob, password?: string): Promise<View> {
  try {
    return await pdfjs.getDocument({ data: await bytes(file), password, worker, cMapUrl: `${assets}cmaps/`, cMapPacked: true, standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/`, iccUrl: `${assets}iccs/`, isEvalSupported: false } as any).promise
  } catch (e: any) {
    if (e?.name === 'PasswordException') throw new Friendly(password ? 'That password doesn’t open this file.' : LOCKED)
    throw new Friendly('This file can’t be read as a PDF. If it used to open, try Repair PDF.')
  }
}
/** Opens a PDF for changing. */
export async function openDoc(file: Blob, password?: string): Promise<PDFDocument> {
  try {
    const doc = await PDFDocument.load(await bytes(file), { updateMetadata: false, ...(password != null ? { password } : {}) })
    if (doc.isEncrypted && password == null) throw new Friendly(LOCKED)
    doc.getPageCount()
    return doc
  } catch (e: any) {
    if (e instanceof Friendly) throw e
    if (/encrypt|password/i.test(e?.message ?? '')) throw new Friendly(password != null ? 'That password doesn’t open this file.' : LOCKED)
    throw new Friendly('This file can’t be read as a PDF. If it used to open, try Repair PDF.')
  }
}

export async function render(page: ViewPage, scale: number, clear = false): Promise<HTMLCanvasElement> {
  const v = page.getViewport({ scale }), most = 16000 * 16000 / 4, over = Math.sqrt((v.width * v.height) / most)
  const view = over > 1 ? page.getViewport({ scale: scale / over }) : v
  const canvas = el<'canvas'>('canvas', { width: Math.max(1, Math.round(view.width)), height: Math.max(1, Math.round(view.height)) })
  await page.render({ canvas, viewport: view, background: clear ? 'rgba(0,0,0,0)' : '#fff' } as any).promise
  return canvas
}
/** A picture of a page no wider or taller than `fit` pixels. */
export async function thumbnail(page: ViewPage, fit = 260) {
  const v = page.getViewport({ scale: 1 }); return render(page, fit / Math.max(v.width, v.height))
}
export const encode = (c: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Friendly('That page is too large for this device. Choose a lower sharpness.'))), type, quality))
export const free = (c: HTMLCanvasElement) => { c.width = c.height = 0 }

/** "1-3, 5, 9-" → [[1,2,3],[5],[9,…,last]]. Empty means every page, as one group. */
export function ranges(text: string, count: number): number[][] {
  if (!text.trim()) return [Array.from({ length: count }, (_, i) => i + 1)]
  return text.split(/[,;]+/).map((s) => s.trim()).filter(Boolean).map((part) => {
    const m = /^(\d+)?\s*([-–—]|to)?\s*(\d+)?$/i.exec(part)
    if (!m || (!m[1] && !m[3])) throw new Friendly(`“${part}” isn’t a page range. Try something like 1-3, 5.`)
    const a = m[1] ? +m[1] : 1, b = m[3] ? +m[3] : m[2] ? count : a
    if (a < 1 || b < 1 || a > count || b > count) throw new Friendly(`This PDF has ${count} page${count === 1 ? '' : 's'}, so “${part}” doesn’t fit.`)
    return Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => (a <= b ? a + i : a - i))
  })
}
export const pick = (text: string, count: number) => ranges(text, count).flat()

const N = PDFName.of
/** The names a page's content really draws ("/Im1 Do"), or null when the content can't be read. */
function drawn(page: PDFPage): Set<string> | null {
  try {
    const c = page.node.Contents(), streams = c instanceof PDFArray ? c.asArray().map((r) => page.doc.context.lookup(r)) : [c]
    let text = ''
    for (const s of streams) if (s instanceof PDFRawStream) text += new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()) + '\n'; else if (s) return null
    return new Set([...text.matchAll(/\/([^\s/<>[\]()]+)\s+Do\b/g)].map((m) => m[1]))
  } catch { return null }
}
/**
 * Cuts what ties a page to other pages, so a copy can't quietly bring them along: links that jump to a page, notes'
 * back-references, and pictures listed in a shared resource list that this page never draws.
 */
export function detach(page: PDFPage) {
  const { node, doc } = page, ctx = doc.context
  for (const k of ['B', 'StructParents', 'AA', 'Metadata', 'PieceInfo', 'Thumb']) node.delete(N(k))
  const annots = node.Annots()
  if (annots) {
    const keep = ctx.obj([]) as PDFArray
    for (const ref of annots.asArray()) {
      const a = ctx.lookup(ref); if (!(a instanceof PDFDict)) continue
      a.delete(N('P')); a.delete(N('StructParent')); a.delete(N('Next'))
      const pop = a.lookup(N('Popup')); if (pop instanceof PDFDict) pop.delete(N('P'))
      const act = a.lookup(N('A')); if (act instanceof PDFDict) act.delete(N('Next'))
      const jump = a.has(N('Dest')) || (act instanceof PDFDict && String(act.lookup(N('S'))) === '/GoTo')
      if (jump) continue
      const parent = a.lookup(N('Parent'))
      if (String(a.lookup(N('Subtype'))) === '/Widget' && parent instanceof PDFDict) { for (const k of ['FT', 'V', 'DA', 'Ff', 'T']) if (!a.has(N(k)) && parent.has(N(k))) a.set(N(k), parent.get(N(k))!); a.delete(N('Parent')) }
      keep.push(ref)
    }
    keep.size() ? node.set(N('Annots'), keep) : node.delete(N('Annots'))
  }
  const res = node.Resources(), x = res?.lookup(N('XObject')), used = res && x instanceof PDFDict ? drawn(page) : null
  if (res && x instanceof PDFDict && used) {
    const own = res.clone(ctx), list = x.clone(ctx)
    for (const k of list.keys()) if (!used.has(k.decodeText())) list.delete(k)
    own.set(N('XObject'), list); node.set(N('Resources'), own)
  }
}
/** Copies pages (numbers from 1) into a document. */
export async function copyInto(out: PDFDocument, from: PDFDocument, pages: number[]) {
  const all = from.getPages(); new Set(pages).forEach((n) => detach(all[n - 1]))
  const made: PDFPage[] = []
  for (const p of await out.copyPages(from, pages.map((n) => n - 1))) made.push(out.addPage(p))
  return made
}
export async function subset(from: PDFDocument, pages: number[]) { const out = await PDFDocument.create(); await copyInto(out, from, pages); return out }
export const finish = async (doc: PDFDocument) => pdfBlob(await doc.save({ useObjectStreams: true }))

/** Page size as the reader sees it, after rotation and cropping. */
export function seen(page: PDFPage) {
  const b = page.getCropBox(), r = ((page.getRotation().angle % 360) + 360) % 360, side = r % 180 === 90
  return { b, r, w: side ? b.height : b.width, h: side ? b.width : b.height }
}
/** A point measured from the top left of the page as seen → the PDF's own coordinates. */
export function point(page: PDFPage, x: number, y: number): [number, number] {
  const { b, r } = seen(page)
  return r === 90 ? [b.x + y, b.y + x] : r === 180 ? [b.x + b.width - x, b.y + y] : r === 270 ? [b.x + b.width - y, b.y + b.height - x] : [b.x + x, b.y + b.height - y]
}
const colour = (hex: string) => { const n = parseInt(hex.slice(1), 16); return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255) }

export function placeRect(page: PDFPage, x: number, y: number, w: number, h: number, hex: string) {
  const [px, py] = point(page, x, y + h); page.drawRectangle({ x: px, y: py, width: w, height: h, rotate: degrees(seen(page).r), color: colour(hex) })
}
export async function placeImage(page: PDFPage, png: Uint8Array, x: number, y: number, w: number, h: number, opacity = 1) {
  const [px, py] = point(page, x, y + h); page.drawImage(await page.doc.embedPng(png), { x: px, y: py, width: w, height: h, rotate: degrees(seen(page).r), opacity })
}
/** Text drawn by the browser, for scripts and symbols that the PDF's built-in fonts don't have. */
async function textPicture(text: string, size: number, hex: string) {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, k = 4, font = `${size * k}px "Helvetica Neue", Arial, "Noto Sans", sans-serif`, lines = text.split('\n')
  x.font = font; const w = Math.ceil(Math.max(...lines.map((l) => x.measureText(l).width))) + 4 * k
  c.width = Math.max(1, w); c.height = Math.ceil(lines.length * size * 1.2 * k + size * k * 0.3)
  x.font = font; x.fillStyle = hex; x.textBaseline = 'alphabetic'; lines.forEach((l, i) => x.fillText(l, 0, (i * 1.2 + 0.95) * size * k))
  return { png: await bytes(await encode(c, 'image/png')), w: c.width / k, h: c.height / k }
}
/** Letters the PDF's own Helvetica can write */
export const latin = (s: string) => /^[\x09\x0a\x0d\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/.test(s)
export class Writer {
  private font?: PDFFont
  private stamps = new Map<unknown, Promise<any>>()
  private pictures = new Map<string, ReturnType<typeof textPicture>>()
  constructor(private doc: PDFDocument) {}
  async measure(text: string, size: number) {
    this.font ??= await this.doc.embedFont(StandardFonts.Helvetica)
    if (latin(text)) return { w: Math.max(...text.split('\n').map((l) => this.font!.widthOfTextAtSize(l, size))), h: text.split('\n').length * size * 1.2, real: true }
    const p = await this.picture(text, size, '#000000'); return { w: p.w, h: p.h, real: false }
  }
  private picture(text: string, size: number, hex: string) { const k = `${size}|${hex}|${text}`; if (!this.pictures.has(k)) this.pictures.set(k, textPicture(text, size, hex)); return this.pictures.get(k)! }
  /** Writes with the text's top left at x, y; `turn` tilts it anticlockwise around that corner. */
  async write(page: PDFPage, text: string, x: number, y: number, size: number, hex: string, opacity = 1, turn = 0) {
    const m = await this.measure(text, size), r = seen(page).r + turn, a = (turn * Math.PI) / 180
    // Steps down the page, in the tilted direction
    const down = (d: number): [number, number] => point(page, x + Math.sin(a) * d, y + Math.cos(a) * d)
    if (m.real) return text.split('\n').forEach((line, i) => { const [px, py] = down((i * 1.2 + 0.95) * size); page.drawText(line, { x: px, y: py, size, font: this.font, color: colour(hex), opacity, rotate: degrees(r) }) })
    const p = await this.picture(text, size, hex), [px, py] = down(p.h)
    if (!this.stamps.has(p)) this.stamps.set(p, this.doc.embedPng(p.png))
    page.drawImage(await this.stamps.get(p), { x: px, y: py, width: p.w, height: p.h, opacity, rotate: degrees(r) })
  }
}
export { PDFDocument, PDFName, PDFDict, PDFRawStream, PDFStream, PDFRef, degrees, decodePDFRawStream }
