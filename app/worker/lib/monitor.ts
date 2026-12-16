/** M10: the measuring monitor on its Worker-only database functions (service role). */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { MonitorStore } from '../routes/monitor'

export function supabaseMonitor(db: SupabaseClient): MonitorStore {
  return {
    async record(userId, outcome, reason, engine) {
      const res = await db.rpc('record_measure_event', { p_user: userId, p_outcome: outcome, p_reason: reason, p_engine: engine })
      if (res.error) {
        if ((res.error as { code?: string }).code === '54000') return 'limited'
        throw new Error('supabase: record failed')
      }
      const row = (res.data as { alert: boolean; bad: number; total: number }[] | null)?.[0]
      return row ? { alert: row.alert === true, bad: row.bad, total: row.total } : { alert: false, bad: 0, total: 0 }
    },
    async adminIds() {
      const res = await db.rpc('admin_ids')
      if (res.error) throw new Error('supabase: admins failed')
      return ((res.data as unknown[] | null) ?? []).map((x) => (typeof x === 'string' ? x : String((x as { admin_ids?: string }).admin_ids ?? ''))).filter(Boolean)
    },
  }
}
