/** Locale-aware formatting. Digits stay Latin in every locale so scores and ranks read the same everywhere. */
const numberingSystem = 'latn';

function tag(locale: string) {
  // Intl has no data for Badini; Sorani formatting rules are the closest match.
  return locale === 'kmr' ? 'ckb' : locale;
}

export function formatNumber(value: number, locale: string, options: Intl.NumberFormatOptions = {}) {
  return new Intl.NumberFormat(tag(locale), { numberingSystem, ...options }).format(value);
}

export function formatDate(
  value: string | Date,
  locale: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
) {
  return new Intl.DateTimeFormat(tag(locale), { numberingSystem, timeZone: 'Asia/Baghdad', ...options }).format(new Date(value));
}

export function formatDateTime(value: string | Date, locale: string) {
  return formatDate(value, locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** Swap the width parameter of an Unsplash URL so one stored URL serves every size. */
export function sizedImage(url: string, width: number) {
  try {
    const u = new URL(url);
    if (u.hostname !== 'images.unsplash.com') return url;
    u.searchParams.set('w', String(width));
    u.searchParams.delete('h');
    return u.toString();
  } catch {
    return url;
  }
}
