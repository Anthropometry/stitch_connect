/* DEVELOPMENT ONLY (AD-39): the original prototype, unchanged, for side-by-side design checks. */
import { createRoot } from 'react-dom/client'
// The prototype's own global stylesheet (Tailwind + Google Fonts import), exactly as it shipped.
import '../../src/app/(frontend)/styles.css'
import StitchFlow from '../../src/components/StitchFlow'

createRoot(document.getElementById('root')!).render(<StitchFlow />)
