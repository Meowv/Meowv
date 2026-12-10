export type DateKey = `${number}-${string}-${string}`;
export type CalendarDayStatus = 'dayoff' | 'workday';
export type HolidaySourceId = 'lanceliao' | 'muhac';
export type CalendarCoverage = 'complete' | 'partial' | 'unavailable';

export interface HolidayPeriod {
  id: string;
  title: string;
  startDate: DateKey;
  endDate: DateKey;
  compDays: DateKey[];
  source: HolidaySourceId;
  announcementUrl?: string;
}

export interface HolidaySnapshot {
  source: HolidaySourceId;
  events: HolidayEvent[];
  coverage: Record<number, CalendarCoverage>;
  fetchedAt: number;
  updatedAt: string | null;
}

export interface HolidayRepositoryState {
  snapshots: HolidaySnapshot[];
  loading: boolean;
  errors: Partial<Record<HolidaySourceId, string>>;
}

export interface ResolvedHolidayData {
  events: HolidayEvent[];
  coverage: Record<number, CalendarCoverage>;
  sourcesByYear: Partial<Record<number, HolidaySourceId>>;
}

export interface HolidayEvent {
  id: string;
  uid?: string;
  title: string;
  date: DateKey;
  endDate?: DateKey;
  allDay: boolean;
  source: HolidaySourceId;
  description?: string;
  type: CalendarDayStatus;
  period?: HolidayPeriod;
}
