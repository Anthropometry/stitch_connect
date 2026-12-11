/**
 * The camera's first-screen answers, kept while the person tries the camera, gives up, measures by
 * hand or reloads (owner, 2026-12-11: "the number of heights and weights and those preferences should
 * be held"). One draft per signed-in person and per person measured (self, or a tailor's client).
 *
 * sessionStorage, not localStorage: height and weight are personal, so they go when the tab closes
 * and are removed as soon as a set is saved. Never sent anywhere.
 */
export interface CameraDraft {
  heightCm: number | null
  heightKind: 'measured' | 'stated'
  weightKg: number | null
  weightKind: 'scale' | 'stated'
  voice: boolean
  keep: boolean
}

const PREFIX = 'sc-cam-draft:'

/** Who is measuring whom: the signed-in id, then "self" or the client's kind and id. */
export const draftOwner = (meId: string, client?: { kind: string; id: string }) => `${meId}:${client ? `${client.kind}/${client.id}` : 'self'}`

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function readDraft(owner: string): CameraDraft | null {
  try {
    const raw = window.sessionStorage.getItem(PREFIX + owner)
    if (!raw) return null
    const d = JSON.parse(raw) as Record<string, unknown>
    return {
      heightCm: num(d.heightCm),
      heightKind: d.heightKind === 'stated' ? 'stated' : 'measured',
      weightKg: num(d.weightKg),
      weightKind: d.weightKind === 'stated' ? 'stated' : 'scale',
      voice: d.voice !== false,
      keep: d.keep === true,
    }
  } catch {
    return null
  }
}

export function saveDraft(owner: string, d: CameraDraft) {
  try {
    window.sessionStorage.setItem(PREFIX + owner, JSON.stringify(d))
  } catch {
    // Storage full or blocked (private mode): the answers are then kept only while the screen is open.
  }
}

export function clearDraft(owner: string) {
  try {
    window.sessionStorage.removeItem(PREFIX + owner)
  } catch {
    // As above.
  }
}

/** On sign-out: the next person on this phone never gets these answers. */
export function clearAllDrafts() {
  try {
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const k = window.sessionStorage.key(i)
      if (k?.startsWith(PREFIX)) window.sessionStorage.removeItem(k)
    }
  } catch {
    // As above.
  }
}
