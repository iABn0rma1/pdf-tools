# PDF tools

32 free PDF tools that run in the browser: merge, split, compress, convert, sign, redact, protect, OCR and more. Files are never uploaded.

**Use them at [tools.iabnormal.com/pdf](https://tools.iabnormal.com/pdf).** No sign-up, no adverts, no watermark.

## Run it yourself

```sh
npm install
npm run build    # writes one HTML page per tool into dist/, to be served under /pdf
```

## How it's put together

- `src/catalog.ts` is what each page says. `src/tools/` is what each tool does, loaded only when its page opens.
- `src/kit/` is the page around the tools: dropping files, options, progress and downloads. The PDF and image tools share it.
- `scripts/prerender.mjs` writes the pages, so search engines see all of the text.
- To add a tool, add its page to the catalog, its code to `src/tools/`, and a line to `src/main.ts`.

## Built with

- [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) (MIT) changes PDFs
- [PDF.js](https://mozilla.github.io/pdf.js/) (Apache-2.0) shows them
- [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0) reads scans. Its language data comes from jsDelivr the first time
- [docx](https://github.com/dolanmiu/docx), [mammoth](https://github.com/mwilliamson/mammoth.js), [PptxGenJS](https://github.com/gitbrent/PptxGenJS), [marked](https://github.com/markedjs/marked), [DOMPurify](https://github.com/cure53/DOMPurify) and [fflate](https://github.com/101arrowz/fflate) convert and pack files

If these saved you time, you can [buy me a coffee](https://buymeacoffee.com/iabnormal). MIT licensed.
