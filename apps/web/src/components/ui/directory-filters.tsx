import { useTranslations } from 'next-intl';
import { Search } from 'lucide-react';
import { Button } from './button';
import { Input, Select } from './field';

type Option = { value: string; label: string };

/** A plain GET form, so filtering works without JavaScript and every result page has a URL. */
export function DirectoryFilters({
  action,
  q,
  sport,
  city,
  sports,
  cities,
  searchLabel,
}: {
  action: string;
  q?: string;
  sport?: string;
  city?: string;
  sports: Option[];
  cities: Option[];
  searchLabel: string;
}) {
  const t = useTranslations('directory');
  return (
    <form action={action} method="get" role="search" className="mb-8 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input name="q" defaultValue={q} placeholder={searchLabel} aria-label={searchLabel} className="ps-9" />
      </div>
      <Select name="sport" defaultValue={sport ?? ''} aria-label={t('sport')} className="sm:w-44">
        <option value="">{t('allSports')}</option>
        {sports.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </Select>
      <Select name="city" defaultValue={city ?? ''} aria-label={t('city')} className="sm:w-40">
        <option value="">{t('allCities')}</option>
        {cities.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </Select>
      <Button type="submit" className="h-11">
        {t('apply')}
      </Button>
    </form>
  );
}

/** Builds a directory URL from its current filters, dropping empty ones. */
export function directoryHref(path: string, params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '' && !(k === 'page' && v === 1)) qs.set(k, String(v));
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}
