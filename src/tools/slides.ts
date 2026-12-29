import PptxGenJS from 'pptxgenjs'
import type { Tool } from '../kit/types'
import { stem } from '../kit/dom'
import { free, openView, render } from '../engine/pdf'
import { readLines } from '../engine/words'

export const toSlides: Tool = {
  action: 'Convert to PowerPoint',
  async run([file], _, ctx) {
    const view = await openView(file), deck = new PptxGenJS(), first = (await view.getPage(1)).getViewport({ scale: 1 }), k = Math.min(1, 50 / (Math.max(first.width, first.height) / 72)), W = (first.width / 72) * k, H = (first.height / 72) * k
    deck.defineLayout({ name: 'PAGE', width: W, height: H }); deck.layout = 'PAGE'
    for (let n = 1; n <= view.numPages; n++) {
      ctx.progress((n - 1) / view.numPages, `Slide ${n} of ${view.numPages}`)
      const page = await view.getPage(n), v = page.getViewport({ scale: 1 }), c = await render(page, Math.min(3, 2400 / Math.max(v.width, v.height))), s = deck.addSlide(), f = Math.min(W / v.width, H / v.height), w = v.width * f, h = v.height * f
      s.addImage({ data: c.toDataURL('image/jpeg', 0.92), x: (W - w) / 2, y: (H - h) / 2, w, h }); free(c)
      const text = (await readLines(page)).map((l) => l.text).join('\n'); if (text) s.addNotes(text)
    }
    const count = view.numPages; view.loadingTask.destroy()
    return [{ name: `${stem(file.name)}.pptx`, blob: (await deck.write({ outputType: 'blob' })) as Blob, note: `${count} slide${count > 1 ? 's' : ''}` }]
  },
}
