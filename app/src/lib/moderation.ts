/**
 * M6 reports, blocks, admin and data download (docs/specs/features/M6-admin-privacy.md). Every call
 * goes through a database function that carries the checks (admins: is_admin, logged).
 */
import { api, ApiError } from './api'
import { supabase } from './supabase'

export type ReportKind = 'piece' | 'workshop' | 'person'
export const REASONS = ['not_clothing', 'offensive', 'fraud', 'harassment', 'other'] as const
export type Reason = (typeof REASONS)[number]

const fail = (error: { message?: string } | null) => {
  if (!error) return
  const m = error.message ?? ''
  if (/too many reports/.test(m)) throw new ApiError('rate')
  if (/blocked/.test(m)) throw new ApiError('blocked')
  if (/admins only/.test(m)) throw new ApiError('admins_only')
  throw new ApiError('server_error')
}

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, args)
  fail(error)
  return data as T
}

export const report = (kind: ReportKind, target: string, reason: Reason, note: string, message: string | null = null) =>
  rpc<null>('report', { p_kind: kind, p_target: target, p_message: message, p_reason: reason, p_note: note })

export const setBlock = (person: string, on: boolean) => rpc<null>('set_block', { p_person: person, p_on: on })
export const iBlocked = (person: string) => rpc<boolean>('i_blocked', { p_person: person })

export interface BlockedPerson {
  id: string
  name: string
  workshop: string
  avatar_key: string | null
  tone: string
  blocked_at: string
}
export const myBlocks = () => rpc<BlockedPerson[]>('my_blocks').then((r) => r ?? [])

export const flagPiece = (piece: string, label: string) => rpc<null>('flag_piece', { p_piece: piece, p_label: label })

/** Download my data: the Worker checks the PIN first (once a day, logged). */
export const exportMyData = (pin: string, accessToken: string) =>
  api<{ data: Record<string, unknown> }>('account/export', { pin }, accessToken).then((r) => r.data)

/** Saves the data as a JSON file on the phone. */
export function downloadJson(data: unknown, name: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

// ---------- admin ----------

export const isAdmin = () => rpc<boolean>('is_admin').catch(() => false)

export interface AdminReport {
  id: string
  kind: ReportKind
  reason: Reason
  note: string
  status: 'open' | 'dismissed' | 'actioned'
  created_at: string
  piece_id: string | null
  piece_name: string | null
  piece_status: string | null
  person_id: string
  person_name: string
  workshop: string
  person_suspended: boolean
  has_message: boolean
  same_target: number
}
export const adminReports = (status: AdminReport['status']) =>
  rpc<AdminReport[]>('admin_reports', { p_status: status }).then((r) => r ?? [])

export interface ReportMessage {
  id: string
  from_reported: boolean
  kind: string
  body: string
  created_at: string
  deleted: boolean
}
export const adminReportMessages = (id: string) =>
  rpc<ReportMessage[]>('admin_report_messages', { p_report: id }).then((r) => r ?? [])
export const adminResolve = (id: string, status: AdminReport['status']) => rpc<null>('admin_resolve_report', { p_report: id, p_status: status })
export const adminHidePiece = (piece: string, hidden: boolean) => rpc<null>('admin_set_piece_hidden', { p_piece: piece, p_hidden: hidden })
export const adminKeepPiece = (piece: string) => rpc<null>('admin_keep_piece', { p_piece: piece })
export const adminSuspend = (person: string, reason: string) => rpc<null>('admin_suspend', { p_person: person, p_reason: reason })
export const adminUnsuspend = (person: string) => rpc<null>('admin_unsuspend', { p_person: person })
export const adminRejectAppeal = (person: string) => rpc<null>('admin_reject_appeal', { p_person: person })

export interface FlaggedPiece {
  id: string
  name: string
  flag_label: string
  flagged_at: string
  tailor_id: string
  workshop: string
  photo_key: string | null
  garment_type: string | null
}
export const adminFlagged = () => rpc<FlaggedPiece[]>('admin_flagged_pieces').then((r) => r ?? [])

export interface SuspendedPerson {
  id: string
  name: string
  workshop: string
  suspended_at: string
  reason: string
  appeal_text: string | null
  appeal_at: string | null
  appeal_status: 'open' | 'accepted' | 'rejected' | null
}
export const adminSuspended = () => rpc<SuspendedPerson[]>('admin_suspended').then((r) => r ?? [])

export type Counts = Record<string, number>
export const adminCounts = () => rpc<Counts>('admin_counts')
/** M10 measuring monitor (AD-57): counts only. */
export interface Measuring {
  attempts: number
  measured: number
  retake: number
  refused: number
  failed: number
  reasons: { reason: string; count: number }[]
  recent_bad: number
  recent_total: number
  sets: number
  sets_corrected: number
  corrected: { code: string; count: number }[]
  alerts: { at: string; bad: number; total: number }[]
}
export const adminMeasuring = () => rpc<Measuring>('admin_measuring')
export const adminDigest = () => rpc<{ action: string; events: number }[]>('admin_digest').then((r) => r ?? [])

export interface TypeRequest {
  id: string
  text: string
  workshop: string
  created_at: string
}
export const adminTypeRequests = () => rpc<TypeRequest[]>('admin_type_requests').then((r) => r ?? [])
export const adminAddType = (request: string | null, id: string | null, en: string, fr: string) =>
  rpc<null>('admin_add_type', { p_request: request, p_id: id, p_en: en, p_fr: fr })

/** A garment type id from its English name: "Capes and shawls" → "capes_and_shawls". */
export const typeId = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
