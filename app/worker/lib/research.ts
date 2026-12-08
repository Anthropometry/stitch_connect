/** M5: the research-photo store on the Worker-only database functions (service role). */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ResearchStore } from '../routes/research'

export function supabaseResearch(db: SupabaseClient): ResearchStore {
  const ok = <T>(res: { data: T; error: unknown }, what: string): T => {
    if (res.error) throw new Error(`supabase: ${what} failed`)
    return res.data
  }
  return {
    async allowed(userId, setId, view) {
      return ok(await db.rpc('research_photo_allowed', { p_user: userId, p_measurement: setId, p_view: view }), 'allowed') === true
    },
    async add(p) {
      ok(
        await db.rpc('add_research_photo', { p_user: p.userId, p_measurement: p.setId, p_view: p.view, p_key: p.key, p_bytes: p.bytes, p_faces: p.faces }),
        'add',
      )
    },
    async toDelete(max) {
      return ok(await db.rpc('research_photos_to_delete', { max_rows: max }), 'toDelete') as { id: string; key: string }[]
    },
    async forget(ids) {
      ok(await db.rpc('forget_research_photos', { ids }), 'forget')
    },
  }
}
