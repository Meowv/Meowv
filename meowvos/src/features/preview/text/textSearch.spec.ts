import { expect, it } from 'vitest';
import { searchSegments } from './textSearch';
function matches(pages: string[], query: string) {
  const scan = searchSegments(pages, query);
  for (;;) {
    const result = scan.next();
    if (result.done) return result.value;
  }
}
it.each([
  { pages: ['a', 'b', '', 'c', 'abc'], query: 'abc', expected: [0, 3] },
  { pages: ['aaa', 'aa', 'aa'], query: 'aa', expected: [0, 2, 4] },
  { pages: ['🙂结', '尾🙂', '结尾'], query: '🙂结尾', expected: [0, 4] },
  { pages: ['abc', 'de-cde'], query: 'cde', expected: [2, 6] },
  { pages: ['aa', 'aa'], query: '', expected: [] },
])(
  'keeps literal, non-overlapping offsets across segments: $query',
  ({ pages, query, expected }) => {
    expect(matches(pages, query)).toEqual(expected);
  },
);
it('stops scanning after the overflow marker', () => {
  expect(matches(['x'.repeat(20000)], 'x')).toHaveLength(10001);
});
