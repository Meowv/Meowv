export function numbers(text: string, skip: boolean) {
  return text.split('\n').map((line) => {
    if (skip)
      line = line.replace(/\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}|(?:编号|ID|#)\s*[:：]?\s*\d+/gi, ' ');
    return (line.match(/[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)/g) ?? []).map((s) =>
      Number(s.replaceAll(',', '')),
    );
  });
}
