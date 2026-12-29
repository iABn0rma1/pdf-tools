type Kid = Node | string | null | undefined | false
/** el('button.tiny', { onclick }, 'Text') */
export function el<K extends keyof HTMLElementTagNameMap = 'div'>(what: string, props: Record<string, any> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const [tag, ...classes] = what.split('.')
  const node = document.createElement(tag || 'div')
  if (classes.length) node.className = classes.join(' ')
  for (const [k, v] of Object.entries(props)) {
    if (k === 'style') Object.assign(node.style, v)
    else if (k in node && !k.startsWith('aria')) (node as any)[k] = v
    else if (v !== false && v != null) node.setAttribute(k, String(v))
  }
  node.append(...kids.filter((x): x is Node | string => !!x))
  return node as any
}
export const size = (n: number) => n < 1000 ? `${n} B` : n < 1e6 ? `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0)} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`
export const stem = (name: string) => name.replace(/\.[^.]+$/, '') || name
export const pause = () => new Promise((r) => setTimeout(r))
/** Drag anywhere on `node`; `move` gets the distance in pixels since the press. */
export function drag(node: HTMLElement, start: (e: PointerEvent) => ((dx: number, dy: number, e: PointerEvent) => void) | void, end?: () => void) {
  node.addEventListener('pointerdown', (e) => {
    if (e.button) return
    const move = start(e); if (!move) return
    e.preventDefault(); e.stopPropagation(); node.setPointerCapture(e.pointerId)
    const [x, y] = [e.clientX, e.clientY]
    const go = (m: PointerEvent) => move(m.clientX - x, m.clientY - y, m)
    const stop = () => { node.removeEventListener('pointermove', go); node.removeEventListener('pointerup', stop); node.removeEventListener('pointercancel', stop); end?.() }
    node.addEventListener('pointermove', go); node.addEventListener('pointerup', stop); node.addEventListener('pointercancel', stop)
  })
}
export function save(blob: Blob, name: string) {
  const a = el<'a'>('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}
