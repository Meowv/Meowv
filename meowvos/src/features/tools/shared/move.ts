export function move<T>(pages: T[], from: number, to: number) {
  const list = [...pages];
  if (from >= 0 && from < list.length && to >= 0 && to < list.length)
    list.splice(to, 0, ...list.splice(from, 1));
  return list;
}
