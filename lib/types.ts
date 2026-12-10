export type Role = 'admin' | 'partner' | 'associate' | 'clerk';
export type EventType = 'hearing' | 'filing' | 'client' | 'internal' | 'other';
export type Outcome = 'adjourned' | 'reserved' | 'judgment' | 'struck_out' | 'settled' | 'held' | 'other';

export interface Firm {
  id: string;
  name: string;
  join_code: string;
}

export interface Profile {
  id: string;
  firm_id: string | null;
  full_name: string;
  phone: string | null;
  role: Role;
  status?: 'active' | 'pending';
  requested_at?: string | null;
}

export interface Matter {
  id: string;
  firm_id: string;
  title: string;
  suit_number: string | null;
  court: string | null;
  courtroom: string | null;
  judge: string | null;
  client_name: string | null;
  client_phone: string | null;
  client_email?: string | null;
  opposing_counsel: string | null;
  lead_lawyer_id: string | null;
  status: 'active' | 'closed';
  description: string | null;
  practice_area?: PracticeArea | null;
  created_at: string;
}

export type PracticeArea = 'litigation' | 'corporate' | 'property' | 'probate' | 'family' | 'criminal' | 'employment' | 'other';

export interface Task {
  id: string;
  matter_id: string | null;
  title: string;
  notes: string | null;
  assignee_id: string | null;
  due_on: string | null;
  priority: 'low' | 'normal' | 'high';
  done: boolean;
  done_by: string | null;
  done_at: string | null;
  created_by: string | null;
  created_at: string;
  matter?: { id: string; title: string; suit_number: string | null } | null;
}

export interface Charge {
  id: string;
  matter_id: string;
  kind: 'fee' | 'expense';
  description: string;
  amount_kobo: number;
  charged_on: string;
  invoice_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Invoice {
  id: string;
  matter_id: string;
  number: string;
  bill_to: string | null;
  issued_on: string;
  due_on: string | null;
  status: 'unpaid' | 'paid' | 'void';
  paid_on: string | null;
  notes: string | null;
  total_kobo: number;
  created_by: string | null;
  created_at: string;
  matter?: { id: string; title: string; suit_number: string | null; client_name: string | null } | null;
}

export interface DiaryEvent {
  id: string;
  firm_id: string;
  matter_id: string | null;
  type: EventType;
  /** What an "Other" event is, in the user's words. */
  type_label?: string | null;
  title: string;
  starts_at: string;
  purpose: string | null;
  court: string | null;
  courtroom: string | null;
  lawyer_id: string | null;
  notes: string | null;
  remind_day: boolean;
  remind_hour: boolean;
  remind_client: boolean;
  outcome: Outcome | null;
  outcome_note: string | null;
  outcome_recorded_at: string | null;
  next_event_id: string | null;
  created_at: string;
  matter?: Pick<Matter, 'id' | 'title' | 'suit_number' | 'client_name' | 'client_phone' | 'client_email'> | null;
}

export interface ActionResult {
  error?: string;
  id?: string;
}
