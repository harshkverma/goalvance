import type { Period } from "../types/models";

/** YYYY-MM-DD for a Date in a given IANA timezone (defaults to device timezone). */
export function localDateString(d: Date = new Date(), timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Parses YYYY-MM-DD as a UTC-midnight Date so arithmetic is timezone-free. */
export function parseISODate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

export function toISODate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISODate(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}

/** Start date (YYYY-MM-DD) of the period containing `iso`. Weeks start on Monday (ISO), matching the DB. */
export function periodStart(iso: string, period: Period): string {
  const d = parseISODate(iso);
  if (period === "daily") return iso;
  if (period === "weekly") {
    const dow = (d.getUTCDay() + 6) % 7; // Mon=0
    d.setUTCDate(d.getUTCDate() - dow);
    return toISODate(d);
  }
  return `${iso.slice(0, 7)}-01`;
}

export function periodEnd(iso: string, period: Period): string {
  const start = periodStart(iso, period);
  if (period === "daily") return start;
  if (period === "weekly") return addDays(start, 6);
  const d = parseISODate(start);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return toISODate(d);
}

export const periodNoun: Record<Period, [string, string]> = {
  daily: ["day", "days"],
  weekly: ["week", "weeks"],
  monthly: ["month", "months"],
};

export function plural(n: number, period: Period): string {
  const [one, many] = periodNoun[period];
  return `${n} ${n === 1 ? one : many}`;
}

/** Integer index of the period containing `iso`; consecutive periods differ by 1. Mirrors SQL period_index(). */
export function periodIndex(iso: string, period: Period): number {
  const days = daysBetween("2000-01-03", iso); // 2000-01-03 is a Monday
  if (period === "daily") return days;
  if (period === "weekly") return Math.floor(days / 7);
  return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));
}
