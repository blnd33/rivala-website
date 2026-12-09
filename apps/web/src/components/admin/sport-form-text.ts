/**
 * The sports editor edits its lists as plain text, one item per line with `|` between parts,
 * so admins can paste and reorder quickly. These functions convert both ways.
 */

export type StatDefinition = { key: string; label: string; unit?: string | null };
export type EventType = { key: string; label: string };
export type RegistrationField = { key: string; label: string; type: 'TEXT' | 'SELECT' | 'NUMBER'; options: string[]; required: boolean };

const FIELD_TYPES = ['TEXT', 'SELECT', 'NUMBER'] as const;

function lines(text: string) {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.split('|').map((p) => p.trim()));
}

/** `key | Label | unit` */
export function parseStats(text: string): StatDefinition[] {
  return lines(text).map(([key, label, unit]) => ({ key, label: label || key, ...(unit ? { unit } : {}) }));
}
export function formatStats(list: StatDefinition[]) {
  return list.map((d) => [d.key, d.label, d.unit].filter(Boolean).join(' | ')).join('\n');
}

/** `key | Label` */
export function parseEvents(text: string): EventType[] {
  return lines(text).map(([key, label]) => ({ key, label: label || key }));
}
export function formatEvents(list: EventType[]) {
  return list.map((e) => `${e.key} | ${e.label}`).join('\n');
}

/**
 * `key | Question | TEXT, NUMBER or SELECT | option, option | required`
 * The options part is only for SELECT; `required` may follow the type directly otherwise.
 */
export function parseFields(text: string): RegistrationField[] {
  return lines(text).map(([key, label, rawType, fourth, fifth]) => {
    const upper = (rawType ?? '').toUpperCase();
    const type = (FIELD_TYPES as readonly string[]).includes(upper) ? (upper as RegistrationField['type']) : 'TEXT';
    const isRequired = (s?: string) => s?.toLowerCase() === 'required';
    const optionsPart = type === 'SELECT' ? fourth : undefined;
    return {
      key,
      label: label || key,
      type,
      options: optionsPart ? optionsPart.split(',').map((o) => o.trim()).filter(Boolean) : [],
      required: isRequired(fifth) || (type !== 'SELECT' && isRequired(fourth)),
    };
  });
}
export function formatFields(list: RegistrationField[]) {
  return list
    .map((f) => {
      const parts = [f.key, f.label, f.type];
      if (f.type === 'SELECT') parts.push(f.options.join(', '));
      if (f.required) parts.push('required');
      return parts.join(' | ');
    })
    .join('\n');
}

/** Parses a JSON object typed by an admin. Empty means `{}`. Throws with a readable message. */
export function parseJsonObject(text: string): Record<string, unknown> {
  if (!text.trim()) return {};
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error('This is not valid JSON. Check for missing quotes or commas.');
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Enter a JSON object, wrapped in { }.');
  }
  return value as Record<string, unknown>;
}

export function formatJson(value: unknown) {
  return value && typeof value === 'object' && Object.keys(value).length ? JSON.stringify(value, null, 2) : '';
}

/** First API error under a field path, e.g. `registrationFields` also matches `registrationFields.0.options`. */
export function errorUnder(errors: Record<string, string>, prefix: string) {
  const key = Object.keys(errors).find((k) => k === prefix || k.startsWith(`${prefix}.`));
  return key ? errors[key] : undefined;
}
