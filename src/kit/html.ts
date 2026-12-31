import type { Info, Site } from './types'

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
import { coffeeIcon, cupcakeIcon } from './icons'
const HOME = 'https://iabnormal.com/', COFFEE = 'https://ko-fi.com/iabnormal', CUPCAKE = 'https://buymeacoffee.com/iabnormal'
const plural = (s: Site, i: Info) => `Drop ${i.many ? i.kind : i.kind.replace(/^(an?) /, '$1 ')} here`

const header = (site: Site) => `<a class="skip" href="#main">Skip to the tool</a>
<header class="top"><div class="wrap">
<p class="brand"><a href="${HOME}" class="mark">i<b>AB</b>normal</a><a href="${site.base}">${esc(site.name)}</a></p>
<nav aria-label="Main"><a href="${site.base}">All tools</a><a href="${site.other.href}">${esc(site.other.label)}</a><a class="wide" href="${COFFEE}">${coffeeIcon}Buy me a coffee</a></nav>
</div></header>`

const footer = (site: Site) => `<footer class="foot"><div class="wrap">
<div><p class="mark">i<b>AB</b>normal</p><p>Different ideas. One abnormal mind.</p></div>
${site.groups.map((g) => `<div><h2>${esc(g)}</h2><ul>${site.tools.filter((t) => t.group === g).map((t) => `<li><a href="${site.base}/${t.slug}">${esc(t.name)}</a></li>`).join('')}</ul></div>`).join('')}
<div><h2>iABnormal</h2><ul><li><a href="${HOME}">Home</a></li><li><a href="${HOME}about">About</a></li><li><a href="${HOME}contact">Report a problem</a></li><li><a href="/">All free tools</a></li><li><a href="${site.other.href}">${esc(site.other.label)}</a></li><li><a href="${COFFEE}">${coffeeIcon}Buy me a coffee</a></li><li><a href="${CUPCAKE}">${cupcakeIcon}Buy me a cupcake</a></li></ul></div>
</div></footer>`

const faqs = (list: [string, string][]) => list.map(([q, a], i) => `<details${i ? '' : ' open'}><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')
const card = (site: Site, t: Info) => `<li data-words="${esc(`${t.name} ${t.lead} ${t.words ?? ''}`.toLowerCase())}" data-accept="${esc(t.accept)}"><a href="${site.base}/${t.slug}">${site.icon(t)}<span><b>${esc(t.name)}</b><small>${esc(t.lead)}</small></span></a></li>`

export const drop = (accept: string, many: boolean, title: string, note: string) => `<div class="drop" data-drop>
<label><input type="file" accept="${esc(accept)}"${many ? ' multiple' : ''} aria-label="${esc(title)}"><span class="sheets" aria-hidden="true"><i></i><i></i><i></i></span>
<strong>${esc(title)}</strong><span class="pick">Choose ${many ? 'files' : 'a file'}</span></label>
<p>${esc(note)}</p></div>`

const how = (n: string) => / to /.test(n) ? `How to convert ${n}` : /^(Merge|Split|Organize|Delete|Extract|Rotate|Edit|Sign|Fill|Watermark|Add|Crop|Resize|Redact|Compress|Protect|Unlock|Repair|Compare|Round|Combine|Blur|Remove) /.test(n) ? `How to ${n[0].toLowerCase()}${n.slice(1)}` : 'How it works'
const ld = (o: object) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`
export function head(site: Site, path: string, title: string, description: string, graph: object[]) {
  const url = `${site.origin}${site.base}${path}`
  return `<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="iABnormal ${esc(site.name)}"><meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${site.origin}/og.jpg">
<meta name="twitter:card" content="summary_large_image">
${ld({ '@context': 'https://schema.org', '@graph': graph })}`
}
const crumbs = (site: Site, last?: Info) => ({ '@type': 'BreadcrumbList', itemListElement: [['Free tools', '/'], [site.name, site.base], ...(last ? [[last.name, `${site.base}/${last.slug}`]] : [])].map(([name, to], i) => ({ '@type': 'ListItem', position: i + 1, name, item: site.origin + to })) })
const faqData = (list: [string, string][]) => ({ '@type': 'FAQPage', mainEntity: list.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) })
const maker = { '@type': 'Person', name: 'iABnormal', url: HOME }
const app = (site: Site, name: string, description: string, path: string) => ({ '@type': 'WebApplication', name, description, url: `${site.origin}${site.base}${path}`, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, creator: maker })

export const hubPage = (site: Site) => ({
  path: '',
  head: head(site, '', site.hub.title, site.hub.description, [app(site, `iABnormal ${site.name}`, site.hub.description, ''), crumbs(site), faqData(site.faq)]),
  body: `${header(site)}<main id="main">
<div class="wrap hero"><div><h1>${esc(site.hub.h1)}</h1><p class="lead">${esc(site.hub.lead)}</p></div>
${drop([...new Set(site.tools.flatMap((t) => t.accept.split(',')))].join(','), true, 'Drop a file, then pick what to do', 'Your files stay on this device.')}</div>
<div class="wrap finder"><p class="chosen" data-chosen hidden></p><label for="find">Find a tool</label><input id="find" type="search" placeholder="${site.base === '/pdf' ? 'Try “combine” or “password”' : 'Try “heic” or “smaller”'}" autocomplete="off"></div>
${site.groups.map((g) => `<section class="wrap group"><h2>${esc(g)}</h2><ul class="cards">${site.tools.filter((t) => t.group === g).map((t) => card(site, t)).join('')}</ul></section>`).join('')}
<p class="wrap none" data-none hidden>Nothing matches that. Try another word.</p>
<section class="wrap split"><h2>Questions people ask</h2><div class="faq">${faqs(site.faq)}</div></section>
</main>${footer(site)}`,
})

export const toolPage = (site: Site, t: Info) => {
  const near = [...(t.next ?? []), ...site.tools.filter((o) => o.group === t.group && o.slug !== t.slug).map((o) => o.slug)].filter((s, i, all) => all.indexOf(s) === i).slice(0, 6).map((s) => site.tools.find((o) => o.slug === s)!)
  return {
    path: `/${t.slug}`,
    head: head(site, `/${t.slug}`, t.title, t.description, [app(site, t.name, t.description, `/${t.slug}`), crumbs(site, t), faqData(t.faq)]),
    body: `${header(site)}<main id="main" data-tool="${t.slug}">
<div class="wrap intro"><p class="crumbs"><a href="${site.base}">${esc(site.name)}</a> / ${esc(t.name)}</p><h1>${esc(t.h1)}</h1><p class="lead">${esc(t.lead)}</p></div>
<div class="wrap work" data-work>${drop(t.accept, !!t.many, plural(site, t), 'Your files stay on this device. Nothing is uploaded.')}</div>
<noscript><p class="wrap">This tool works inside your browser, so it needs JavaScript turned on.</p></noscript>
<section class="wrap split"><h2>${esc(how(t.name))}</h2><ol class="steps">${t.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></section>
<section class="wrap split"><h2>Good to know</h2><dl class="about">${t.about.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl></section>
<section class="wrap split"><h2>Questions people ask</h2><div class="faq">${faqs(t.faq)}</div></section>
<section class="wrap group"><h2>Often used next</h2><ul class="cards">${near.map((o) => card(site, o)).join('')}</ul></section>
</main>${footer(site)}`,
  }
}
