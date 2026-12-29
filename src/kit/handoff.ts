// Carries files from one tool to the next (and between the PDF and image tools) through the browser's own storage.
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('iabnormal-tools', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('files')
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error)
})
async function store<T>(mode: IDBTransactionMode, job: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open()
  try { return await new Promise<T>((ok, no) => { const t = db.transaction('files', mode), r = job(t.objectStore('files')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error) }) } finally { db.close() }
}
export const give = (files: File[]) => store('readwrite', (s) => s.put({ files, at: Date.now() }, 'next'))
/** Takes the waiting files, once. Anything older than ten minutes is thrown away. */
export async function take(): Promise<File[]> {
  try {
    const kept = await store<any>('readonly', (s) => s.get('next'))
    if (!kept) return []
    await store('readwrite', (s) => s.delete('next'))
    return Date.now() - kept.at < 600_000 ? kept.files : []
  } catch { return [] }
}
