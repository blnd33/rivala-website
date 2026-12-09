'use client';
import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { SPORT_ICON_KEYS, SportIcon } from '@/components/brand/sport-icon';
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmDialog, Modal } from '@/components/ui/dialog';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/field';
import { parseRankingParameters, type RankingMethodKey } from '@rivala/shared';
import { apiSend } from '@/lib/api.client';
import { formatNumber } from '@/lib/format';
import {
  errorUnder,
  formatEvents,
  formatFields,
  formatJson,
  formatStats,
  parseEvents,
  parseFields,
  parseJsonObject,
  parseStats,
  type EventType,
  type RegistrationField,
} from './sport-form-text';
import { Table, Td, Th } from './ui';
import { useAction } from './use-action';

type Ranking = { method: string; parameters: Record<string, unknown>; minMatches: number; countFriendlies: boolean };
export type AdminSport = {
  id: string;
  name: string;
  slug: string;
  type: 'INDIVIDUAL' | 'DOUBLES' | 'TEAM';
  teamSize: number;
  icon: string;
  coverUrl: string | null;
  description: string | null;
  enabled: boolean;
  sortOrder: number;
  rules: { id: string; title: string; body: string }[];
  statDefinitions: { key: string; label: string; unit: string | null }[];
  registrationFields: RegistrationField[];
  eventTypes: EventType[];
  scoringSchema: Record<string, unknown>;
  ranking: Ranking | null;
  counts: { playerSports: number; teams: number; tournaments: number; matches: number };
};

const TYPES = [
  ['INDIVIDUAL', 'Individual'],
  ['DOUBLES', 'Doubles'],
  ['TEAM', 'Team'],
] as const;
const METHODS = [
  ['ELO', 'Elo rating'],
  ['TOURNAMENT_POINTS', 'Tournament points'],
  ['SEASONAL', 'Seasonal points'],
  ['PERFORMANCE', 'Performance score'],
  ['CUSTOM', 'Custom'],
] as const;

export function SportsManager({ sports, activeSeason = null }: { sports: AdminSport[]; activeSeason?: SeasonRef | null }) {
  const [editing, setEditing] = useState<AdminSport | 'new' | null>(null);
  const [removing, setRemoving] = useState<AdminSport | null>(null);
  const toggle = useAction();
  const remove = useAction();

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden /> New sport
        </Button>
      </div>
      <Table>
        <thead>
          <tr>
            <Th>Sport</Th>
            <Th>Format</Th>
            <Th>Ranking</Th>
            <Th className="text-right">Players</Th>
            <Th className="text-right">Matches</Th>
            <Th>Enabled</Th>
            <Th className="w-24">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {sports.map((s) => (
            <tr key={s.id}>
              <Td>
                <span className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-md bg-accent/12 text-accent-text">
                    <SportIcon icon={s.icon} />
                  </span>
                  <span>
                    <span className="block font-semibold">{s.name}</span>
                    <span className="block text-xs text-muted">/{s.slug}</span>
                  </span>
                </span>
              </Td>
              <Td className="text-muted">
                {TYPES.find((t) => t[0] === s.type)?.[1]} · {s.teamSize} a side
              </Td>
              <Td>{s.ranking ? <Badge tone="away">{METHODS.find((m) => m[0] === s.ranking?.method)?.[1] ?? s.ranking.method}</Badge> : <span className="text-muted">—</span>}</Td>
              <Td className="text-right tabular">{formatNumber(s.counts.playerSports, 'en')}</Td>
              <Td className="text-right tabular">{formatNumber(s.counts.matches, 'en')}</Td>
              <Td>
                <Switch
                  checked={s.enabled}
                  label={`${s.enabled ? 'Disable' : 'Enable'} ${s.name}`}
                  disabled={toggle.pending}
                  onChange={(enabled) =>
                    toggle.run(() => apiSend('PATCH', `/admin/sports/${s.id}/status`, { enabled }), `${s.name} ${enabled ? 'enabled' : 'disabled'}`)
                  }
                />
              </Td>
              <Td>
                <span className="flex justify-end gap-1">
                  <IconButton label={`Edit ${s.name}`} onClick={() => setEditing(s)}>
                    <Pencil className="size-4" />
                  </IconButton>
                  <IconButton label={`Remove ${s.name}`} onClick={() => setRemoving(s)} className="hover:text-danger">
                    <Trash2 className="size-4" />
                  </IconButton>
                </span>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>

      {editing ? (
        <SportForm key={editing === 'new' ? 'new' : editing.id} sport={editing === 'new' ? null : editing} activeSeason={activeSeason} onClose={() => setEditing(null)} />
      ) : null}
      <ConfirmDialog
        open={Boolean(removing)}
        title={`Remove ${removing?.name ?? 'sport'}?`}
        destructive
        message="It disappears from the website and the admin. Its matches and rankings stay in the database for history."
        confirmLabel="Remove sport"
        loading={remove.pending}
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing) await remove.run(() => apiSend('DELETE', `/admin/sports/${removing.id}`), `${removing.name} removed`);
          setRemoving(null);
        }}
      />
    </>
  );
}

function slugify(v: string) {
  return v
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Starting parameters for a newly chosen ranking method. */
export function defaultParameters(method: string): Record<string, unknown> {
  switch (method) {
    case 'ELO':
      return { initial: 1200, kFactor: 32, provisionalKFactor: 48 };
    case 'PERFORMANCE':
      return { initial: 1200, kFactor: 32, provisionalKFactor: 48, rackMarginWeight: 0.1 };
    case 'SEASONAL':
      return { win: 3, draw: 1, loss: 0 };
    case 'TOURNAMENT_POINTS':
      return { initial: 1000, perWin: 10, perLoss: 0 };
    default:
      return {};
  }
}

/** The ranking engine's own check, run before saving so a bad value is named next to the box. */
export function rankingParameterError(method: string, parameters: Record<string, unknown>): string | null {
  const parsed = parseRankingParameters(method as RankingMethodKey, parameters);
  if (parsed.success) return null;
  return parsed.error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ');
}

type SeasonRef = { id: string; name: string };

function SportForm({ sport, activeSeason, onClose }: { sport: AdminSport | null; activeSeason: SeasonRef | null; onClose: () => void }) {
  const { run, pending, fieldErrors: apiErrors } = useAction();
  const rebuild = useAction();
  // A changed rule on a sport with a running season: wait for the admin to say how it applies.
  const [choosing, setChoosing] = useState<Record<string, unknown> | null>(null);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const fieldErrors = { ...apiErrors, ...localErrors };
  const [name, setName] = useState(sport?.name ?? '');
  const [slug, setSlug] = useState(sport?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(Boolean(sport));
  const [icon, setIcon] = useState(sport?.icon ?? SPORT_ICON_KEYS[0]);
  const [enabled, setEnabled] = useState(sport?.enabled ?? true);
  const [friendlies, setFriendlies] = useState(sport?.ranking?.countFriendlies ?? false);

  async function submit(form: HTMLFormElement) {
    const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    // JSON boxes are checked here so a typo is pointed out before anything is sent.
    const json: Record<string, Record<string, unknown>> = {};
    const errors: Record<string, string> = {};
    for (const [name, errorKey] of [['scoring', 'scoringSchema'], ['parameters', 'ranking.parameters']] as const) {
      try {
        json[name] = parseJsonObject(f[name]);
      } catch (e) {
        errors[errorKey] = (e as Error).message;
      }
    }
    setLocalErrors(errors);
    if (Object.keys(errors).length) return;

    const methodChanged = sport?.ranking?.method !== f.method;
    const paramsUntouched = f.parameters.trim() === formatJson(sport?.ranking?.parameters).trim();
    const ranking = {
      method: f.method,
      // A new method starts from its own defaults unless the admin typed parameters for it.
      parameters: methodChanged && paramsUntouched ? defaultParameters(f.method) : json.parameters,
      minMatches: Number(f.minMatches),
      countFriendlies: friendlies,
    };
    const parameterError = rankingParameterError(ranking.method, ranking.parameters);
    if (parameterError) {
      setLocalErrors({ 'ranking.parameters': parameterError });
      return;
    }
    const unchanged =
      sport?.ranking &&
      !methodChanged &&
      sport.ranking.minMatches === ranking.minMatches &&
      sport.ranking.countFriendlies === ranking.countFriendlies &&
      JSON.stringify(sport.ranking.parameters) === JSON.stringify(ranking.parameters);
    const body = {
      name,
      slug,
      type: f.type,
      teamSize: Number(f.teamSize),
      icon,
      coverUrl: f.coverUrl.trim(),
      description: f.description.trim() || undefined,
      rules: f.rules,
      sortOrder: Number(f.sortOrder) || 0,
      enabled,
      // Saving an unchanged ranking would start a new rule version for no reason.
      ...(unchanged ? {} : { ranking }),
      scoringSchema: json.scoring,
      statDefinitions: parseStats(f.stats),
      eventTypes: parseEvents(f.events),
      registrationFields: parseFields(f.fields),
    };
    if (sport?.ranking && !unchanged && activeSeason) {
      setChoosing(body);
      return;
    }
    await save(body, false);
  }

  async function save(body: Record<string, unknown>, recompute: boolean) {
    const done = sport
      ? await run(() => apiSend('PUT', `/admin/sports/${sport.id}`, body), `${name} saved`)
      : await run(() => apiSend('POST', '/admin/sports', body), `${name} created`);
    if (done && recompute && sport && activeSeason) {
      await rebuild.run(
        () => apiSend('POST', '/admin/rankings/recompute', { sportId: sport.id, seasonId: activeSeason.id, reason: `Ranking rule changed for ${name}` }),
        `${name} rankings for ${activeSeason.name} recomputed`,
      );
    }
    setChoosing(null);
    if (done) onClose();
  }

  return (
    <>
    <Modal
      open
      onClose={onClose}
      title={sport ? `Edit ${sport.name}` : 'New sport'}
      className="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="sport-form" loading={pending}>
            {sport ? 'Save sport' : 'Create sport'}
          </Button>
        </>
      }
    >
      <form
        id="sport-form"
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <Field label="Name" htmlFor="sport-name" error={fieldErrors.name}>
          <Input
            id="sport-name"
            value={name}
            required
            minLength={2}
            maxLength={60}
            onChange={(e) => {
              setName(e.target.value);
              if (!slugTouched) setSlug(slugify(e.target.value));
            }}
          />
        </Field>
        <Field label="URL slug" htmlFor="sport-slug" error={fieldErrors.slug}>
          <Input
            id="sport-slug"
            value={slug}
            required
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            className="font-mono"
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value);
            }}
          />
        </Field>
        <Field label="Format" htmlFor="sport-type" error={fieldErrors.type}>
          <Select id="sport-type" name="type" defaultValue={sport?.type ?? 'INDIVIDUAL'}>
            {TYPES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Players per side" htmlFor="sport-size" error={fieldErrors.teamSize}>
          <Input id="sport-size" name="teamSize" type="number" min={1} max={30} defaultValue={sport?.teamSize ?? 1} required />
        </Field>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-sm font-medium">Icon</legend>
          <div className="flex flex-wrap gap-2">
            {SPORT_ICON_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={icon === k}
                aria-label={k}
                onClick={() => setIcon(k)}
                className={`grid size-10 place-items-center rounded-md border transition-colors ${icon === k ? 'border-accent bg-accent/12 text-accent-text' : 'border-line text-muted hover:text-fg'}`}
              >
                <SportIcon icon={k} />
              </button>
            ))}
          </div>
        </fieldset>
        <Field label="Cover image URL" htmlFor="sport-cover" error={fieldErrors.coverUrl} className="sm:col-span-2">
          <Input id="sport-cover" name="coverUrl" type="url" defaultValue={sport?.coverUrl ?? ''} placeholder="https://" />
        </Field>
        <Field label="Description" htmlFor="sport-description" error={fieldErrors.description} className="sm:col-span-2">
          <Textarea id="sport-description" name="description" rows={2} maxLength={2000} defaultValue={sport?.description ?? ''} />
        </Field>
        <Field label="Rules" htmlFor="sport-rules" error={fieldErrors.rules} className="sm:col-span-2">
          <Textarea id="sport-rules" name="rules" rows={4} maxLength={20000} defaultValue={sport?.rules.map((r) => r.body).join('\n\n') ?? ''} />
        </Field>
        <Field label="Ranking method" htmlFor="sport-method" error={fieldErrors['ranking.method']}>
          <Select id="sport-method" name="method" defaultValue={sport?.ranking?.method ?? 'ELO'}>
            {METHODS.map(([v, l]) => (
              <option key={v} value={v} disabled={v === 'CUSTOM' && sport?.ranking?.method !== 'CUSTOM'}>
                {v === 'CUSTOM' ? `${l} (not available yet)` : l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Matches before ranked" htmlFor="sport-min" error={fieldErrors['ranking.minMatches']}>
          <Input id="sport-min" name="minMatches" type="number" min={0} defaultValue={sport?.ranking?.minMatches ?? 5} />
        </Field>
        <Field
          label="Ranking parameters (JSON)"
          htmlFor="sport-parameters"
          hint='Settings for the method, e.g. { "initial": 1200, "kFactor": 32 }. Leave empty for the defaults.'
          error={errorUnder(fieldErrors, 'ranking.parameters')}
          className="sm:col-span-2"
        >
          <Textarea id="sport-parameters" name="parameters" rows={3} className="font-mono text-xs" spellCheck={false} onChange={() => setLocalErrors({})} defaultValue={formatJson(sport?.ranking?.parameters)} />
        </Field>
        <Field
          label="Scoring (JSON)"
          htmlFor="sport-scoring"
          hint='How a result is counted, e.g. { "unit": "sets", "bestOf": 3 } or { "unit": "goals", "allowDraw": true }.'
          error={errorUnder(fieldErrors, 'scoringSchema')}
          className="sm:col-span-2"
        >
          <Textarea id="sport-scoring" name="scoring" rows={3} className="font-mono text-xs" spellCheck={false} onChange={() => setLocalErrors({})} defaultValue={formatJson(sport?.scoringSchema)} />
        </Field>
        <Field
          label="Tracked stats"
          htmlFor="sport-stats"
          hint="One per line: key | Label | unit. For example: goals | Goals"
          error={errorUnder(fieldErrors, 'statDefinitions')}
          className="sm:col-span-2"
        >
          <Textarea id="sport-stats" name="stats" rows={3} className="font-mono text-xs" spellCheck={false} defaultValue={formatStats(sport?.statDefinitions ?? [])} />
        </Field>
        <Field
          label="Match events"
          htmlFor="sport-events"
          hint="What scorers can record during a match. One per line: key | Label. For example: yellow_card | Yellow card"
          error={errorUnder(fieldErrors, 'eventTypes')}
          className="sm:col-span-2"
        >
          <Textarea id="sport-events" name="events" rows={3} className="font-mono text-xs" spellCheck={false} defaultValue={formatEvents(sport?.eventTypes ?? [])} />
        </Field>
        <Field
          label="Registration questions"
          htmlFor="sport-fields"
          hint="Asked when a player joins this sport. One per line: key | Question | TEXT, NUMBER or SELECT | options, for SELECT | required. For example: hand | Playing hand | SELECT | Left, Right | required"
          error={errorUnder(fieldErrors, 'registrationFields')}
          className="sm:col-span-2"
        >
          <Textarea id="sport-fields" name="fields" rows={3} className="font-mono text-xs" spellCheck={false} defaultValue={formatFields(sport?.registrationFields ?? [])} />
        </Field>
        <Field label="Display order" htmlFor="sport-order">
          <Input id="sport-order" name="sortOrder" type="number" defaultValue={sport?.sortOrder ?? 0} />
        </Field>
        <div className="flex flex-col justify-end gap-3 pb-1">
          <label className="flex items-center justify-between gap-3 text-sm">
            Friendlies count towards ranking
            <Switch checked={friendlies} onChange={setFriendlies} label="Friendlies count towards ranking" />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm">
            Shown on the website
            <Switch checked={enabled} onChange={setEnabled} label="Shown on the website" />
          </label>
        </div>
      </form>
    </Modal>
      {choosing && activeSeason ? (
        <Modal
          open
          onClose={() => setChoosing(null)}
          title="How should the new rule apply?"
          footer={
            <>
              <Button variant="ghost" onClick={() => setChoosing(null)}>
                Back
              </Button>
              <Button variant="outline" loading={pending && !rebuild.pending} onClick={() => void save(choosing, false)}>
                Apply from now on
              </Button>
              <Button loading={rebuild.pending} onClick={() => void save(choosing, true)}>
                Recompute {activeSeason.name}
              </Button>
            </>
          }
        >
          <div className="space-y-3 text-sm text-muted">
            <p>
              <strong className="text-fg">Apply from now on:</strong> results already approved keep the points they gave. Only matches approved after saving use the new rule.
            </p>
            <p>
              <strong className="text-fg">Recompute {activeSeason.name}:</strong> every {sport?.name ?? name} ranking in {activeSeason.name} is rebuilt by replaying the season&rsquo;s results under the new rule. Positions may change; nobody is notified.
            </p>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
