import './kit.css'
import { Friendly, type Field, type Info, type Options, type Output, type Site, type Stage, type Tool } from './types'
import { drag, el, pause, save, size } from './dom'
import { give, take } from './handoff'
import { coffeeIcon } from './icons'

const matches = (file: File, accept: string) => accept.split(',').some((a) => { a = a.trim().toLowerCase(); return a.startsWith('.') ? file.name.toLowerCase().endsWith(a) : a.endsWith('/*') ? file.type.startsWith(a.slice(0, -1)) : file.type === a })
const COFFEE = 'https://ko-fi.com/iabnormal'

function dropzone(host: HTMLElement, got: (f: File[]) => void) {
  const input = host.querySelector('input')!
  input.onchange = () => { const f = [...input.files!]; input.value = ''; if (f.length) got(f) }
}
/** Files dropped or pasted anywhere on the page count */
function pageDrop(got: (f: File[]) => void) {
  const glow = (on: boolean) => document.querySelector('[data-drop]')?.classList.toggle('over', on)
  const has = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
  addEventListener('dragover', (e) => { if (has(e)) { e.preventDefault(); glow(true) } })
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) glow(false) })
  addEventListener('drop', (e) => { if (has(e)) { e.preventDefault(); glow(false); got([...e.dataTransfer!.files]) } })
  addEventListener('paste', (e) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) got(f) })
}

function fieldsPanel(fields: Field[], changed: (o: Options) => void) {
  const values: Options = Object.fromEntries(fields.map((f) => [f.id, f.value])), rows = new Map<Field, HTMLElement>(), inputs = new Map<string, any>()
  const refresh = () => rows.forEach((row, f) => (row.hidden = !!f.when && !f.when(values)))
  const box = el('div', { style: { display: 'grid', gap: '1.1rem' } })
  for (const f of fields) {
    const id = `o-${f.id}`, say = el('span', { textContent: f.type === 'range' ? `${f.value}${f.unit ?? ''}` : '' })
    let input: any
    if (f.type === 'select') input = el('select', { id }, ...f.choices!.map(([v, t]) => el('option', { value: v, textContent: t, selected: v === f.value })))
    else if (f.type === 'area') input = el('textarea', { id, rows: 4, value: f.value })
    else input = el('input', { id, type: f.type === 'check' ? 'checkbox' : f.type, ...(f.min != null && { min: f.min }), ...(f.max != null && { max: f.max }), ...(f.step != null && { step: f.step }), ...(f.type === 'check' ? { checked: f.value } : { value: f.value }), ...(f.type === 'password' && { autocomplete: 'new-password' }) })
    input.addEventListener('input', () => {
      values[f.id] = f.type === 'check' ? input.checked : f.type === 'number' || f.type === 'range' ? Number(input.value) : input.value
      if (f.type === 'range') say.textContent = `${input.value}${f.unit ?? ''}`
      refresh(); changed(values)
    })
    inputs.set(f.id, input)
    const label = el('label', { htmlFor: id }, f.label + (f.unit && f.type === 'number' ? ` (${f.unit})` : ''), f.type === 'range' && ': ', f.type === 'range' && say)
    const row = f.type === 'check' ? el('div.field.check', {}, input, label, f.hint ? el('small', {}, f.hint) : null) : el('div.field', {}, label, input, f.hint ? el('small', {}, f.hint) : null)
    rows.set(f, row); box.append(row)
  }
  refresh()
  return { box, values, set(o: Options) { for (const [k, v] of Object.entries(o)) { values[k] = v; const i = inputs.get(k); if (i) i.type === 'checkbox' ? (i.checked = v) : (i.value = v) } refresh() } }
}

export type Thumb = (file: File) => Promise<Node | string>

export function startTool(site: Site, info: Info, load: () => Promise<Tool>, thumb: Thumb) {
  const work = document.querySelector<HTMLElement>('[data-work]')!, first = work.innerHTML
  let files: File[] = [], tool: Tool | undefined, stage: Stage | undefined, busy = false, token = 0, results: Output[] = []
  const ready = load()
  ready.then(() => import('fflate')).catch(() => {}) // so the tool keeps working offline from here on

  const fail = (text: string) => { work.querySelector('.error')?.remove(); const e = el('p.error', { role: 'alert' }, text); (work.querySelector('.panel') ?? work).append(e); e.scrollIntoView({ block: 'nearest' }) }
  const explain = (e: unknown) => {
    if (e instanceof Friendly) return e.message
    console.error(e)
    return 'Something went wrong with this file. It may be damaged, or use a feature this tool can’t read. Try another file, or tell me about it on the contact page.'
  }
  async function add(more: File[]) {
    if (busy) return
    const ok = more.filter((f) => matches(f, info.accept) || (f.type === '' && !/\./.test(f.name)))
    if (!ok.length) return fail(`This tool needs ${info.kind}. ${more[0]?.name ?? 'That file'} is something else.`)
    files = info.many && !results.length ? [...files, ...ok] : info.many ? ok : ok.slice(0, 1)
    results = []; await bench()
    if (ok.length < more.length) fail(`${more.length - ok.length} of the files can’t be used here and were left out.`)
  }
  function reset() { stage?.close?.(); stage = undefined; files = []; results = []; token++; work.innerHTML = first; dropzone(work, add) }

  function list(area: HTMLElement, again: () => void) {
    const ul = el('ul.files')
    files.forEach((f, i) => {
      const t = el('span.thumb', {}, f.name.split('.').pop()!.slice(0, 4).toUpperCase())
      thumb(f).then((n) => t.replaceChildren(n)).catch(() => {})
      const shift = (to: number) => { const [x] = files.splice(i, 1); files.splice(to, 0, x); again() }
      ul.append(el('li', {}, t, el('span', {}, el('b', { title: f.name }, f.name), el('small', {}, size(f.size))), el('span', {},
        files.length > 1 && el('button.tiny', { type: 'button', 'aria-label': `Move ${f.name} up`, disabled: !i, onclick: () => shift(i - 1) }, '↑'),
        files.length > 1 && el('button.tiny', { type: 'button', 'aria-label': `Move ${f.name} down`, disabled: i === files.length - 1, onclick: () => shift(i + 1) }, '↓'),
        el('button.tiny', { type: 'button', 'aria-label': `Remove ${f.name}`, onclick: () => { files.splice(i, 1); files.length ? again() : reset() } }, '✕'))))
    })
    area.append(ul)
  }

  async function bench(keep?: Options) {
    const mine = ++token
    stage?.close?.(); stage = undefined
    const area = el('div.area'), panel = el('div.panel')
    work.replaceChildren(el('div.bench', {}, area, panel))
    area.append(el('p', {}, 'Opening…'))
    try { tool = await ready } catch (e) { return fail('The tool didn’t load. Check your connection and refresh the page.') }
    if (mine !== token) return
    const p = fieldsPanel(tool.fields ?? [], (o) => stage?.changed?.(o))
    if (keep) p.set(keep)
    const picker = el('input', { type: 'file', accept: info.accept, multiple: !!info.many, hidden: true }) as HTMLInputElement
    picker.onchange = () => { const f = [...picker.files!]; if (f.length) { if (!info.many) files = []; add(f) } }
    const go = el('button.btn', { type: 'button', onclick: () => run(p.values, panel) }, tool.action)
    panel.append(p.box, go, el('button.btn.line.small', { type: 'button', onclick: () => picker.click() }, info.many ? 'Add more files' : 'Use another file'), picker)
    area.replaceChildren()
    if (tool.stage) {
      if (info.many) { const box = el('div'); const again = () => bench(p.values); list(box, again); box.style.marginBottom = '1rem'; if (files.length > 1) area.append(box) }
      const host = el('div'); area.append(host); host.append(el('p', {}, 'Opening…')); go.setAttribute('disabled', '')
      try {
        const s = await tool.stage(host, files, () => p.values, p.set)
        if (mine !== token) return s.close?.()
        stage = s; s.changed?.(p.values); go.removeAttribute('disabled')
      } catch (e) { if (mine === token) { host.replaceChildren(); fail(explain(e)) } }
    } else list(area, () => bench(p.values))
  }

  async function run(options: Options, panel: HTMLElement) {
    if (busy) return
    busy = true; work.querySelector('.error')?.remove()
    const bar = el<'progress'>('progress', { max: 1, value: 0 }), text = el('span', {}, 'Working…'), box = el('div.busy', { role: 'status' }, text, bar)
    const buttons = [...panel.querySelectorAll('button')]; buttons.forEach((b) => (b.disabled = true)); panel.append(box)
    try {
      await pause()
      results = await tool!.run([...files], { ...options }, { progress: (n, t) => { bar.value = n; if (t) text.textContent = t } }, stage?.get())
      if (tool!.prints) { panel.querySelector('.told')?.remove(); return panel.append(el('p.told', { role: 'status' }, 'In the print window, set the printer to “Save as PDF”.')) }
      if (!results.length) throw new Friendly('There was nothing to save from this file.')
      finished()
    } catch (e) { fail(explain(e)) } finally { busy = false; box.remove(); buttons.forEach((b) => (b.disabled = false)) }
  }

  async function finished() {
    stage?.close?.(); stage = undefined; token++
    const before = files.reduce((n, f) => n + f.size, 0), after = results.reduce((n, r) => n + r.blob.size, 0)
    const ul = el('ul.files')
    for (const r of results.slice(0, 60)) {
      const f = new File([r.blob], r.name, { type: r.blob.type }), t = el('span.thumb', {}, r.name.split('.').pop()!.slice(0, 4).toUpperCase())
      thumb(f).then((n) => t.replaceChildren(n)).catch(() => {})
      ul.append(el('li', {}, t, el('span', {}, el('b', { title: r.name }, r.name), el('small', {}, r.note ? `${size(r.blob.size)}. ${r.note}` : size(r.blob.size))), results.length > 1 && el('button.tiny', { type: 'button', onclick: () => save(r.blob, r.name) }, 'Save')))
    }
    const all = el('button.btn', { type: 'button' }, results.length > 1 ? `Download all ${results.length} as a ZIP` : 'Download')
    all.onclick = async () => {
      if (results.length === 1) save(results[0].blob, results[0].name)
      else {
        const { zipSync } = await import('fflate'), names = new Set<string>(), entries: Record<string, [Uint8Array, { level: 0 }]> = {}
        for (const r of results) { let n = r.name, i = 2; while (names.has(n)) n = r.name.replace(/(\.[^.]+)?$/, ` (${i++})$1`); names.add(n); entries[n] = [new Uint8Array(await r.blob.arrayBuffer()), { level: 0 }] }
        save(new Blob([zipSync(entries) as BlobPart], { type: 'application/zip' }), `${info.slug}.zip`)
      }
      thanks.hidden = false
    }
    const thanks = el('div.thanks', { hidden: true }, el('span', {}, 'Saved. These tools are free and have no ads. If this one helped, you can buy me a coffee.'), el('a.btn.line.small', { href: COFFEE, target: '_blank', rel: 'noopener', innerHTML: coffeeIcon + 'Buy me a coffee' }))
    const outs = results.map((r) => new File([r.blob], r.name, { type: r.blob.type }))
    const next = [...(info.next ?? []), ...site.tools.map((t) => t.slug)].map((s) => site.tools.find((t) => t.slug === s)!).filter((t, i, a) => t && t.slug !== info.slug && a.indexOf(t) === i && outs.every((f) => matches(f, t.accept)) && (t.many || outs.length === 1)).slice(0, 4)
    const h = el('h2', { tabIndex: -1 }, results.length > 1 ? `${results.length} files are ready` : 'Your file is ready')
    const box = el('div.done', {}, el('div', {}, h, results.length === 1 && after < before && /compress|smaller/.test(info.slug) ? el('p', {}, `${size(before)} is now ${size(after)}, ${Math.round((1 - after / before) * 100)}% smaller.`) : null), ul,
      results.length > 60 && el('p', {}, `And ${results.length - 60} more in the ZIP.`), el('div.row', {}, all, el('button.btn.line', { type: 'button', onclick: reset }, 'Start again')),
      next.length > 0 && el('div.chain', {}, el('b', {}, 'Carry on with this:'), ...next.map((t) => el('button.btn.line.small', { type: 'button', onclick: async () => { await give(outs); location.href = `${site.base}/${t.slug}` } }, t.name))), thanks)
    work.replaceChildren(box); h.focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  dropzone(work, add); pageDrop(add); take().then((f) => { if (f.length) add(f) })
}

export function startHub(site: Site) {
  let files: File[] = []
  const items = [...document.querySelectorAll<HTMLLIElement>('.group li')], find = document.querySelector<HTMLInputElement>('#find')!, chosen = document.querySelector<HTMLElement>('[data-chosen]')!
  const show = () => {
    const words = find.value.toLowerCase().split(/\s+/).filter(Boolean)
    for (const li of items) li.hidden = !words.every((w) => li.dataset.words!.includes(w)) || (files.length > 0 && !files.every((f) => matches(f, li.dataset.accept!)))
    document.querySelectorAll<HTMLElement>('.group').forEach((g) => (g.hidden = !g.querySelector('li:not([hidden])')))
    document.querySelector<HTMLElement>('[data-none]')!.hidden = items.some((li) => !li.hidden)
  }
  find.oninput = show
  const got = (f: File[]) => {
    files = f; find.value = ''
    chosen.replaceChildren(`${f.length === 1 ? f[0].name : `${f.length} files`} ready. Pick what to do. `, el('button.tiny', { type: 'button', onclick: () => { files = []; chosen.hidden = true; show() } }, 'Clear'))
    chosen.hidden = false; show(); chosen.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  document.addEventListener('click', async (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('.cards a'); if (!a || !files.length || e.ctrlKey || e.metaKey) return
    e.preventDefault(); const many = site.tools.find((t) => a.pathname.endsWith(`/${t.slug}`))?.many
    await give(many ? files : files.slice(0, 1)); location.href = a.href
  })
  dropzone(document.querySelector('[data-drop]')!, got); pageDrop(got); take().then((f) => { if (f.length) got(f) })
}
export { drag }
