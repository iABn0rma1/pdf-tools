import { expect, test } from 'vitest'
import { diff, join, paragraphs, table, toLines, type Piece } from './words'
import { fromCsv, letter, number, toCsv } from './sheet'
import { unpredict } from './unpredict'
const p = (text: string, x: number, y: number, w = text.length * 5, size = 10): Piece => ({ text, x, y, w, size, bold: false, italic: false })
test('words on one line are joined with spaces only where there is a gap', () => { expect(join([p('Hel', 0, 0, 15), p('lo', 15, 0, 10), p('you', 30, 0)])).toBe('Hello you') })
test('lines come out top to bottom', () => { expect(toLines([p('b', 0, 20), p('a', 0, 5), p('c', 30, 20.5)]).map((l) => l.text)).toEqual(['a', 'b c']) })
test('a word split over two lines is put back together', () => { expect(paragraphs(toLines([p('a long line exam-', 0, 0, 200), p('ple ends', 0, 12)])).map((x) => x.text)).toEqual(['a long line example ends']) })
test('tables keep empty cells in place', () => { expect(table(toLines([p('Name', 0, 0), p('Sum', 100, 0), p('Tea', 0, 12), p('40', 102, 12), p('5', 103, 24), p('x', 0, 24)]))).toEqual([['Name', 'Sum'], ['Tea', '40'], ['x', '5']]) })
test('diff finds exactly what changed', () => {
  expect(diff('a b c d'.split(' '), 'a x c d e'.split(' '))).toEqual([[0, ['a']], [-1, ['b']], [1, ['x']], [0, ['c', 'd']], [1, ['e']]])
  for (let n = 0; n < 200; n++) { const r = () => Array.from({ length: Math.floor(Math.random() * 12) }, () => 'abc'[Math.floor(Math.random() * 3)]), a = r(), b = r(), d = diff(a, b); expect(d.filter(([k]) => k !== 1).flatMap(([, w]) => w)).toEqual(a); expect(d.filter(([k]) => k !== -1).flatMap(([, w]) => w)).toEqual(b) }
})
test('numbers, codes and dates are told apart', () => { expect(['1,250.00', '(45.00)', '-3.5', '007', '2026-01-05', '1,25', '12345678901234567'].map(number)).toEqual([1250, -45, -3.5, null, null, null, null]) })
test('column letters', () => { expect([0, 25, 26, 701, 702].map(letter)).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA']) })
test('CSV survives quotes, commas and line breaks', () => { const r = [['a"b', 'c,d', 'e\nf'], ['1', '', 'x']]; expect(fromCsv(toCsv(r))).toEqual(r); expect(fromCsv('a;b\n1;2\n')).toEqual([['a', 'b'], ['1', '2']]) })
test('PNG row filters are undone', () => { expect([...unpredict(new Uint8Array([1, 5, 1, 1, 2, 1, 1, 1]), 3, 1)]).toEqual([5, 6, 7, 6, 7, 8]) })
