/** Dashboard period presets, in days. The first entry matching `DEFAULT_PRESET` is used when nothing is chosen. */
export const RANGE_PRESETS = [
  { key: '7d', label: '7 days', days: 7 },
  { key: '30d', label: '30 days', days: 30 },
  { key: '90d', label: '90 days', days: 90 },
  { key: '365d', label: '12 months', days: 365 },
] as const;
export const DEFAULT_PRESET = '30d';
export const MAX_RANGE_DAYS = 731;

const DAY = 86400000;
const isDay = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export type ResolvedRange = {
  from: Date;
  to: Date;
  /** Preset key, or null when a custom period was chosen. */
  preset: string | null;
  /** Short wording for hints, e.g. "in the last 30 days" or "in this period". */
  phrase: string;
  /** Why the custom dates were ignored, if they were. */
  error: string | null;
  custom: { from: string; to: string } | null;
};

/**
 * Turns the dashboard's search params into a period. A valid custom From/To wins over a
 * preset; invalid custom dates fall back to the default preset with an explanation.
 */
export function resolveRange(sp: { range?: string; from?: string; to?: string }, now = new Date()): ResolvedRange {
  let error: string | null = null;
  if (sp.from || sp.to) {
    if (!isDay(sp.from) || !isDay(sp.to)) error = 'Choose both a start and an end date.';
    else if (sp.from > sp.to) error = 'The start date must be before the end date.';
    else {
      const from = new Date(`${sp.from}T00:00:00`);
      const to = new Date(`${sp.to}T23:59:59.999`);
      if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY) error = 'Choose a period of two years or less.';
      else return { from, to, preset: null, phrase: 'in this period', error: null, custom: { from: sp.from, to: sp.to } };
    }
  }
  const preset = RANGE_PRESETS.find((p) => p.key === sp.range) ?? RANGE_PRESETS.find((p) => p.key === DEFAULT_PRESET)!;
  return {
    from: new Date(now.getTime() - (preset.days - 1) * DAY),
    to: now,
    preset: preset.key,
    phrase: preset.days === 365 ? 'in the last 12 months' : `in the last ${preset.days} days`,
    error,
    custom: null,
  };
}
