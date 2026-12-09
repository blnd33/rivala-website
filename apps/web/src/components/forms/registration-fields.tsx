'use client';
import { useMemo, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { buildRegistrationDetailsSchema, type RegistrationFieldDef } from '@rivala/shared';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { ApiError } from '@/lib/api-error';
import { useApiError } from '@/lib/use-api-error';

export type Answers = Record<string, string | number>;

/** Answers as form strings, so every control is controlled from the first render. */
function toValues(fields: RegistrationFieldDef[], answers: Answers) {
  return Object.fromEntries(fields.map((f) => [f.key, answers[f.key] === undefined ? '' : String(answers[f.key])]));
}

/**
 * The questions a sport asks when a player joins it (position, preferred hand…), built from the
 * sport's own field list. TEXT is a text box, SELECT offers exactly the sport's options, NUMBER
 * a number box. Saving is blocked until every required field has an answer; the API's own
 * field errors are shown under the field they belong to.
 */
export function RegistrationFields({
  idPrefix,
  fields,
  initial = {},
  submitLabel,
  onSubmit,
}: {
  idPrefix: string;
  fields: RegistrationFieldDef[];
  initial?: Answers;
  submitLabel: string;
  onSubmit: (answers: Answers) => Promise<void>;
}) {
  const t = useTranslations('sports');
  const toast = useToast();
  const apiError = useApiError();
  const [values, setValues] = useState(() => toValues(fields, initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const schema = useMemo(() => buildRegistrationDetailsSchema(fields), [fields]);
  const missing = fields.some((f) => f.required && !values[f.key]?.trim());

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      const out: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '');
        const field = fields.find((f) => f.key === key);
        if (field) out[key] ??= field.type === 'NUMBER' ? t('numberError', { label: field.label }) : t('requiredError', { label: field.label });
      }
      setErrors(out);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await onSubmit(parsed.data as Answers);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'VALIDATION_ERROR') setErrors(err.fieldErrors());
      else toast.error(apiError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {fields.length === 0 ? <p className="text-sm text-muted">{t('noQuestions')}</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => {
          const id = `${idPrefix}-${f.key}`;
          const label = f.required ? `${f.label} *` : f.label;
          const common = {
            id,
            name: f.key,
            value: values[f.key] ?? '',
            required: f.required,
            invalid: Boolean(errors[f.key]),
          };
          const set = (v: string) => setValues((cur) => ({ ...cur, [f.key]: v }));
          return (
            <Field key={f.key} label={label} htmlFor={id} error={errors[f.key]} hint={f.required ? undefined : t('optional')}>
              {f.type === 'SELECT' ? (
                <Select {...common} onChange={(e) => set(e.target.value)}>
                  <option value="">{t('choose')}</option>
                  {f.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input
                  {...common}
                  type={f.type === 'NUMBER' ? 'number' : 'text'}
                  inputMode={f.type === 'NUMBER' ? 'decimal' : undefined}
                  maxLength={f.type === 'TEXT' ? 120 : undefined}
                  onChange={(e) => set(e.target.value)}
                />
              )}
            </Field>
          );
        })}
      </div>
      <Button type="submit" loading={saving} disabled={missing}>
        {submitLabel}
      </Button>
    </form>
  );
}
