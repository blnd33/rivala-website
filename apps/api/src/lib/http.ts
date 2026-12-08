import type { PageMeta } from '@rivala/shared';

export function ok<T>(data: T, meta?: PageMeta) {
  return meta ? { data, meta } : { data };
}

export function paged<T>(items: T[], total: number, page: { page: number; pageSize: number }) {
  return { data: items, meta: { page: page.page, pageSize: page.pageSize, total } };
}

export function skipTake(page: { page: number; pageSize: number }) {
  return { skip: (page.page - 1) * page.pageSize, take: page.pageSize };
}

export function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula injection, then quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
