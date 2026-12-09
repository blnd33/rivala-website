'use client';
import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { apiSend } from '@/lib/api.client';
import { useAction } from './use-action';

const RIVALA_ID = /^RVL-\d{6,}$/i;

/** Adds a player straight to a team, without an invitation; the team's roster limit still applies. */
export function TeamMemberAdd({ team }: { team: { id: string; name: string; sport: string } }) {
  const [open, setOpen] = useState(false);
  const [rivalaId, setRivalaId] = useState('');
  const [touched, setTouched] = useState(false);
  const { run, pending, fieldErrors } = useAction();
  const invalid = touched && !RIVALA_ID.test(rivalaId.trim());

  async function submit() {
    setTouched(true);
    if (!RIVALA_ID.test(rivalaId.trim())) return;
    const done = await run(() => apiSend('POST', `/admin/teams/${team.id}/members`, { rivalaId: rivalaId.trim().toUpperCase() }), `Player added to ${team.name}`);
    if (done) {
      setOpen(false);
      setRivalaId('');
      setTouched(false);
    }
  }

  return (
    <>
      <IconButton label={`Add a player to ${team.name}`} onClick={() => setOpen(true)}>
        <UserPlus className="size-4" />
      </IconButton>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Add a player to ${team.name}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form={`add-${team.id}`} loading={pending}>
              Add player
            </Button>
          </>
        }
      >
        <form
          id={`add-${team.id}`}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="space-y-3"
        >
          <p className="text-sm text-muted">
            The player joins at once, with no invitation and no transfer waiting period. They must play {team.sport} and not be in another {team.sport} team.
          </p>
          <Field label="Rivala ID" htmlFor={`rid-${team.id}`} error={invalid ? 'Enter a Rivala ID such as RVL-000123' : fieldErrors.rivalaId}>
            <Input
              id={`rid-${team.id}`}
              value={rivalaId}
              onChange={(e) => setRivalaId(e.target.value)}
              onBlur={() => setTouched(true)}
              placeholder="RVL-000123"
              autoComplete="off"
              dir="ltr"
              invalid={invalid}
              autoFocus
            />
          </Field>
        </form>
      </Modal>
    </>
  );
}
