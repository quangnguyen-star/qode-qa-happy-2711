export const FIELD_LABELS = {
  startDate: "Start date",
  dueDate: "Expected end",
  endDate: "Actual end",
  effortHours: "Planned effort (h)",
} as const;

// Parses YYYY-MM-DD as a local calendar date so the day never shifts with the timezone.
function parseLocalDate(isoDate: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  const valid = date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d;
  return valid ? date : null;
}

// Builds a formatter that never throws: a locale the runtime rejects (RangeError) falls back to the
// runtime default and then to en-US, and a rejected option set (such as an unknown zone) to defaults.
export function safeDateFormat(
  options: Intl.DateTimeFormatOptions,
  locale?: string | null,
): Intl.DateTimeFormat {
  const requested = locale ?? (typeof navigator === "undefined" ? undefined : navigator.language);
  for (const candidate of [requested || undefined, undefined, "en-US"]) {
    try {
      return new Intl.DateTimeFormat(candidate, options);
    } catch {
      continue;
    }
  }
  return new Intl.DateTimeFormat("en-US");
}

export function browserTimeZone(): string | undefined {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

export function formatDate(isoDate: string | null, locale?: string): string {
  if (!isoDate) return "";
  const date = parseLocalDate(isoDate);
  if (!date) return "";
  return safeDateFormat({ dateStyle: "medium" }, locale).format(date);
}

// Date and time for timestamps such as comments and key usage; same locale rule as formatDate.
export function formatDateTime(iso: string | null, locale?: string): string {
  if (!iso) return "";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  return safeDateFormat({ dateStyle: "medium", timeStyle: "short" }, locale).format(t);
}
