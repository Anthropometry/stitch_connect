/**
 * M4b clients and orders data (spec §1.4–1.8, §2.1): read straight from Supabase under RLS or through
 * the database functions, which carry every check. The summary runs in the Worker
 * (/api/orders/summarise). The client reads orders only through client_orders().
 */
import { api, ApiError } from './api'
import type { Values } from './measureCatalogue'
import { supabase } from './supabase'

export type Status = 'new' | 'sewing' | 'ready' | 'delivered' | 'cancelled'
export const STATUSES: Status[] = ['new', 'sewing', 'ready', 'delivered', 'cancelled']
/** The four steps the client's tracker shows. */
export const STEPS: Status[] = ['new', 'sewing', 'ready', 'delivered']
export const isOpen = (s: Status) => s !== 'delivered' && s !== 'cancelled'

export const DETAIL_KEYS = ['what', 'occasion', 'fabric', 'colours', 'style', 'size', 'budget'] as const
export type DetailKey = (typeof DETAIL_KEYS)[number]
export interface Details extends Partial<Record<DetailKey, string>> {
  notes?: string
  asked?: string[]
}

export interface ClientRow {
  kind: 'app' | 'walk'
  id: string
  name: string
  avatar_key: string | null
  tone: string
  gender_set: 'female' | 'male'
  chat_language: 'en' | 'fr' | null
  /** Walk-ins: the number the tailor typed. In-app clients: only a linked walk-in's number. */
  phone: string | null
  minor: boolean
  parent_name: string | null
  parent_phone: string | null
  conversation_id: string | null
  since: string
  last_at: string
  piece_id: string | null
  /** The walk-in records behind this row (a linked client may have several). */
  walk_ins: string[]
  invited_at: string | null
  sets: number
}

export interface Order {
  id: string
  tailor_id: string
  client_id: string | null
  walk_in_id: string | null
  status: Status
  deadline: string | null
  price_agreed: number | null
  deposit_paid: number | null
  currency: string
  details: Details
  edited: string[]
  engine: 'ai' | 'rules' | null
  summarised_at: string | null
  shown_to_client: boolean
  created_at: string
  updated_at: string
}

/** What the client sees of an order (owner, Q5). */
export interface ClientOrder {
  id: string
  tailor_id: string
  status: Status
  what: string
  deadline: string | null
  price_agreed: number | null
  deposit_paid: number | null
  currency: string
  created_at: string
  updated_at: string
}

export interface Fitting {
  id: string
  order_id: string
  on_date: string
  body: string
}

export interface Reference {
  order_id: string
  piece_id: string | null
  message_id: string | null
}

export interface Invite {
  id: string
  tailor_id: string
  workshop: string
  avatar_key: string | null
  tone: string
  created_at: string
}

const fail = (error: { message?: string } | null) => {
  if (!error) return
  const m = error.message ?? ''
  if (/too many walk-ins|too many orders|too many invites/.test(m)) throw new ApiError('rate')
  if (/too many references/.test(m)) throw new ApiError('too_many_references')
  if (/too many fittings/.test(m)) throw new ApiError('too_many_fittings')
  if (/too many sets/.test(m)) throw new ApiError('too_many_sets')
  if (/out of range/.test(m)) throw new ApiError('out_of_range')
  if (/no values/.test(m)) throw new ApiError('no_values')
  if (/bad amount/.test(m)) throw new ApiError('bad_amount')
  if (/bad deadline/.test(m)) throw new ApiError('bad_deadline')
  if (/order started/.test(m)) throw new ApiError('order_started')
  if (/photo not available|piece not available/.test(m)) throw new ApiError('file_gone')
  throw new ApiError('server_error')
}

const call = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args)
  fail(error)
  return data as unknown
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

// ---------- tailor: clients ----------

export async function fetchClients(): Promise<ClientRow[]> {
  return ((await call('my_clients', {})) as ClientRow[] | null) ?? []
}

export const addWalkIn = (w: {
  name: string
  phone: string | null
  gender: 'female' | 'male'
  minor: boolean
  parentName: string | null
  parentPhone: string | null
  consentVersion: string
}) =>
  call('add_walk_in', {
    p_name: w.name,
    p_phone: w.phone,
    p_gender: w.gender,
    p_minor: w.minor,
    p_parent_name: w.parentName,
    p_parent_phone: w.parentPhone,
    p_consent_version: w.consentVersion,
  }).then((id) => id as string)

export const inviteWalkIn = (id: string) => call('invite_walk_in', { p_walk_in: id }).then(() => undefined)

export async function fetchNote(client: { kind: 'app' | 'walk'; id: string }): Promise<string> {
  const { data, error } = await supabase
    .from('client_notes')
    .select('body')
    .eq(client.kind === 'app' ? 'client_id' : 'walk_in_id', client.id)
    .limit(1)
  fail(error)
  return (data?.[0] as { body: string } | undefined)?.body ?? ''
}

export const saveNote = (client: { kind: 'app' | 'walk'; id: string }, body: string) =>
  call('save_client_note', {
    p_client: client.kind === 'app' ? client.id : null,
    p_walk_in: client.kind === 'walk' ? client.id : null,
    p_body: body,
  }).then(() => undefined)

/** A set the tailor takes for a client or walk-in (p_id edits one they took). */
export const saveClientSet = (s: {
  id?: string | null
  client?: { kind: 'app' | 'walk'; id: string }
  label: string
  height: number | null
  values: Values
  notes: string
  fileId?: string | null
}) =>
  call('save_client_measurement', {
    p_id: s.id ?? null,
    p_client: s.client?.kind === 'app' ? s.client.id : null,
    p_walk_in: s.client?.kind === 'walk' ? s.client.id : null,
    p_label: s.label,
    p_height: s.height,
    p_values: s.values,
    p_notes: s.notes,
    p_file: s.fileId ?? null,
  }).then((id) => id as string)

// ---------- tailor: orders ----------

const ORDER_COLUMNS =
  'id, tailor_id, client_id, walk_in_id, status, deadline, price_agreed, deposit_paid, currency, details, edited, engine, summarised_at, shown_to_client, created_at, updated_at'

const toOrder = (r: Order): Order => ({ ...r, price_agreed: num(r.price_agreed), deposit_paid: num(r.deposit_paid), details: r.details ?? {} })

/** The tailor's orders, newest first (RLS: own only). */
export async function fetchOrders(): Promise<Order[]> {
  const { data, error } = await supabase.from('orders').select(ORDER_COLUMNS).order('created_at', { ascending: false }).limit(2000)
  fail(error)
  return ((data ?? []) as Order[]).map(toOrder)
}

export async function fetchFittings(orderIds: string[]): Promise<Fitting[]> {
  if (orderIds.length === 0) return []
  const { data, error } = await supabase.from('order_fittings').select('id, order_id, on_date, body').in('order_id', orderIds).order('on_date')
  fail(error)
  return (data ?? []) as Fitting[]
}

export async function fetchRefs(orderIds: string[]): Promise<Reference[]> {
  if (orderIds.length === 0) return []
  return ((await call('order_refs', { p_orders: orderIds })) as Reference[] | null) ?? []
}

/** Saved from the order form (owner, 2026-12-08): what the tailor saves there is kept by later summaries. */
export const createOrder = (
  client: { kind: 'app' | 'walk'; id: string },
  o: { details: Details; deadline: string | null; price?: number | null; deposit?: number | null },
) =>
  call('create_order', {
    p_client: client.kind === 'app' ? client.id : null,
    p_walk_in: client.kind === 'walk' ? client.id : null,
    p_details: o.details,
    p_deadline: o.deadline,
    p_price: o.price ?? null,
    p_deposit: o.deposit ?? null,
  }).then((id) => id as string)

/** Only at the first step ("To do"); after that the database refuses and the tailor cancels instead. */
export const deleteOrder = (id: string) => call('delete_order', { p_order: id }).then(() => undefined)

export const updateOrder = (id: string, o: { details: Details; deadline: string | null; price: number | null; deposit: number | null }) =>
  call('update_order', { p_order: id, p_details: o.details, p_deadline: o.deadline, p_price: o.price, p_deposit: o.deposit }).then(
    () => undefined,
  )

export const setOrderStatus = (id: string, status: Status) => call('set_order_status', { p_order: id, p_status: status }).then(() => undefined)
export const addFitting = (order: string, date: string, body: string) =>
  call('add_fitting', { p_order: order, p_date: date, p_body: body }).then(() => undefined)
export const deleteFitting = (id: string) => call('delete_fitting', { p_id: id }).then(() => undefined)
export const setReference = (order: string, ref: { piece?: string; message?: string }, on: boolean) =>
  call('set_order_reference', { p_order: order, p_piece: ref.piece ?? null, p_message: ref.message ?? null, p_on: on }).then(() => undefined)
export const dismissNudge = (conversation: string) => call('dismiss_nudge', { p_conversation: conversation }).then(() => undefined)

/** When the tailor last said "Not an order" in this conversation, or null. */
export async function nudgeDismissedAt(conversation: string): Promise<string | null> {
  const { data, error } = await supabase.from('order_nudges').select('dismissed_at').eq('conversation_id', conversation).limit(1)
  fail(error)
  return (data?.[0] as { dismissed_at: string } | undefined)?.dismissed_at ?? null
}

const summarising = new Map<string, Promise<boolean>>()

/**
 * Fills the order from the client's recent messages, when there is anything new (owner, Q2).
 * One run per order at a time: the file can open twice in a row (seen in the browser test), and
 * each run is a model call counted against the tailor's daily allowance.
 */
export function summariseOrder(id: string, accessToken: string): Promise<boolean> {
  const running = summarising.get(id)
  if (running) return running
  const run = api<{ updated: boolean }>('orders/summarise', { order: id }, accessToken)
    .then((r) => r.updated)
    .finally(() => summarising.delete(id))
  summarising.set(id, run)
  return run
}

// ---------- client ----------

export async function clientOrders(): Promise<ClientOrder[]> {
  const rows = ((await call('client_orders', {})) as ClientOrder[] | null) ?? []
  return rows.map((r) => ({ ...r, price_agreed: num(r.price_agreed), deposit_paid: num(r.deposit_paid) }))
}

export async function myInvites(): Promise<Invite[]> {
  return ((await call('my_invites', {})) as Invite[] | null) ?? []
}

export const answerInvite = (id: string, accept: boolean) => call('answer_invite', { p_invite: id, p_accept: accept }).then(() => undefined)

// ---------- helpers ----------

/** Whole days from today to a YYYY-MM-DD date (negative when past). */
export function daysUntil(isoDate: string, now = new Date()): number {
  const [y, m, d] = isoDate.split('-').map(Number)
  const due = new Date(y, m - 1, d)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((due.getTime() - today.getTime()) / 86400000)
}

/** Deadline colour (§1.4): amber at 3 days or less, red when late, plain once the order is closed. */
export function deadlineTone(isoDate: string, done = false, now = new Date()): '' | 'soon' | 'late' {
  if (done) return ''
  const n = daysUntil(isoDate, now)
  return n < 0 ? 'late' : n <= 3 ? 'soon' : ''
}

/** The order to show first: open ones by nearest deadline (none last), then the latest closed one. */
export function firstOrder<T extends { status: Status; deadline: string | null; created_at: string }>(list: T[]): T | null {
  const open = list.filter((o) => isOpen(o.status))
  if (open.length) return [...open].sort(byDeadline)[0]
  return [...list].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0] ?? null
}

export const byDeadline = <T extends { deadline: string | null; created_at: string }>(a: T, b: T) =>
  a.deadline && b.deadline ? (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : 0) : a.deadline ? -1 : b.deadline ? 1 : a.created_at < b.created_at ? 1 : -1

/** Balance due: price agreed minus deposit, when the price is known. */
export const balanceOf = (o: { price_agreed: number | null; deposit_paid: number | null }) =>
  o.price_agreed === null ? null : Math.max(0, o.price_agreed - (o.deposit_paid ?? 0))

/** Live: the tailor's orders changed on any device (RLS applies). */
export function onOrderChanges(handler: () => void): () => void {
  const channel = supabase
    .channel('orders-' + Math.random().toString(36).slice(2))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, handler)
    .subscribe()
  return () => {
    void supabase.removeChannel(channel)
  }
}
