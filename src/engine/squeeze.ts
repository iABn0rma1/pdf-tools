import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, decodePDFRawStream, type PDFDocument } from '@cantoo/pdf-lib'
import { bytes, encode, free } from './pdf'
import { unpredict } from './unpredict'

const N = PDFName.of
/** How many colour channels an image's colour space has, for the ones that are safe to re-encode. */
function channels(cs: unknown): 1 | 3 | 0 {
  const s = String(cs); if (s === '/DeviceRGB') return 3; if (s === '/DeviceGray') return 1
  if (cs instanceof PDFArray) { const kind = String(cs.lookup(0)); if (kind === '/CalRGB') return 3; if (kind === '/CalGray') return 1; if (kind === '/ICCBased') { const n = Number(String((cs.lookup(1) as PDFRawStream).dict.lookup(N('N')))); return n === 3 || n === 1 ? n : 0 } }
  return 0
}
/** Re-encodes the pictures inside a PDF as smaller JPEGs. Anything unusual is left alone. */
export async function squeeze(doc: PDFDocument, quality: number, most: number, tick: (n: number) => void) {
  const images = doc.context.enumerateIndirectObjects().filter((x): x is [any, PDFRawStream] => x[1] instanceof PDFRawStream && String(x[1].dict.lookup(N('Subtype'))) === '/Image')
  let i = 0
  for (const [ref, img] of images) {
    tick(i++ / images.length)
    try {
      const d = img.dict, get = (k: string) => d.lookup(N(k)), w = (get('Width') as PDFNumber).asNumber(), h = (get('Height') as PDFNumber).asNumber()
      if (img.contents.length < 12_000 || get('ImageMask') || get('Decode') || get('Mask')) continue
      const n = channels(get('ColorSpace')); if (!n) continue
      let filter = get('Filter'); if (filter instanceof PDFArray) { if (filter.size() !== 1) continue; filter = filter.lookup(0) }
      let source: CanvasImageSource
      if (String(filter) === '/DCTDecode') source = await createImageBitmap(new Blob([img.contents as BlobPart], { type: 'image/jpeg' }), { colorSpaceConversion: 'none' })
      else if (String(filter) === '/FlateDecode' && String(get('BitsPerComponent')) === '8') {
        let raw = decodePDFRawStream(img).decode(), parms = get('DecodeParms'); if (parms instanceof PDFArray) parms = parms.lookup(0)
        if (parms instanceof PDFDict && raw.length >= (w * n + 1) * h && Number(String(parms.lookup(N('Predictor')) ?? 1)) >= 10) raw = unpredict(raw, w * n, n)
        if (raw.length < w * h * n) continue
        const px = new ImageData(w, h); for (let p = 0, s = 0; p < px.data.length; p += 4, s += n) { px.data[p] = raw[s]; px.data[p + 1] = raw[n === 3 ? s + 1 : s]; px.data[p + 2] = raw[n === 3 ? s + 2 : s]; px.data[p + 3] = 255 }
        source = await createImageBitmap(px)
      } else continue
      const k = Math.min(1, most / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
      const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(source, 0, 0, c.width, c.height)
      const jpg = await bytes(await encode(c, 'image/jpeg', quality)), [cw, ch] = [c.width, c.height]; free(c)
      if (jpg.length > img.contents.length * 0.92) continue
      const nd = d.clone(doc.context); nd.delete(N('DecodeParms')); nd.set(N('Filter'), N('DCTDecode')); nd.set(N('ColorSpace'), N('DeviceRGB')); nd.set(N('BitsPerComponent'), PDFNumber.of(8)); nd.set(N('Width'), PDFNumber.of(cw)); nd.set(N('Height'), PDFNumber.of(ch)); nd.set(N('Length'), PDFNumber.of(jpg.length))
      doc.context.assign(ref, PDFRawStream.of(nd, jpg))
    } catch { /* leave this picture as it is */ }
  }
}
