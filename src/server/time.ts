const DEFAULT_SCHOOL_TIMEZONE = process.env.SCHOOL_TIMEZONE?.trim() || 'Asia/Kolkata';

export function resolveSchoolTimeZone(lat?: number | null, lng?: number | null): string {
  if (process.env.SCHOOL_TIMEZONE?.trim()) {
    return process.env.SCHOOL_TIMEZONE.trim();
  }
  if (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    // India geographic bounding box
    if (lat >= 6 && lat <= 38 && lng >= 68 && lng <= 98) {
      return 'Asia/Kolkata';
    }
  }
  return DEFAULT_SCHOOL_TIMEZONE;
}

export function formatSchoolTime(
  dateInput: Date | string | number = new Date(),
  timeZone: string = DEFAULT_SCHOOL_TIMEZONE
): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return formatSchoolTime(new Date(), timeZone);
  }
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: DEFAULT_SCHOOL_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(date);
  }
}

export function formatSchoolDate(
  dateInput: Date | string | number = new Date(),
  timeZone: string = DEFAULT_SCHOOL_TIMEZONE
): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return formatSchoolDate(new Date(), timeZone);
  }
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatSchoolDateTime(
  dateInput: Date | string | number = new Date(),
  timeZone: string = DEFAULT_SCHOOL_TIMEZONE
): string {
  return `${formatSchoolDate(dateInput, timeZone)} ${formatSchoolTime(dateInput, timeZone)}`;
}
