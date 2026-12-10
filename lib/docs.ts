/** Columns the app reads for a case document. Shared by server pages and the Documents panel. */
export const DOC_COLUMNS =
  'id, name, mime_type, size_bytes, storage_path, uploaded_by, created_at, summary, summary_status, summary_error, summarized_at, event_id';
/** The same, with version numbers (needs update 010). */
export const DOC_COLUMNS_V = `${DOC_COLUMNS}, version, version_of`;

type Sb = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** A matter's documents, with versions when update 010 is installed and without them otherwise. */
export async function loadMatterDocs(supabase: Sb, matterId: string) {
  const first = await supabase.from('documents').select(DOC_COLUMNS_V).eq('matter_id', matterId).order('created_at', { ascending: false });
  if (!first.error) return { data: first.data as unknown[], error: null as string | null, versions: true };
  const second = await supabase.from('documents').select(DOC_COLUMNS).eq('matter_id', matterId).order('created_at', { ascending: false });
  return { data: (second.data ?? []) as unknown[], error: second.error ? (second.error.message as string) : null, versions: false };
}
