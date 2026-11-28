export const FIELD_LABELS = {
  startDate: "Start date",
  dueDate: "Expected end",
  endDate: "Actual end",
  effortHours: "Effort (hours)",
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

export function formatDate(isoDate: string | null, locale?: string): string {
  if (!isoDate) return "";
  const date = parseLocalDate(isoDate);
  if (!date) return "";
  return new Intl.DateTimeFormat(locale ?? navigator.language, { dateStyle: "medium" }).format(date);
}

// Date and time for timestamps such as comments and key usage; same locale rule as formatDate.
export function formatDateTime(iso: string | null, locale?: string): string {
  if (!iso) return "";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  return new Intl.DateTimeFormat(locale ?? navigator.language, { dateStyle: "medium", timeStyle: "short" }).format(t);
}
