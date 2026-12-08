'use client';
import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmDialog, Modal } from '@/components/ui/dialog';
import { Field, Input, Select, Switch } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import { Table, Td, Th } from './ui';
import { useAction } from './use-action';

export type AdminCountry = { id: string; name: string; code: string; enabled: boolean; cityCount: number };
export type AdminCity = { id: string; name: string; slug: string; enabled: boolean; countryId: string; country: string; usage: number };

type Row = { id: string; name: string; enabled: boolean };

/** Shared table + edit dialog for countries and cities: both are a name, a key and an on/off switch. */
function useRowActions(endpoint: string) {
  const toggle = useAction();
  const remove = useAction();
  return {
    toggle,
    remove,
    setEnabled: (r: Row, enabled: boolean) => toggle.run(() => apiSend('PATCH', `${endpoint}/${r.id}`, { enabled }), `${r.name} ${enabled ? 'enabled' : 'disabled'}`),
    destroy: (r: Row) => remove.run(() => apiSend('DELETE', `${endpoint}/${r.id}`), `${r.name} deleted`),
  };
}

export function CountriesManager({ countries }: { countries: AdminCountry[] }) {
  const [editing, setEditing] = useState<AdminCountry | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AdminCountry | null>(null);
  const a = useRowActions('/admin/countries');
  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden /> New country
        </Button>
      </div>
      <Table>
        <thead>
          <tr>
            <Th>Country</Th>
            <Th>ISO code</Th>
            <Th className="text-right">Cities</Th>
            <Th>Enabled</Th>
            <Th className="w-24">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {countries.map((c) => (
            <tr key={c.id}>
              <Td className="font-semibold">{c.name}</Td>
              <Td className="font-mono text-xs">{c.code}</Td>
              <Td className="text-right tabular">{c.cityCount}</Td>
              <Td>
                <Switch checked={c.enabled} disabled={a.toggle.pending} label={`${c.enabled ? 'Disable' : 'Enable'} ${c.name}`} onChange={(v) => a.setEnabled(c, v)} />
              </Td>
              <Td>
                <RowButtons name={c.name} onEdit={() => setEditing(c)} onDelete={() => setDeleting(c)} />
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {editing ? <CountryForm country={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      <DeleteDialog
        row={deleting}
        message="Only a country with no cities, players, teams or venues can be deleted. Disable it to hide it instead."
        loading={a.remove.pending}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await a.destroy(deleting);
          setDeleting(null);
        }}
      />
    </>
  );
}

export function CitiesManager({ cities, countries }: { cities: AdminCity[]; countries: AdminCountry[] }) {
  const [editing, setEditing] = useState<AdminCity | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AdminCity | null>(null);
  const a = useRowActions('/admin/cities');
  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setEditing('new')} disabled={countries.length === 0}>
          <Plus className="size-4" aria-hidden /> New city
        </Button>
      </div>
      <Table>
        <thead>
          <tr>
            <Th>City</Th>
            <Th>Country</Th>
            <Th>Slug</Th>
            <Th className="text-right">Linked records</Th>
            <Th>Enabled</Th>
            <Th className="w-24">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {cities.map((c) => (
            <tr key={c.id}>
              <Td className="font-semibold">{c.name}</Td>
              <Td className="text-muted">{c.country}</Td>
              <Td className="font-mono text-xs">{c.slug}</Td>
              <Td className="text-right tabular">{c.usage}</Td>
              <Td>
                <Switch checked={c.enabled} disabled={a.toggle.pending} label={`${c.enabled ? 'Disable' : 'Enable'} ${c.name}`} onChange={(v) => a.setEnabled(c, v)} />
              </Td>
              <Td>
                <RowButtons name={c.name} onEdit={() => setEditing(c)} onDelete={() => setDeleting(c)} />
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {editing ? <CityForm city={editing === 'new' ? null : editing} countries={countries} onClose={() => setEditing(null)} /> : null}
      <DeleteDialog
        row={deleting}
        message="A city linked to players, teams, venues or tournaments cannot be deleted. Disable it to hide it from sign-up instead."
        loading={a.remove.pending}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await a.destroy(deleting);
          setDeleting(null);
        }}
      />
    </>
  );
}

function RowButtons({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <span className="flex justify-end gap-1">
      <IconButton label={`Edit ${name}`} onClick={onEdit}>
        <Pencil className="size-4" />
      </IconButton>
      <IconButton label={`Delete ${name}`} onClick={onDelete} className="hover:text-danger">
        <Trash2 className="size-4" />
      </IconButton>
    </span>
  );
}

function DeleteDialog({ row, message, loading, onCancel, onConfirm }: { row: Row | null; message: string; loading: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <ConfirmDialog
      open={Boolean(row)}
      title={`Delete ${row?.name ?? ''}?`}
      destructive
      message={message}
      confirmLabel="Delete"
      loading={loading}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

function FormModal({ id, title, submitLabel, pending, onClose, children }: { id: string; title: string; submitLabel: string; pending: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={id} loading={pending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}

function CountryForm({ country, onClose }: { country: AdminCountry | null; onClose: () => void }) {
  const { run, pending, fieldErrors } = useAction();
  return (
    <FormModal id="country-form" title={country ? `Edit ${country.name}` : 'New country'} submitLabel={country ? 'Save' : 'Create country'} pending={pending} onClose={onClose}>
      <form
        id="country-form"
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          const body = { name: f.name, code: f.code.toUpperCase() };
          const done = country
            ? await run(() => apiSend('PATCH', `/admin/countries/${country.id}`, body), `${f.name} saved`)
            : await run(() => apiSend('POST', '/admin/countries', body), `${f.name} added`);
          if (done) onClose();
        }}
      >
        <Field label="Name" htmlFor="country-name" error={fieldErrors.name}>
          <Input id="country-name" name="name" required minLength={2} maxLength={80} defaultValue={country?.name} />
        </Field>
        <Field label="ISO code" htmlFor="country-code" error={fieldErrors.code} hint="Two letters, for example IQ.">
          <Input id="country-code" name="code" required pattern="[A-Za-z]{2}" maxLength={2} className="w-24 font-mono uppercase" defaultValue={country?.code} />
        </Field>
      </form>
    </FormModal>
  );
}

function CityForm({ city, countries, onClose }: { city: AdminCity | null; countries: AdminCountry[]; onClose: () => void }) {
  const { run, pending, fieldErrors } = useAction();
  const [name, setName] = useState(city?.name ?? '');
  const [slug, setSlug] = useState(city?.slug ?? '');
  const [touched, setTouched] = useState(Boolean(city));
  return (
    <FormModal id="city-form" title={city ? `Edit ${city.name}` : 'New city'} submitLabel={city ? 'Save' : 'Create city'} pending={pending} onClose={onClose}>
      <form
        id="city-form"
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          const body = { name, slug, countryId: f.countryId };
          const done = city
            ? await run(() => apiSend('PATCH', `/admin/cities/${city.id}`, body), `${name} saved`)
            : await run(() => apiSend('POST', '/admin/cities', body), `${name} added`);
          if (done) onClose();
        }}
      >
        <Field label="Name" htmlFor="city-name" error={fieldErrors.name}>
          <Input
            id="city-name"
            required
            minLength={2}
            maxLength={80}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!touched) setSlug(e.target.value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''));
            }}
          />
        </Field>
        <Field label="URL slug" htmlFor="city-slug" error={fieldErrors.slug}>
          <Input
            id="city-slug"
            required
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            className="font-mono"
            value={slug}
            onChange={(e) => {
              setTouched(true);
              setSlug(e.target.value);
            }}
          />
        </Field>
        <Field label="Country" htmlFor="city-country" error={fieldErrors.countryId}>
          <Select id="city-country" name="countryId" defaultValue={city?.countryId ?? countries[0]?.id}>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      </form>
    </FormModal>
  );
}
