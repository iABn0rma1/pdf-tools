import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx'
import type { Tool } from '../kit/types'
import { stem } from '../kit/dom'
import { bodySize, paragraphs, spaced } from '../engine/words'
import { allLines } from './text'

export const toWord: Tool = {
  action: 'Convert to Word',
  fields: [{ id: 'breaks', label: 'Start each PDF page on a new page', type: 'check', value: false }],
  async run([file], o, ctx) {
    const pages = await allLines(file, (n, of) => ctx.progress(n / of, `Page ${n} of ${of}`), true), body = bodySize(pages.flat())
    const children = pages.flatMap((lines, p) => paragraphs(lines, body).map((para, i) => {
      const bullet = /^[•▪◦]\s*/.exec(para.text), ps = para.pieces, runs = ps.map((q, k) => new TextRun({ text: (k && spaced(ps[k - 1], q) && !q.text.startsWith(' ') && ps[k - 1].y === q.y ? ' ' : '') + (k === 0 && bullet ? q.text.replace(/^[•▪◦]\s*/, '') : q.text), bold: q.bold, italics: q.italic, ...(para.level ? {} : { size: Math.round(q.size * 2) }) }))
      return new Paragraph({ children: runs, spacing: { after: 140 }, ...(para.level === 1 ? { heading: HeadingLevel.HEADING_1 } : para.level === 2 ? { heading: HeadingLevel.HEADING_2 } : {}), ...(bullet ? { bullet: { level: 0 } } : {}), pageBreakBefore: !!o.breaks && p > 0 && i === 0 })
    }))
    return [{ name: `${stem(file.name)}.docx`, blob: await Packer.toBlob(new Document({ styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } }, sections: [{ children }] })) }]
  },
}
