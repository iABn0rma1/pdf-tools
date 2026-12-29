import { startHub, startTool, type Thumb } from './kit/app'
import type { Tool } from './kit/types'
import { site } from './catalog'

const arrange = () => import('./tools/arrange'), edit = () => import('./tools/edit'), place = () => import('./tools/place'), pics = () => import('./tools/pictures'), print = () => import('./tools/print'), fix = () => import('./tools/fix')
const code: Record<string, () => Promise<Tool>> = {
  'merge-pdf': async () => (await arrange()).merge, 'split-pdf': async () => (await arrange()).split, 'organize-pdf': async () => (await arrange()).organize,
  'delete-pdf-pages': async () => (await arrange()).remove, 'extract-pdf-pages': async () => (await arrange()).extract, 'rotate-pdf': async () => (await arrange()).rotate,
  'edit-pdf': async () => (await place()).edit, 'sign-pdf': async () => (await place()).sign, 'crop-pdf': async () => (await place()).crop, 'redact-pdf': async () => (await place()).redact,
  'fill-pdf-form': async () => (await edit()).fill, 'watermark-pdf': async () => (await edit()).watermark, 'add-page-numbers': async () => (await edit()).numbers, 'resize-pdf': async () => (await edit()).resize, 'edit-pdf-metadata': async () => (await edit()).details,
  'pdf-to-jpg': async () => (await pics()).toJpg, 'pdf-to-png': async () => (await pics()).toPng, 'jpg-to-pdf': async () => (await pics()).fromImages, 'grayscale-pdf': async () => (await pics()).grey,
  'pdf-to-word': async () => (await import('./tools/word')).toWord, 'pdf-to-powerpoint': async () => (await import('./tools/slides')).toSlides,
  'pdf-to-excel': async () => (await import('./tools/text')).toExcel, 'pdf-to-text': async () => (await import('./tools/text')).toText, 'compare-pdf': async () => (await import('./tools/text')).compare,
  'word-to-pdf': async () => (await print()).word, 'excel-to-pdf': async () => (await print()).excel, 'text-to-pdf': async () => (await print()).text,
  'compress-pdf': async () => (await fix()).compress, 'protect-pdf': async () => (await fix()).protect, 'unlock-pdf': async () => (await fix()).unlock, 'repair-pdf': async () => (await fix()).repair,
  'ocr-pdf': async () => (await import('./tools/ocr')).ocr,
}
/** The first page of a PDF, or the picture itself */
const thumb: Thumb = async (file) => {
  if (file.type.startsWith('image/')) { const i = new Image(); i.src = URL.createObjectURL(file); i.alt = ''; await i.decode(); return i }
  if (!/\.pdf$/i.test(file.name)) throw 0
  const { openView, thumbnail } = await import('./engine/pdf'), view = await openView(file)
  try { return await thumbnail(await view.getPage(1), 150) } finally { view.loadingTask.destroy() }
}
const slug = document.querySelector<HTMLElement>('main')!.dataset.tool
if (slug) startTool(site, site.tools.find((t) => t.slug === slug)!, code[slug], thumb)
else startHub(site)
