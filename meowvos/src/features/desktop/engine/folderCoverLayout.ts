const MIN_ICON_SIZE = 36;
const MAX_ICON_SIZE = 58;

export function getFolderCoverLayout(width: number, height: number, linkCount: number) {
  const shortSide = Math.min(width, height);
  const padding = Math.min(12, Math.max(4, Math.round(shortSide * 0.075)));
  const gap = Math.min(9, Math.max(4, Math.round(shortSide * 0.065)));
  const innerWidth = Math.max(1, width - padding * 2);
  const innerHeight = Math.max(1, height - padding * 2);
  if (linkCount === 4) {
    const size = Math.max(1, Math.floor((Math.min(innerWidth, innerHeight) - gap) / 2));
    return { count: 4, cols: 2, rows: 2, gap, padding, size: Math.min(MAX_ICON_SIZE, size) };
  }
  const maxCols = Math.max(1, Math.floor((innerWidth + gap) / (MIN_ICON_SIZE + gap)));
  const maxRows = Math.max(1, Math.floor((innerHeight + gap) / (MIN_ICON_SIZE + gap)));
  const count = Math.min(linkCount, maxCols * maxRows);
  let best = { cols: 1, rows: 1, size: Math.min(innerWidth, innerHeight), empty: 0 };
  if (count > 0) {
    best.size = 0;
    for (let cols = 1; cols <= Math.min(maxCols, count); cols++) {
      const rows = Math.ceil(count / cols);
      if (rows > maxRows) continue;
      const size = Math.min((innerWidth + gap) / cols - gap, (innerHeight + gap) / rows - gap);
      const empty = cols * rows - count;
      if (size > best.size || (size === best.size && empty < best.empty))
        best = { cols, rows, size, empty };
    }
  }
  return {
    count,
    cols: best.cols,
    rows: best.rows,
    gap,
    padding,
    size: Math.min(MAX_ICON_SIZE, Math.floor(best.size)),
  };
}
