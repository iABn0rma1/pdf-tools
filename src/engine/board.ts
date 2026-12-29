import { el } from '../kit/dom'
import type { Size } from '../kit/box'
import { free, openView, render, type View } from './pdf'

/** One page at a time, with a layer on top measured in the page's own points. */
export async function board(host: HTMLElement, file: File, draw: (layer: HTMLElement, page: number, size: Size) => void) {
  const view: View = await openView(file), holder = el('div.board.shadewrap'), layer = el('div', { style: { position: 'absolute', inset: '0', containerType: 'size' } })
  const label = el('span', { role: 'status', style: { fontWeight: '600' } }), prev = el<'button'>('button.tiny', { type: 'button', 'aria-label': 'Previous page' }, '←'), next = el<'button'>('button.tiny', { type: 'button', 'aria-label': 'Next page' }, '→'), bar = el('div.bar', {}, prev, label, next)
  let page = 1, size: Size = { w: 1, h: 1 }, token = 0, canvas: HTMLCanvasElement | undefined
  async function show(n: number) {
    page = n; const mine = ++token; prev.disabled = n === 1; next.disabled = n === view.numPages; label.textContent = `Page ${n} of ${view.numPages}`
    const p = await view.getPage(n), v = p.getViewport({ scale: 1 }), wide = Math.min(host.clientWidth || 700, 900)
    const c = await render(p, Math.min(4, (wide / v.width) * Math.min(2, devicePixelRatio || 1)))
    if (mine !== token) return
    if (canvas) free(canvas); canvas = c; size = { w: v.width, h: v.height }; c.style.width = `${Math.round(Math.min(wide, (900 * v.width) / v.height))}px`
    layer.replaceChildren(); holder.replaceChildren(c, layer); draw(layer, n, size)
  }
  prev.onclick = () => show(page - 1); next.onclick = () => show(page + 1)
  host.replaceChildren(bar, holder); if (view.numPages === 1) bar.hidden = true
  await show(1)
  return { view, bar, layer, show, redraw: () => { layer.replaceChildren(); draw(layer, page, size) }, get page() { return page }, get size() { return size }, close() { token++; view.loadingTask.destroy() } }
}
