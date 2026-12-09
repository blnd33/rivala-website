'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import type { AdminPlayer } from './admin-types';
import { useAction } from './use-action';

/** Fixes a player's public text (name, headline, bio) and takes down an image that breaks the rules. */
export function PlayerEditor({ player }: { player: AdminPlayer }) {
  const save = useAction();
  const images = useAction();
  const [removing, setRemoving] = useState<'avatar' | 'cover' | null>(null);

  async function submit(form: HTMLFormElement) {
    const f = Object.fromEntries(new FormData(form)) as Record<string, string>;
    await save.run(
      () => apiSend('PATCH', `/admin/players/${player.id}`, { fullName: f.fullName.trim(), headline: f.headline.trim() || null, bio: f.bio.trim() || null }),
      'Player saved',
    );
  }

  return (
    <div className="space-y-6">
      <form
        className="space-y-4 rounded-lg border border-line bg-surface p-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <h2 className="font-display text-xl font-bold uppercase">Public profile</h2>
        <Field label="Full name" htmlFor="p-name" error={save.fieldErrors.fullName}>
          <Input id="p-name" name="fullName" required minLength={2} maxLength={80} defaultValue={player.fullName} invalid={Boolean(save.fieldErrors.fullName)} />
        </Field>
        <Field label="Headline" htmlFor="p-headline" error={save.fieldErrors.headline} hint="Up to 80 characters. Leave empty to remove.">
          <Input id="p-headline" name="headline" maxLength={80} defaultValue={player.headline ?? ''} />
        </Field>
        <Field label="Bio" htmlFor="p-bio" error={save.fieldErrors.bio} hint="Up to 500 characters.">
          <Textarea id="p-bio" name="bio" rows={4} maxLength={500} defaultValue={player.bio ?? ''} />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={save.pending}>
            Save changes
          </Button>
        </div>
      </form>

      <div className="rounded-lg border border-line bg-surface p-5">
        <h2 className="font-display text-xl font-bold uppercase">Images</h2>
        <p className="mt-1 text-sm text-muted">Removing an image deletes the file. The player can upload a new one.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="outline" disabled={!player.avatarUrl} onClick={() => setRemoving('avatar')}>
            {player.avatarUrl ? 'Remove profile photo' : 'No profile photo'}
          </Button>
          <Button variant="outline" disabled={!player.coverUrl} onClick={() => setRemoving('cover')}>
            {player.coverUrl ? 'Remove cover image' : 'No cover image'}
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={removing !== null}
        title={removing === 'avatar' ? 'Remove profile photo?' : 'Remove cover image?'}
        message={`The image is deleted from ${player.fullName}'s profile and from storage. This is recorded in the audit log.`}
        confirmLabel="Remove image"
        destructive
        loading={images.pending}
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          const kind = removing;
          if (kind) await images.run(() => apiSend('DELETE', `/admin/players/${player.id}/${kind}`), kind === 'avatar' ? 'Profile photo removed' : 'Cover image removed');
          setRemoving(null);
        }}
      />
    </div>
  );
}
