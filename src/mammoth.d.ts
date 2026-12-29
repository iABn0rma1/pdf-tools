declare module 'mammoth/mammoth.browser.js' {
  const m: { convertToHtml(i: { arrayBuffer: ArrayBuffer }): Promise<{ value: string }> }
  export default m
}
