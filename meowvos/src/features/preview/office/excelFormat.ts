// 只处理可确定的内置格式，保留自定义格式及高精度数字的缓存原文。
export function excelValue(raw: string, format: number, epoch1904: boolean) {
  if (!raw || !format || !Number.isFinite(Number(raw)) || raw.replace(/\D/g, '').length > 15)
    return raw;
  const n = Number(raw);
  if (format === 14 || format === 22) {
    if (n < 0 || n > 2958465) return raw;
    const days = Math.floor(n);
    const epoch = epoch1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
    const date = new Date(epoch + (days - (!epoch1904 && days > 60 ? 1 : 0)) * 86400000);
    if (date.getUTCFullYear() > 9999) return raw;
    const day = !epoch1904 && days === 60 ? '1900-02-29' : date.toISOString().slice(0, 10);
    const minutes = Math.floor((n - days) * 1440 + 1e-7);
    return format === 14
      ? day
      : day +
          ' ' +
          String(Math.floor(minutes / 60)).padStart(2, '0') +
          ':' +
          String(minutes % 60).padStart(2, '0');
  }
  if (![1, 2, 3, 4, 9, 10].includes(format)) return raw;
  const decimals = format % 2 === 0 ? 2 : 0;
  return n.toLocaleString('en-US', {
    style: format >= 9 ? 'percent' : 'decimal',
    useGrouping: format === 3 || format === 4,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
