/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: { absolute: 'Security and privacy · C-Diary' },
  description: 'How C-Diary keeps each law firm’s matters, documents and client details private.',
};

const PAGE_CSS = `
.sp{font-family:Geist,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
.sp-title{font-family:Nunito,system-ui,sans-serif;font-weight:800;text-wrap:balance}
.sp-hero{background:radial-gradient(1000px 420px at 50% -10%,#5B1BB8 0%,transparent 70%),linear-gradient(180deg,#2E0562 0%,#3A0A7E 100%)}
`;

const SECTIONS: { title: string; icon: string; points: string[] }[] = [
  {
    title: 'Your firm’s data is yours alone',
    icon: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
    points: [
      'Every matter, date, document, note, task and invoice belongs to one firm. The database itself refuses to show it to anyone outside that firm, so a mistake in a screen can’t leak it.',
      'New staff see nothing until the firm’s admin approves them.',
      'Each role gets only what it needs. Clerks can’t message clients, archive or see fees. Only partners and admins see the activity log and reports.',
    ],
  },
  {
    title: 'Encrypted in transit and at rest',
    icon: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
    points: [
      'All traffic between your device and C-Diary is encrypted with HTTPS.',
      'Data and uploaded documents are encrypted at rest by our database and storage provider.',
      'Documents are never public. Each one opens through a private link that expires after an hour.',
    ],
  },
  {
    title: 'A record of every change',
    icon: 'M12 8v4l3 2M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
    points: [
      'The activity log records who added, changed, archived or messaged what, and when.',
      'Matters and dates are archived, not deleted, so they can be restored. Only an admin can delete permanently, and only from the archive.',
      'Invoices keep a fixed copy of what was billed. A mistaken invoice is voided, never rewritten, and its number is never reused.',
    ],
  },
  {
    title: 'Payments and AI',
    icon: 'M3 6h18v12H3zM3 10h18M7 15h3',
    points: [
      'Subscriptions are paid through Paystack. C-Diary never sees or stores card details.',
      'AI summaries and brief drafts only run when someone in your firm clicks the button. The document goes to Anthropic, the maker of Claude, through its commercial API. Anthropic does not use content sent this way to train its models.',
      'The AI is told never to invent case law. Authorities it can’t verify are left as marked gaps for counsel to fill.',
    ],
  },
  {
    title: 'You can always take your data with you',
    icon: 'M12 3v12M7 10l5 5 5-5M5 21h14',
    points: [
      'Export your matters, cause lists, deadlines, tasks and invoices to Excel at any time.',
      'Print or save any matter as a PDF case report.',
      'If you leave C-Diary, your firm’s admin can export everything first.',
    ],
  },
];

export default function SecurityPage() {
  return (
    <div className="sp min-h-screen bg-[#FBF9FE] text-ink">
      <style>{PAGE_CSS}</style>
      <section className="sp-hero text-white">
        <header className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5" aria-label="C-Diary home">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-white">
              <img src="/brand/c-diary-mark.png" alt="" width={30} height={30} className="h-[24px] w-auto" />
            </span>
            <span className="sp-title text-xl text-white">C-Diary</span>
          </Link>
          <Link href="/login" className="rounded-full border border-white/35 px-5 py-2 text-sm font-semibold hover:bg-white/10">Sign in</Link>
        </header>
        <div className="mx-auto max-w-5xl px-4 pb-16 pt-10 sm:px-8">
          <h1 className="sp-title max-w-3xl text-4xl leading-tight sm:text-5xl">Security and privacy</h1>
          <p className="mt-4 max-w-2xl text-lg text-white/80">
            Law firms trust C-Diary with privileged matters and client details. This page says plainly how that information is protected.
          </p>
        </div>
      </section>

      <main className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-14 sm:px-8">
        {SECTIONS.map((s) => (
          <section key={s.title} className="grid gap-4 rounded-2xl border border-primary-100 bg-white p-6 sm:grid-cols-[56px_minmax(0,1fr)] sm:p-8">
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-primary text-accent" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={s.icon} /></svg>
            </span>
            <div>
              <h2 className="sp-title text-2xl text-ink">{s.title}</h2>
              <ul className="mt-3 space-y-2.5 leading-relaxed text-muted">
                {s.points.map((p) => (
                  <li key={p} className="flex gap-3">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))}
        <p className="pt-4 text-center text-sm text-muted">
          <Link href="/" className="font-semibold text-primary hover:underline">Back to C-Diary</Link>
        </p>
      </main>
    </div>
  );
}
