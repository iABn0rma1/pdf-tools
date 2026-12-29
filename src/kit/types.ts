export type Value = string | number | boolean
export type Options = Record<string, Value>
export interface Field {
  id: string
  label: string
  type: 'select' | 'number' | 'text' | 'range' | 'check' | 'color' | 'password' | 'area'
  value: Value
  choices?: [string, string][]
  min?: number
  max?: number
  step?: number
  unit?: string
  hint?: string
  when?: (o: Options) => boolean
}
export interface Output { name: string; blob: Blob; note?: string }
export interface Context { progress(done: number, text?: string): void }
/** An interactive work area (pages to reorder, a box to drag). `get` hands its state to run() as `state`. */
export interface Stage<S = unknown> { get(): S; changed?(o: Options): void; close?(): void }
export interface Tool<S = any> {
  action: string
  /** run() opens the browser's print window and has no file to hand over */
  prints?: boolean
  fields?: Field[]
  stage?(host: HTMLElement, files: File[], options: () => Options, set: (o: Options) => void): Promise<Stage<S>>
  run(files: File[], options: Options, ctx: Context, state: S): Promise<Output[]>
}
/** What a page says. Lives apart from the code that does the work, so building pages never loads the heavy libraries. */
export interface Info {
  slug: string
  name: string
  group: string
  icon: string
  title: string
  description: string
  h1: string
  lead: string
  accept: string
  /** Shown in the drop area: "PDF files" */
  kind: string
  many?: boolean
  steps: string[]
  about: [string, string][]
  faq: [string, string][]
  next?: string[]
  /** Other words people search for */
  words?: string
}
export interface Site {
  base: '/pdf' | '/image'
  name: string
  origin: string
  hub: { title: string; description: string; h1: string; lead: string }
  groups: string[]
  tools: Info[]
  faq: [string, string][]
  other: { href: string; label: string }
  icon(i: Info): string
}
/** An error whose message is meant for the person using the tool. */
export class Friendly extends Error {}
