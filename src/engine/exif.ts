/** Which way up a JPEG was taken (1 to 8), from its EXIF block. 1 means as stored. */
export function orientation(b: Uint8Array): number {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); if (b.length < 12 || v.getUint16(0) !== 0xffd8) return 1
  for (let at = 2; at + 4 < b.length; ) {
    const mark = v.getUint16(at), len = v.getUint16(at + 2); if ((mark & 0xff00) !== 0xff00 || mark === 0xffda) return 1
    if (mark === 0xffe1 && v.getUint32(at + 4) === 0x45786966) {
      const t = at + 10, little = v.getUint16(t) === 0x4949, ifd = t + v.getUint32(t + 4, little); if (ifd + 2 > b.length) return 1
      for (let i = 0, n = v.getUint16(ifd, little); i < n && ifd + 14 + i * 12 <= b.length; i++) if (v.getUint16(ifd + 2 + i * 12, little) === 0x112) { const o = v.getUint16(ifd + 10 + i * 12, little); return o >= 1 && o <= 8 ? o : 1 }
      return 1
    }
    at += 2 + len
  }
  return 1
}
