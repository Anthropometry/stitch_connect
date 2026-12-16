/**
 * M5 camera data (spec §2.1, §2.4): saving a camera set through the database function (which checks the
 * person, the limits and the result), and sending face-hidden photos to the Worker. Photos go nowhere
 * else, and only as a FaceHidden (SEC-100).
 */
import type { FaceHidden } from '../features/camera/faceHide'
import { ApiError, api } from './api'
import type { Values } from './measureCatalogue'
import { supabase } from './supabase'

export interface CameraSave {
  /** Null: the client measures themselves. Otherwise the tailor's client or walk-in. */
  client: { kind: 'app' | 'walk'; id: string } | null
  label: string
  height: number
  weight: number | null
  values: Values
  engine: 'estimate-v0' | 'bodym-r4'
  engineVersion: string
  result: object
  capture: object
  /** The Keep my photos agreement's version, or null when not ticked. */
  keepPhotos: string | null
}

/** Version of the kept-photos agreement text. Change it whenever cam.keep or cam.keepStatement changes. */
export const KEEP_PHOTOS_VERSION = 'photos-1'

/**
 * Withdraw the agreement to keep photos (security review, finding 2). With no ids: the signed-in
 * person's own photos, also those their tailor took. With walk-in ids: a tailor, for their walk-in client.
 * Returns how many photos were removed.
 */
export async function withdrawKeptPhotos(walkIns?: string[]): Promise<number> {
  const { data, error } = await supabase.rpc('withdraw_kept_photos', walkIns ? { p_walk_ins: walkIns } : {})
  if (error) throw new ApiError('server_error')
  return (data as number) ?? 0
}

export async function saveCameraSet(s: CameraSave): Promise<string> {
  const { data, error } = await supabase.rpc('save_camera_measurement', {
    p_client: s.client?.kind === 'app' ? s.client.id : null,
    p_walk_in: s.client?.kind === 'walk' ? s.client.id : null,
    p_label: s.label,
    p_height: s.height,
    p_weight: s.weight,
    p_values: s.values,
    p_engine: s.engine,
    p_engine_version: s.engineVersion,
    p_result: s.result,
    p_capture: s.capture,
    p_keep_photos: s.keepPhotos,
  })
  if (error) {
    const m = error.message ?? ''
    if (/adults only/.test(m)) throw new ApiError('adults_only')
    if (/too many sets/.test(m)) throw new ApiError('too_many_sets')
    if (/out of range/.test(m)) throw new ApiError('out_of_range')
    if (/no values/.test(m)) throw new ApiError('no_values')
    throw new ApiError('server_error')
  }
  return data as string
}

/** Sends one face-hidden photo of a camera set saved with Keep my photos. */
export async function uploadResearchPhoto(setId: string, view: 'front' | 'side' | 'back', photo: FaceHidden, accessToken: string): Promise<void> {
  let res: Response
  try {
    res = await fetch(`/api/research-photos?m=${encodeURIComponent(setId)}&view=${view}&faces=${photo.faces}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'image/jpeg' },
      body: photo.blob,
    })
  } catch {
    throw new ApiError('network')
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new ApiError(data?.error || 'server_error')
  }
}

/**
 * M10 measuring monitor (AD-57): one record per measuring attempt, with a short reason code. No photo,
 * height, weight or measurement is sent. Never blocks or fails the measuring itself.
 */
export type Attempt = 'measured' | 'retake' | 'refused' | 'failed'
const REASON = /^[a-zA-Z0-9_.-]{1,40}$/
export function logAttempt(outcome: Attempt, reason: string | null, token: Promise<string | null | undefined>, engine = 'bodym-r4') {
  const code = reason === null ? null : REASON.test(reason) ? reason : 'other'
  void token
    .then((tok) => (tok ? api('measure-event', { outcome, reason: code, engine }, tok) : null))
    .catch(() => {})
}
