const DAY = 86_400_000;

export function datePickerValue(date: Date): string {
  return date.toISOString().split('T')[0] ?? '';
}

export function parsePickerDate(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return undefined;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && datePickerValue(date) === value ? date : undefined;
}

export function pickerDate(year: number, month: number, day = 1): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

export function pickerMonthDays(year: number, month: number): Date[] {
  const first = pickerDate(year, month);
  const leading = (first.getUTCDay() + 6) % 7;
  const length = Math.ceil((leading + pickerDate(year, month + 1, 0).getUTCDate()) / 7) * 7;
  return Array.from({ length }, (_, index) => new Date(first.getTime() + (index - leading) * DAY));
}

export function movePickerDay(date: Date, offset: number): Date {
  return new Date(date.getTime() + offset * DAY);
}
