/** Undoes the row filters PNG-style compression uses. */
export function unpredict(data: Uint8Array, row: number, bpp: number) {
  const rows = Math.floor(data.length / (row + 1)), out = new Uint8Array(rows * row)
  for (let y = 0; y < rows; y++) {
    const f = data[y * (row + 1)], src = y * (row + 1) + 1, at = y * row
    for (let i = 0; i < row; i++) {
      const a = i >= bpp ? out[at + i - bpp] : 0, b = y ? out[at + i - row] : 0, c = y && i >= bpp ? out[at + i - row - bpp] : 0
      let add = 0
      if (f === 1) add = a; else if (f === 2) add = b; else if (f === 3) add = (a + b) >> 1
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c }
      out[at + i] = data[src + i] + add
    }
  }
  return out
}
