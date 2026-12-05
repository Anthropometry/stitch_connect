/* DEVELOPMENT ONLY (AD-39): the original prototype, unchanged, for side-by-side design checks. */
import { createRoot } from 'react-dom/client'
// The prototype's own global stylesheet (Tailwind + Google Fonts import), exactly as it shipped.
import '../../src/app/(frontend)/styles.css'
import StitchFlow from '../../src/components/StitchFlow'

/*
 * Signed-in screens: open /reference/?as=client or ?as=tailor. The prototype's old server is not
 * here, so its calls get sample answers (made-up data only) and it starts signed in. Without
 * ?as= the prototype behaves exactly as shipped.
 */
const as = new URLSearchParams(location.search).get('as')
if (as === 'client' || as === 'tailor') {
  const tailor = as === 'tailor'
  const me = {
    id: 'sample', role: as, name: 'Sample Person', phone: '+237650000000',
    studio: tailor ? 'Sample Studio' : '', location: 'Douala', craft: '', bio: '', tone: '#5a3e33',
    language: 'en', avatar: '', cover: '', phoneVerified: false, hasPin: true,
    country: 'CM', countryName: 'Cameroon', region: 'Littoral', city: 'Douala', area: 'Akwa',
    currency: 'XAF', specialties: tailor ? ['dresses'] : [], gender: tailor ? '' : 'female', walkIn: false,
  }
  const empty: Record<string, unknown> = {
    me: { me }, threads: { threads: [] }, tailors: { tailors: [] }, workshop: { pieces: [] },
    measurements: { measurements: [] }, clients: { clients: [] }, search: { q: '', pieces: [], tailors: [] },
  }
  localStorage.setItem('stitch-token', 'sample')
  const realFetch = window.fetch.bind(window)
  window.fetch = async (input, init) => {
    if (String(input).endsWith('/api/stitch')) {
      const op = (() => { try { return JSON.parse(String(init?.body)).op } catch { return '' } })()
      return new Response(JSON.stringify(empty[op] ?? { ok: true, me }), { headers: { 'content-type': 'application/json' } })
    }
    return realFetch(input, init)
  }
}

createRoot(document.getElementById('root')!).render(<StitchFlow />)
