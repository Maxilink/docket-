'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { createClient } from '@/lib/supabase/client';

/** Adds a case note to the matter's history. */
export default function NoteForm({ matterId }: { matterId: string }) {
  const router = useRouter();
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [pending, start] = useTransition();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setError('');
    const supabase = createClient();
    const { error: err } = await supabase.from('matter_notes').insert({ matter_id: matterId, body: body.trim().slice(0, 4000) });
    if (err) return setError(`Couldn't save the note. ${/relation|does not exist/i.test(err.message) ? 'Run update 010 in Supabase first.' : err.message}`);
    setBody('');
    start(() => router.refresh());
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-2 border-b border-line bg-primary-50/50 px-5 py-4">
      <label className="field" htmlFor="note-body">Add a case note
        <textarea id="note-body" rows={2} className="input bg-white py-2" value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} placeholder="e.g. Spoke with the client about settlement terms; opposing counsel will file a reply by Friday" />
      </label>
      {error && <p role="alert" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">{error}</p>}
      <button className="btn-primary self-end" disabled={pending || !body.trim()}>{pending ? 'Saving…' : 'Save note'}</button>
    </form>
  );
}

/** Deletes one of your own notes (or any note, for partners and admins). */
export function DeleteNote({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="text-xs font-semibold text-muted hover:text-hearing hover:underline"
      disabled={pending}
      onClick={async () => {
        const supabase = createClient();
        await supabase.from('matter_notes').delete().eq('id', id);
        start(() => router.refresh());
      }}
    >
      {pending ? 'Deleting…' : 'Delete'}
    </button>
  );
}
