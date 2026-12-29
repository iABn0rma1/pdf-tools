import type { Info } from './kit/types'
// Little drawings of a sheet of paper having something done to it. p = paper, a = the blue one, l = line, x = blue line
const p = (x: number, y: number, w = 20, h = 26, c = 'p', r = 0) => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="2.5"${r ? ` transform="rotate(${r} ${x + w / 2} ${y + h / 2})"` : ''}/>`
const l = (d: string, c = 'l') => `<path class="${c}" d="${d}"/>`
const lines = l('M19 20h14M19 26h14M19 32h9'), sheet = p(13, 9, 26, 34)
const tag = (from: string, to: string) => p(4, 6, 27, 34) + `<text x="17.500" y="26">${from}</text>` + p(21, 23, 27, 23, 'a', -6) + `<text class="t2" x="34.500" y="38.500" transform="rotate(-6 34.500 34.500)">${to}</text>`
const draw: Record<string, string> = {
  'merge-pdf': p(5, 7, 20, 27, 'p', -8) + p(27, 7, 20, 27, 'p', 8) + p(16, 18, 20, 27, 'a'), 'split-pdf': p(5, 12, 18, 28, 'p', -7) + p(29, 12, 18, 28, 'a', 7) + l('M26 6v40', 'l" stroke-dasharray="3 4'),
  'organize-pdf': p(5, 5, 18, 19) + p(29, 5, 18, 19, 'a', -7) + p(5, 28, 18, 19) + p(29, 28, 18, 19), 'delete-pdf-pages': p(8, 6, 26, 34) + p(26, 26, 20, 20, 'a') + l('M31.500 31.500l9 9M40.500 31.500l-9 9'),
  'extract-pdf-pages': p(6, 14, 22, 30) + p(24, 5, 22, 30, 'a', 7), 'rotate-pdf': p(14, 14, 24, 30, 'p', 12) + l('M9 21a18 18 0 0 1 27-13M36 2v7h-7', 'x'),
  'edit-pdf': sheet + l('M19 18h14M19 24h7') + l('M24 38l3-8L40 15l5 4-14 15z', 'a'), 'sign-pdf': sheet + l('M19 18h14') + l('M17 34c5-9 8-9 7-2s4 3 6-1 4 3 9-1', 'x'), 'fill-pdf-form': sheet + l('M27 19h7M27 31h7') + p(18, 16, 6, 6, 'a') + p(18, 28, 6, 6),
  'watermark-pdf': sheet + l('M17 36L35 15', 'x') + l('M19 18h6M27 34h7'), 'add-page-numbers': sheet + l('M19 17h14M19 23h14') + `<text x="26" y="38">12</text>`, 'crop-pdf': p(15, 15, 22, 22, 'a') + l('M15 5v32h32M5 15h32v32'),
  'resize-pdf': p(6, 6, 28, 38) + p(6, 24, 15, 20, 'a') + l('M27 26l9-9M30 17h6v6'), 'redact-pdf': sheet + l('M19 17h14M19 37h8') + `<path d="M18 23h17v8H18z" fill="var(--ink)"/>`, 'edit-pdf-metadata': sheet + `<circle class="a" cx="26" cy="26" r="9"/>` + l('M26 25v5M26 21.500v.1'),
  'compress-pdf': p(15, 14, 22, 24, 'a') + l('M26 2v8M22 7l4 4 4-4M26 50v-8M22 45l4-4 4 4M5 26h6M47 26h-6'), 'ocr-pdf': sheet + `<text x="26" y="30">Aa</text>` + l('M7 26h38', 'x'), 'protect-pdf': p(11, 22, 30, 23, 'a') + l('M17 22v-6a9 9 0 0 1 18 0v6M26 31v6'), 'unlock-pdf': p(11, 22, 30, 23) + l('M17 22v-7a9 9 0 0 1 17-4', 'x') + l('M26 31v6'),
  'repair-pdf': sheet + l('M27 9l-5 11 8 5-6 9 3 9', 'x'), 'grayscale-pdf': sheet + `<path d="M26 9h10.500A2.500 2.500 0 0 1 39 11.500v29a2.500 2.500 0 0 1-2.500 2.500H26z" fill="var(--ink)"/>`, 'compare-pdf': p(4, 10, 20, 30) + p(28, 10, 20, 30) + l('M9 18h10M9 24h10M33 18h10') + l('M33 24h10M9 30h6', 'x'),
  'pdf-to-jpg': tag('PDF', 'JPG'), 'pdf-to-png': tag('PDF', 'PNG'), 'pdf-to-word': tag('PDF', 'DOC'), 'pdf-to-excel': tag('PDF', 'XLS'), 'pdf-to-powerpoint': tag('PDF', 'PPT'), 'pdf-to-text': tag('PDF', 'TXT'),
  'jpg-to-pdf': tag('JPG', 'PDF'), 'word-to-pdf': tag('DOC', 'PDF'), 'excel-to-pdf': tag('XLS', 'PDF'), 'text-to-pdf': tag('TXT', 'PDF'),
}
export const icon = (i: Info) => `<svg class="ico" viewBox="0 0 52 52" aria-hidden="true">${draw[i.icon] ?? sheet + lines}</svg>`
export const known = Object.keys(draw)
