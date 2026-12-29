// Writes one real HTML file per tool, with its own title, description, steps and questions, so search engines see the
// whole page. Runs after both Vite builds.
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const { pages, site } = await import(pathToFileURL(resolve('dist-ssr/pages.js')).href)
const shell = readFileSync('dist/index.html', 'utf8')
for (const { path, head, body } of pages()) writeFileSync(`dist${path || '/index'}.html`, shell.replace('<!--head-->', () => head).replace('<!--body-->', () => body))
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages().map((p) => `  <url><loc>${site.origin}${site.base}${p.path}</loc></url>`).join('\n')}
</urlset>
`)
rmSync('dist-ssr', { recursive: true })
console.log(`prerendered ${pages().length} pages`)
