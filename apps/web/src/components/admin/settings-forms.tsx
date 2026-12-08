'use client';
import { useState, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { LOCALES } from '@rivala/shared';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import { cn } from '@/lib/cn';
import { useAction } from './use-action';

type Url = string | null;
export type AllSettings = {
  branding: { name: string; slogan: string; logoUrl: Url; faviconUrl: Url; colors: { accent: string; secondary: string } };
  homepage: { banners: { imageUrl: string; alt: string }[]; featuredPlayerId: string | null; featuredVenueIds: string[]; featuredTournamentIds: string[] };
  contact: { email: string | null; phone: string | null; address: string | null };
  socials: { platform: Platform; url: string }[];
  seo: { title: string; description: string };
  maintenance: { enabled: boolean; message: string };
  locales: string[];
  registration: { open: boolean; minAge: number };
  monetization: { storeCommissionPercent: number; tournamentFeePercent: number; premiumProfilesEnabled: boolean; paidSubscriptionsEnabled: boolean };
};
type Option = { id: string; label: string; rivalaId?: string };
export type HomepageOptions = { players: Option[]; venues: Option[]; tournaments: Option[] };

const PLATFORMS = ['instagram', 'facebook', 'x', 'tiktok', 'youtube', 'snapchat', 'telegram'] as const;
type Platform = (typeof PLATFORMS)[number];
const LOCALE_NAMES: Record<string, string> = { en: 'English', ar: 'العربية', ckb: 'کوردی (سۆرانی)', kmr: 'کوردی (بادینی)' };

const blank = (v: string) => (v.trim() === '' ? null : v.trim());

/** One setting = one card with its own Save. The API validates and audits every save. */
function Section<K extends keyof AllSettings>({
  settingKey,
  title,
  description,
  value,
  children,
}: {
  settingKey: K;
  title: string;
  description: string;
  value: AllSettings[K];
  children: (errors: Record<string, string>) => ReactNode;
}) {
  const { run, pending, fieldErrors } = useAction();
  return (
    <Card id={settingKey} className="scroll-mt-24 p-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => apiSend('PUT', `/admin/settings/${settingKey}`, { value }), `${title} saved`);
        }}
      >
        <div className="mb-5">
          <h2 className="font-display text-xl font-bold uppercase tracking-tight">{title}</h2>
          <p className="mt-1 text-xs text-muted">{description}</p>
        </div>
        <div className="space-y-4">{children(fieldErrors)}</div>
        {fieldErrors.value ? (
          <p className="mt-4 text-xs text-danger" role="alert">
            {fieldErrors.value}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end border-t border-line/60 pt-4">
          <Button type="submit" loading={pending}>
            Save {title.toLowerCase()}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
      </span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

function CheckList({ options, selected, onChange, max, empty }: { options: Option[]; selected: string[]; onChange: (ids: string[]) => void; max: number; empty: string }) {
  if (!options.length) return <p className="text-xs text-muted">{empty}</p>;
  return (
    <div className="grid max-h-56 gap-1 overflow-y-auto rounded-md border border-line p-2 sm:grid-cols-2">
      {options.map((o) => {
        const on = selected.includes(o.id);
        return (
          <label key={o.id} className={cn('flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-fg/5', on && 'text-fg')}>
            <input
              type="checkbox"
              className="size-4 accent-[var(--accent)]"
              checked={on}
              disabled={!on && selected.length >= max}
              onChange={() => onChange(on ? selected.filter((i) => i !== o.id) : [...selected, o.id])}
            />
            <span className="truncate">{o.label}</span>
          </label>
        );
      })}
    </div>
  );
}

export function SettingsForms({ initial, options }: { initial: AllSettings; options: HomepageOptions }) {
  const [branding, setBranding] = useState(initial.branding);
  const [homepage, setHomepage] = useState(initial.homepage);
  const [contact, setContact] = useState(initial.contact);
  const [socials, setSocials] = useState(initial.socials);
  const [seo, setSeo] = useState(initial.seo);
  const [maintenance, setMaintenance] = useState(initial.maintenance);
  const [locales, setLocales] = useState(initial.locales);
  const [registration, setRegistration] = useState(initial.registration);
  const [money, setMoney] = useState(initial.monetization);

  return (
    <div className="space-y-6">
      <Section settingKey="branding" title="Branding" description="The name, slogan and images used across the website and in shared links." value={branding}>
        {(err) => (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Platform name" htmlFor="b-name" error={err.name}>
              <Input id="b-name" value={branding.name} maxLength={40} required onChange={(e) => setBranding({ ...branding, name: e.target.value })} />
            </Field>
            <Field label="Slogan" htmlFor="b-slogan" error={err.slogan}>
              <Input id="b-slogan" value={branding.slogan} maxLength={80} onChange={(e) => setBranding({ ...branding, slogan: e.target.value })} />
            </Field>
            <Field label="Logo URL" htmlFor="b-logo" error={err.logoUrl} hint="Leave empty to use the built-in RIVALA mark.">
              <Input id="b-logo" type="url" value={branding.logoUrl ?? ''} onChange={(e) => setBranding({ ...branding, logoUrl: blank(e.target.value) })} />
            </Field>
            <Field label="Favicon URL" htmlFor="b-favicon" error={err.faviconUrl}>
              <Input id="b-favicon" type="url" value={branding.faviconUrl ?? ''} onChange={(e) => setBranding({ ...branding, faviconUrl: blank(e.target.value) })} />
            </Field>
            {(['accent', 'secondary'] as const).map((c) => (
              <Field key={c} label={c === 'accent' ? 'Accent colour' : 'Secondary colour'} htmlFor={`b-${c}`} error={err[`colors.${c}`]}>
                <div className="flex items-center gap-2">
                  <input
                    id={`b-${c}`}
                    type="color"
                    value={branding.colors[c]}
                    onChange={(e) => setBranding({ ...branding, colors: { ...branding.colors, [c]: e.target.value.toUpperCase() } })}
                    className="h-10 w-12 cursor-pointer rounded-md border border-line bg-transparent"
                  />
                  <span className="font-mono text-xs text-muted">{branding.colors[c]}</span>
                </div>
              </Field>
            ))}
          </div>
        )}
      </Section>

      <Section settingKey="homepage" title="Homepage" description="Hero banners and the players, venues and tournaments the homepage puts first." value={homepage}>
        {(err) => (
          <>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Hero banners</legend>
              <p className="mb-3 text-xs text-muted">Up to 8 photos. The hero crossfades between them in this order. Without any, it uses the built-in photo.</p>
              <ul className="space-y-2">
                {homepage.banners.map((b, i) => (
                  <li key={i} className="grid gap-2 rounded-md border border-line p-3 sm:grid-cols-[1fr_1fr_auto]">
                    <Input
                      type="url"
                      required
                      aria-label={`Banner ${i + 1} image URL`}
                      placeholder="https://"
                      value={b.imageUrl}
                      invalid={Boolean(err[`banners.${i}.imageUrl`])}
                      onChange={(e) => setHomepage({ ...homepage, banners: homepage.banners.map((x, j) => (j === i ? { ...x, imageUrl: e.target.value } : x)) })}
                    />
                    <Input
                      aria-label={`Banner ${i + 1} description`}
                      placeholder="What the photo shows"
                      maxLength={160}
                      value={b.alt}
                      onChange={(e) => setHomepage({ ...homepage, banners: homepage.banners.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)) })}
                    />
                    <IconButton label={`Remove banner ${i + 1}`} onClick={() => setHomepage({ ...homepage, banners: homepage.banners.filter((_, j) => j !== i) })}>
                      <Trash2 className="size-4" />
                    </IconButton>
                    {err[`banners.${i}.imageUrl`] ? <p className="text-xs text-danger sm:col-span-3">{err[`banners.${i}.imageUrl`]}</p> : null}
                  </li>
                ))}
              </ul>
              <Button
                variant="secondary"
                size="sm"
                className="mt-2"
                disabled={homepage.banners.length >= 8}
                onClick={() => setHomepage({ ...homepage, banners: [...homepage.banners, { imageUrl: '', alt: '' }] })}
              >
                <Plus className="size-4" aria-hidden /> Add banner
              </Button>
            </fieldset>
            <Field label="Featured player" htmlFor="h-player" hint="Without a choice, the homepage features the top-ranked player.">
              <Select id="h-player" value={homepage.featuredPlayerId ?? ''} onChange={(e) => setHomepage({ ...homepage, featuredPlayerId: e.target.value || null })}>
                <option value="">Top-ranked player (automatic)</option>
                {options.players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} · {p.rivalaId}
                  </option>
                ))}
              </Select>
            </Field>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Featured venues</legend>
              <CheckList max={12} options={options.venues} selected={homepage.featuredVenueIds} empty="No venues yet." onChange={(ids) => setHomepage({ ...homepage, featuredVenueIds: ids })} />
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Tournaments to show first</legend>
              <CheckList
                max={12}
                options={options.tournaments}
                selected={homepage.featuredTournamentIds}
                empty="No upcoming tournaments."
                onChange={(ids) => setHomepage({ ...homepage, featuredTournamentIds: ids })}
              />
            </fieldset>
          </>
        )}
      </Section>

      <Section settingKey="contact" title="Contact" description="Shown in the website footer. Empty fields are hidden." value={contact}>
        {(err) => (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Email" htmlFor="c-email" error={err.email}>
              <Input id="c-email" type="email" value={contact.email ?? ''} onChange={(e) => setContact({ ...contact, email: blank(e.target.value) })} />
            </Field>
            <Field label="Phone" htmlFor="c-phone" error={err.phone}>
              <Input id="c-phone" type="tel" maxLength={30} value={contact.phone ?? ''} onChange={(e) => setContact({ ...contact, phone: blank(e.target.value) })} />
            </Field>
            <Field label="Address" htmlFor="c-address" error={err.address} className="sm:col-span-2">
              <Input id="c-address" maxLength={200} value={contact.address ?? ''} onChange={(e) => setContact({ ...contact, address: blank(e.target.value) })} />
            </Field>
          </div>
        )}
      </Section>

      <Section settingKey="socials" title="Social links" description="Up to 10 links, shown as icons in the footer." value={socials}>
        {(err) => (
          <>
            <ul className="space-y-2">
              {socials.map((s, i) => (
                <li key={i} className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
                  <Select
                    aria-label={`Link ${i + 1} platform`}
                    value={s.platform}
                    onChange={(e) => setSocials(socials.map((x, j) => (j === i ? { ...x, platform: e.target.value as Platform } : x)))}
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p === 'x' ? 'X' : p[0].toUpperCase() + p.slice(1)}
                      </option>
                    ))}
                  </Select>
                  <Input
                    type="url"
                    required
                    aria-label={`Link ${i + 1} URL`}
                    placeholder="https://"
                    value={s.url}
                    invalid={Boolean(err[`${i}.url`])}
                    onChange={(e) => setSocials(socials.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
                  />
                  <IconButton label={`Remove link ${i + 1}`} onClick={() => setSocials(socials.filter((_, j) => j !== i))}>
                    <Trash2 className="size-4" />
                  </IconButton>
                </li>
              ))}
            </ul>
            <Button variant="secondary" size="sm" disabled={socials.length >= 10} onClick={() => setSocials([...socials, { platform: 'instagram', url: '' }])}>
              <Plus className="size-4" aria-hidden /> Add link
            </Button>
          </>
        )}
      </Section>

      <Section settingKey="seo" title="Search & sharing" description="The default title and description search engines and link previews show." value={seo}>
        {(err) => (
          <>
            <Field label={`Title (${seo.title.length}/70)`} htmlFor="s-title" error={err.title}>
              <Input id="s-title" maxLength={70} value={seo.title} onChange={(e) => setSeo({ ...seo, title: e.target.value })} />
            </Field>
            <Field label={`Description (${seo.description.length}/170)`} htmlFor="s-desc" error={err.description}>
              <Textarea id="s-desc" rows={2} maxLength={170} value={seo.description} onChange={(e) => setSeo({ ...seo, description: e.target.value })} />
            </Field>
          </>
        )}
      </Section>

      <Section settingKey="maintenance" title="Maintenance" description="Shows a banner on every page. Sign-in and the admin keep working." value={maintenance}>
        {(err) => (
          <>
            <Toggle label="Maintenance banner" hint="Visitors see the message below at the top of every page." checked={maintenance.enabled} onChange={(enabled) => setMaintenance({ ...maintenance, enabled })} />
            <Field label="Message" htmlFor="m-msg" error={err.message}>
              <Textarea id="m-msg" rows={2} maxLength={300} value={maintenance.message} onChange={(e) => setMaintenance({ ...maintenance, message: e.target.value })} />
            </Field>
          </>
        )}
      </Section>

      <Section settingKey="locales" title="Languages" description="Languages visitors can choose. Keep at least one." value={locales}>
        {() => (
          <div className="grid gap-2 sm:grid-cols-2">
            {LOCALES.map((l) => {
              const on = locales.includes(l);
              return (
                <label key={l} className="flex cursor-pointer items-center gap-3 rounded-md border border-line px-3 py-2.5 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--accent)]"
                    checked={on}
                    disabled={on && locales.length === 1}
                    onChange={() => setLocales(on ? locales.filter((x) => x !== l) : LOCALES.filter((x) => x === l || locales.includes(x)))}
                  />
                  <span lang={l}>{LOCALE_NAMES[l] ?? l}</span>
                  <span className="ms-auto font-mono text-xs text-muted">{l}</span>
                </label>
              );
            })}
          </div>
        )}
      </Section>

      <Section settingKey="registration" title="Registration" description="Who can create an account." value={registration}>
        {(err) => (
          <>
            <Toggle label="Open registration" hint="When off, the sign-up page explains that registration is closed." checked={registration.open} onChange={(open) => setRegistration({ ...registration, open })} />
            <Field label="Minimum age" htmlFor="r-age" error={err.minAge}>
              <Input id="r-age" type="number" min={0} max={99} className="w-28" value={registration.minAge} onChange={(e) => setRegistration({ ...registration, minAge: Number(e.target.value) })} />
            </Field>
          </>
        )}
      </Section>

      <Section settingKey="monetization" title="Monetization" description="Fees and paid features. Stored now; the store and tournament payments use them when those modules launch." value={money}>
        {(err) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Store commission (%)" htmlFor="$-store" error={err.storeCommissionPercent}>
                <Input id="$-store" type="number" min={0} max={100} step={0.5} value={money.storeCommissionPercent} onChange={(e) => setMoney({ ...money, storeCommissionPercent: Number(e.target.value) })} />
              </Field>
              <Field label="Tournament entry fee (%)" htmlFor="$-tour" error={err.tournamentFeePercent}>
                <Input id="$-tour" type="number" min={0} max={100} step={0.5} value={money.tournamentFeePercent} onChange={(e) => setMoney({ ...money, tournamentFeePercent: Number(e.target.value) })} />
              </Field>
            </div>
            <Toggle label="Premium profiles" checked={money.premiumProfilesEnabled} onChange={(v) => setMoney({ ...money, premiumProfilesEnabled: v })} />
            <Toggle label="Paid subscriptions" checked={money.paidSubscriptionsEnabled} onChange={(v) => setMoney({ ...money, paidSubscriptionsEnabled: v })} />
          </>
        )}
      </Section>
    </div>
  );
}
