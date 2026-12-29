import { drag, el } from './dom'
export interface Rect { x: number; y: number; w: number; h: number }
export interface Size { w: number; h: number }
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))

/** A box on the layer that can be dragged, resized and moved with the keyboard. */
export function boxed(layer: HTMLElement, size: Size, r: Rect, o: { cls?: string; label: string; ratio?: boolean; fixed?: boolean; both?: boolean; kill?: () => void; change?: () => void; inside?: Node }) {
  const node = el(`div.box${o.cls ? '.' + o.cls : ''}`, { tabIndex: 0, role: 'group', 'aria-label': `${o.label}. Arrow keys move it${o.fixed ? '' : ', Shift and arrow keys resize it'}${o.kill ? ', Delete removes it' : ''}.` })
  const paint = () => { Object.assign(node.style, { left: `${(r.x / size.w) * 100}%`, top: `${(r.y / size.h) * 100}%`, ...(o.fixed ? {} : { width: `${(r.w / size.w) * 100}%`, height: `${(r.h / size.h) * 100}%` }) }); o.change?.() }
  const k = () => size.w / layer.clientWidth
  const move = (x: number, y: number) => { r.x = clamp(x, 0, Math.max(0, size.w - r.w)); r.y = clamp(y, 0, Math.max(0, size.h - r.h)); paint() }
  const stretch = (w: number, h: number) => { const q = r.h / r.w; r.w = clamp(w, 8, size.w - r.x); r.h = o.ratio ? r.w * q : clamp(h, 8, size.h - r.y); if (o.ratio && r.y + r.h > size.h) { r.h = size.h - r.y; r.w = r.h / q } paint() }
  if (o.inside) node.append(o.inside)
  if (!o.fixed) { const g = el('button.se', { type: 'button', tabIndex: -1, 'aria-label': 'Resize' }); node.append(g); drag(g, () => { const s = { ...r }; return (dx, dy) => stretch(s.w + dx * k(), s.h + dy * k()) }) }
  if (o.both) { const g = el('button.nw', { type: 'button', tabIndex: -1, 'aria-label': 'Resize from the other corner' }); node.append(g); drag(g, () => { const s = { ...r }, q = s.h / s.w; return (dx, dy) => { let x = clamp(s.x + dx * k(), 0, s.x + s.w - 8), y = clamp(s.y + dy * k(), 0, s.y + s.h - 8); if (o.ratio) { y = s.y + s.h - (s.x + s.w - x) * q; if (y < 0) { y = 0; x = s.x + s.w - (s.y + s.h) / q } } Object.assign(r, { x, y, w: s.x + s.w - x, h: s.y + s.h - y }); paint() } }) }
  if (o.kill) { const b = el('button.kill', { type: 'button', 'aria-label': 'Remove' }, '✕'); b.onpointerdown = (e) => e.stopPropagation(); b.onclick = o.kill; node.append(b) }
  drag(node, (e) => { if ((e.target as HTMLElement).isContentEditable && document.activeElement === e.target) return; if (o.fixed) { r.w = node.offsetWidth * k(); r.h = node.offsetHeight * k() } const s = { ...r }; return (dx, dy) => move(s.x + dx * k(), s.y + dy * k()) })
  node.addEventListener('keydown', (e) => {
    if (e.target !== node) return
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
    if (d) { e.preventDefault(); e.shiftKey && !o.fixed ? stretch(r.w + d[0] * 4, r.h + d[1] * 4) : move(r.x + d[0] * 4, r.y + d[1] * 4) }
    if (o.kill && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); o.kill() }
  })
  paint(); layer.append(node)
  return node
}
