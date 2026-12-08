/**
 * M4a measurement data (spec §1.2–1.3, §2.1): sets are read straight from Supabase under RLS and
 * written through the database functions, which check the catalogue, ranges and owner. Files are
 * uploaded to the private bucket and opened through the Worker (/api/file?s=).
 */
import { ApiError } from './api'
import type { SetKind, Values } from './measureCatalogue'
import { supabase } from './supabase'

export interface MeasurementSet {
  id: string
  owner_id: string
  taken_by: string | null
  set_kind: SetKind
  label: string
  source: 'typed' | 'upload' | 'tape' | 'camera'
  height_cm: number | null
  values: Values
  notes: string
  file_id: string | null
  created_at: string
  updated_at: string
}

export interface Share {
  measurement_id: string
  tailor_id: string
  revoked_at: string | null
  seen_values: Values
  seen_height: number | null
  seen_at: string
}

const fail = (error: { message?: string } | null) => {
  if (!error) return
  const m = error.message ?? ''
  if (/too many sets/.test(m)) throw new ApiError('too_many_sets')
  if (/out of range/.test(m)) throw new ApiError('out_of_range')
  if (/no values/.test(m)) throw new ApiError('no_values')
  if (/too many messages/.test(m)) throw new ApiError('rate')
  if (/counterpart deleted/.test(m)) throw new ApiError('counterpart_deleted')
  throw new ApiError('server_error')
}

const COLUMNS = 'id, owner_id, taken_by, set_kind, label, source, height_cm, values, notes, file_id, created_at, updated_at'

type Row = Omit<MeasurementSet, 'height_cm'> & { height_cm: string | number | null }
const toSet = (r: Row): MeasurementSet => ({
  ...r,
  height_cm: r.height_cm === null ? null : Number(r.height_cm),
  values: Object.fromEntries(Object.entries(r.values ?? {}).map(([k, v]) => [k, Number(v)])),
})

/** The caller's own sets, newest first. */
export async function fetchMySets(me: string): Promise<MeasurementSet[]> {
  const { data, error } = await supabase.from('measurements').select(COLUMNS).eq('owner_id', me).order('created_at', { ascending: false })
  fail(error)
  return ((data ?? []) as unknown as Row[]).map(toSet)
}

/** Sets by id that the caller may read (own, or shared with them now). Missing ones are left out. */
export async function fetchSets(ids: string[]): Promise<MeasurementSet[]> {
  if (ids.length === 0) return []
  const { data, error } = await supabase.from('measurements').select(COLUMNS).in('id', ids)
  fail(error)
  return ((data ?? []) as unknown as Row[]).map(toSet)
}

/**
 * The sets a tailor sees in a client's file (§1.5): an in-app client's sets shared with them or taken
 * by them, and the sets of the walk-in records behind the file. RLS decides what comes back.
 */
export async function fetchClientSets(ownerId: string | null, walkIns: string[]): Promise<MeasurementSet[]> {
  const ids = walkIns.filter((x) => /^[0-9a-f-]{36}$/i.test(x))
  const parts = [ownerId && /^[0-9a-f-]{36}$/i.test(ownerId) ? `owner_id.eq.${ownerId}` : '', ids.length ? `walk_in_id.in.(${ids.join(',')})` : '']
    .filter(Boolean)
    .join(',')
  if (!parts) return []
  const { data, error } = await supabase.from('measurements').select(COLUMNS).or(parts).order('created_at', { ascending: false })
  fail(error)
  return ((data ?? []) as unknown as Row[]).map(toSet)
}

/** Shares of the given sets that the caller may read (the owner sees all; a tailor sees theirs). */
export async function fetchShares(ids: string[]): Promise<Share[]> {
  if (ids.length === 0) return []
  const { data, error } = await supabase
    .from('measurement_shares')
    .select('measurement_id, tailor_id, revoked_at, seen_values, seen_height, seen_at')
    .in('measurement_id', ids)
  fail(error)
  return ((data ?? []) as Share[]).map((s) => ({
    ...s,
    seen_height: s.seen_height === null ? null : Number(s.seen_height),
    seen_values: Object.fromEntries(Object.entries(s.seen_values ?? {}).map(([k, v]) => [k, Number(v)])),
  }))
}

export async function saveSet(s: { id?: string | null; label: string; height: number | null; values: Values; notes: string; fileId?: string | null }): Promise<string> {
  const { data, error } = await supabase.rpc('save_measurement', {
    p_id: s.id ?? null,
    p_label: s.label,
    p_height: s.height,
    p_values: s.values,
    p_notes: s.notes,
    p_file: s.fileId ?? null,
  })
  fail(error)
  return data as string
}

const call = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args)
  fail(error)
  return data as unknown
}

export const deleteSet = (id: string) => call('delete_measurement', { p_id: id }).then(() => undefined)
export const sendSet = (conversationId: string, setId: string) =>
  call('send_measurement', { p_conversation: conversationId, p_measurement: setId }).then((id) => id as string)
export const stopSharing = (setId: string, tailorId: string) =>
  call('stop_sharing', { p_measurement: setId, p_tailor: tailorId }).then(() => undefined)
export const markSeen = (setId: string) => call('seen_measurement', { p_measurement: setId }).then(() => undefined)

const fileUrls = new Map<string, Promise<{ url: string; type: string }>>()
/** A set's file as a local object URL with its type, fetched once with the person's session. */
export function setFileUrl(setId: string, accessToken: string): Promise<{ url: string; type: string }> {
  let p = fileUrls.get(setId)
  if (!p) {
    p = fetch(`/api/file?s=${encodeURIComponent(setId)}`, { headers: { authorization: `Bearer ${accessToken}` } })
      .then(async (res) => {
        if (!res.ok) throw new ApiError(res.status === 404 ? 'file_gone' : 'server_error')
        const blob = await res.blob()
        return { url: URL.createObjectURL(blob), type: blob.type }
      })
      .catch((e) => {
        fileUrls.delete(setId)
        throw e instanceof ApiError ? e : new ApiError('network')
      })
    fileUrls.set(setId, p)
  }
  return p
}

/** Live: a set changed or a share was opened or withdrawn (RLS decides what reaches the person). */
export function onMeasurementChanges(handler: () => void): () => void {
  const channel = supabase
    .channel('meas-' + Math.random().toString(36).slice(2))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'measurements' }, handler)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'measurement_shares' }, handler)
    .subscribe()
  return () => {
    void supabase.removeChannel(channel)
  }
}
