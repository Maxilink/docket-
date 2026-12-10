import type { EventType, Outcome, PracticeArea, Role } from './types';

export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || 'C-Diary';

export const EVENT_TYPES: Record<EventType, { label: string; text: string; bg: string; border: string; dot: string }> = {
  hearing: { label: 'Court hearing', text: 'text-hearing', bg: 'bg-hearing-soft', border: 'border-hearing', dot: 'bg-hearing' },
  filing: { label: 'Filing deadline', text: 'text-filing', bg: 'bg-filing-soft', border: 'border-filing', dot: 'bg-filing' },
  client: { label: 'Client meeting', text: 'text-client', bg: 'bg-client-soft', border: 'border-client', dot: 'bg-client' },
  internal: { label: 'Internal meeting', text: 'text-internal', bg: 'bg-internal-soft', border: 'border-internal', dot: 'bg-internal' },
  other: { label: 'Other', text: 'text-primary-600', bg: 'bg-primary-50', border: 'border-primary-400', dot: 'bg-primary-400' },
};

/** The name to show for an event's type: an "Other" event shows what the user typed. */
export function typeName(e: { type: EventType; type_label?: string | null }) {
  return e.type === 'other' && e.type_label ? e.type_label : EVENT_TYPES[e.type].label;
}

export const OUTCOMES: { value: Outcome; label: string; needsDate: boolean }[] = [
  { value: 'adjourned', label: 'Adjourned', needsDate: true },
  { value: 'reserved', label: 'Ruling or judgment reserved', needsDate: true },
  { value: 'judgment', label: 'Judgment delivered', needsDate: false },
  { value: 'struck_out', label: 'Struck out', needsDate: false },
  { value: 'settled', label: 'Settled out of court', needsDate: false },
  { value: 'held', label: 'Held (meeting or filing done)', needsDate: false },
  { value: 'other', label: 'Other', needsDate: false },
];

export const OUTCOME_LABEL: Record<Outcome, string> = Object.fromEntries(OUTCOMES.map((o) => [o.value, o.label])) as Record<Outcome, string>;

export const PURPOSES = [
  'Mention',
  'Hearing',
  'Continuation of hearing',
  'Cross-examination',
  'Defence',
  'Adoption of final written addresses',
  'Ruling',
  'Judgment',
  'Hearing of motion',
  'Report of settlement',
];

export const ROLES: { value: Role; label: string; note: string }[] = [
  { value: 'admin', label: 'Admin', note: 'Everything, including staff and roles' },
  { value: 'partner', label: 'Partner', note: 'Everything except managing staff. Can archive and restore, and see the activity log' },
  { value: 'associate', label: 'Associate', note: 'Add and edit matters and events, and text clients' },
  { value: 'clerk', label: 'Clerk', note: 'Add and edit matters and events. Cannot text clients or archive' },
];

/** Archive and restore matters and events, see the archive and the activity log. */
export const canArchive = (role: Role | undefined | null) => role === 'admin' || role === 'partner';
/** Only admins delete permanently, and only from the archive. */
export const canDeleteForever = (role: Role | undefined | null) => role === 'admin';
/** Clerks can't send free-text messages to clients. */
export const canTextClients = (role: Role | undefined | null) => role === 'admin' || role === 'partner' || role === 'associate';

export const PRACTICE_AREAS: { value: PracticeArea; label: string }[] = [
  { value: 'litigation', label: 'Litigation' },
  { value: 'corporate', label: 'Corporate and commercial' },
  { value: 'property', label: 'Property and real estate' },
  { value: 'probate', label: 'Probate and estates' },
  { value: 'family', label: 'Family' },
  { value: 'criminal', label: 'Criminal' },
  { value: 'employment', label: 'Employment and labour' },
  { value: 'other', label: 'Other' },
];
export const practiceLabel = (v: string | null | undefined) => PRACTICE_AREAS.find((p) => p.value === v)?.label ?? 'Litigation';

/** Fees, expenses and invoices are for counsel only. */
export const canBill = (role: Role | undefined | null) => role === 'admin' || role === 'partner' || role === 'associate';
/** Reports are for the people who run the firm. */
export const canSeeReports = (role: Role | undefined | null) => role === 'admin' || role === 'partner';

export const PRIORITY: Record<'low' | 'normal' | 'high', { label: string; cls: string }> = {
  high: { label: 'High', cls: 'bg-hearing-soft text-hearing' },
  normal: { label: 'Normal', cls: 'bg-primary-100 text-primary' },
  low: { label: 'Low', cls: 'bg-line text-muted' },
};

export const INVOICE_STATUS: Record<'unpaid' | 'paid' | 'void', { label: string; cls: string }> = {
  unpaid: { label: 'Unpaid', cls: 'bg-filing-soft text-filing' },
  paid: { label: 'Paid', cls: 'bg-accent-soft text-accent-ink' },
  void: { label: 'Void', cls: 'bg-line text-muted' },
};
