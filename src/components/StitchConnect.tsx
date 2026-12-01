'use client'

import { FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { deleteImage, getImage, saveImage, validateImage } from '@/lib/imageStore'

type Role = 'client' | 'tailor'
type View =
  | 'home'
  | 'discover'
  | 'tailor'
  | 'messages'
  | 'measurements'
  | 'orders'
  | 'profile'
  | 'review'
  | 'portfolio'
  | 'catalogue'
  | 'requests'
  | 'clients'
  | 'feedback'
type Capture = { front?: string; side?: string; back?: string }
type Measurements = Record<string, number>
type Session = {
  id: string
  date: string
  values: Measurements
  original: Measurements
  images: Capture
  edited: string[]
  status: 'Simulated' | 'Reviewed'
  notes?: string
}
type Order = {
  id: string
  client: string
  tailor: string
  category: string
  description: string
  fabric: string
  measurementId: string
  status: string
  date: string
}
type Message = { id: string; from: Role; text: string; time: string; image?: string }
type UserProfile = {
  id: string
  role: Role
  countryCode: string
  phone: string
  pinHash: string
  name: string
  business?: string
  location?: string
  specialties?: string
  bio?: string
  photoKey?: string
}
type CatalogueItem = {
  id: string
  tailorId: string
  name: string
  category: string
  description: string
  price: string
  sizing: string
  fabrics: string
  colours: string
  customisation: string
  imageKeys: string[]
  createdAt: string
}
type AppData = {
  sessions: Session[]
  orders: Order[]
  messages: Message[]
  favorites: string[]
  notifications: { id: string; title: string; body: string; read: boolean }[]
  portfolio: { id: string; title: string; category: string; image?: string }[]
  feedback: { overall: number; ease: number; comment: string }[]
  profiles: UserProfile[]
  catalogue: CatalogueItem[]
}

const TEAL = '#153f3a'
const measurementLabels = [
  'Height',
  'Shoulder width',
  'Chest / Bust',
  'Waist',
  'Hip',
  'Arm length',
  'Inseam',
  'Thigh circumference',
]
const initialValues: Measurements = {
  Height: 168,
  'Shoulder width': 41.5,
  'Chest / Bust': 91,
  Waist: 74,
  Hip: 99,
  'Arm length': 59,
  Inseam: 77,
  'Thigh circumference': 56,
}
const orderStages = [
  'Request submitted',
  'Tailor reviewing',
  'Awaiting measurement confirmation',
  'Accepted',
  'In production',
  'Ready',
  'Delivered',
]
const tailors = [
  {
    id: 'amara',
    name: 'Amara Okafor',
    studio: 'Amara Atelier',
    location: 'Lagos, Nigeria',
    specialty: ['Contemporary', 'Bridal'],
    price: '$$',
    rating: 4.9,
    reviews: 86,
    available: 'Available this week',
    bio: 'Known for sculptural silhouettes and immaculate hand-finished details, Amara creates modern occasionwear that feels entirely personal.',
    color: '#9d6b53',
  },
  {
    id: 'kwame',
    name: 'Kwame Mensah',
    studio: 'Mensah Bespoke',
    location: 'Accra, Ghana',
    specialty: ['Menswear', 'Suits'],
    price: '$$$',
    rating: 4.8,
    reviews: 64,
    available: 'Next opening: 12 Jun',
    bio: 'A precision-led bespoke studio pairing traditional tailoring with lightweight, contemporary construction.',
    color: '#4e6158',
  },
  {
    id: 'zuri',
    name: 'Zuri Adeyemi',
    studio: 'Maison Zuri',
    location: 'London, UK',
    specialty: ['Eveningwear', 'Alterations'],
    price: '$$',
    rating: 4.9,
    reviews: 112,
    available: 'Available this week',
    bio: 'Refined evening pieces, thoughtful alterations, and a warm collaborative process from first sketch to final fitting.',
    color: '#725f70',
  },
]

const starterData: AppData = {
  sessions: [
    {
      id: 'MS-2048',
      date: '2025-05-28T10:30:00.000Z',
      values: initialValues,
      original: initialValues,
      images: {},
      edited: [],
      status: 'Simulated',
    },
  ],
  orders: [
    {
      id: 'SC-1042',
      client: 'Maya Thompson',
      tailor: 'Amara Okafor',
      category: 'Evening dress',
      description: 'Floor-length evening dress with a structured neckline.',
      fabric: 'Silk blend',
      measurementId: 'MS-2048',
      status: 'In production',
      date: '2025-05-24',
    },
    {
      id: 'SC-1031',
      client: 'Maya Thompson',
      tailor: 'Kwame Mensah',
      category: 'Two-piece suit',
      description: 'Relaxed single-breasted suit for summer events.',
      fabric: 'Lightweight wool',
      measurementId: 'MS-2048',
      status: 'Tailor reviewing',
      date: '2025-05-29',
    },
  ],
  messages: [
    { id: 'm1', from: 'tailor', text: 'I have reviewed your inspiration images. The neckline will work beautifully.', time: '09:42' },
    { id: 'm2', from: 'client', text: 'Wonderful. Would the silk blend still hold that shape?', time: '09:46' },
    { id: 'm3', from: 'tailor', text: 'Yes — I will add a light internal structure so it stays comfortable.', time: '09:49' },
  ],
  favorites: ['amara'],
  notifications: [
    { id: 'n1', title: 'Production update', body: 'Your evening dress has moved into production.', read: false },
    { id: 'n2', title: 'Measurements reviewed', body: 'Amara confirmed your saved measurement profile.', read: false },
    { id: 'n3', title: 'New message', body: 'Kwame sent a question about your fabric preference.', read: true },
  ],
  portfolio: [
    { id: 'p1', title: 'Sculpted evening gown', category: 'Eveningwear' },
    { id: 'p2', title: 'Modern bridal column', category: 'Bridal' },
  ],
  feedback: [],
  profiles: [
    { id: 'demo-client', role: 'client', countryCode: '+233', phone: '201234567', pinHash: 'demo', name: 'Maya Thompson' },
    { id: 'demo-tailor', role: 'tailor', countryCode: '+233', phone: '501234567', pinHash: 'demo', name: 'Amara Okafor', business: 'Amara Atelier', location: 'Accra, Ghana', specialties: 'Contemporary, Bridal', bio: 'Sculptural silhouettes and immaculate hand-finished details.' },
  ],
  catalogue: [
    { id: 'cat-1', tailorId: 'amara', name: 'Aster Evening Gown', category: 'Dresses', description: 'A sculpted floor-length silhouette with a softly draped neckline.', price: 'GHS 2,800–3,600', sizing: 'Custom measurements', fabrics: 'Silk crepe, satin', colours: 'Forest, black, champagne', customisation: 'Sleeve, neckline and length options', imageKeys: [], createdAt: '2025-05-20' },
    { id: 'cat-2', tailorId: 'amara', name: 'Nia Bridal Column', category: 'Bridal wear', description: 'A clean bridal column with hand-finished covered buttons.', price: 'GHS 4,500–6,000', sizing: 'Custom measurements', fabrics: 'Duchess satin, silk', colours: 'Ivory, warm white', customisation: 'Train and veil options', imageKeys: [], createdAt: '2025-05-22' },
    { id: 'cat-3', tailorId: 'kwame', name: 'Accra Summer Suit', category: "Men's clothing", description: 'A breathable, softly constructed two-piece suit.', price: 'GHS 3,200–4,200', sizing: 'Custom measurements', fabrics: 'Linen, tropical wool', colours: 'Stone, navy, olive', customisation: 'Lapels, lining and trouser fit', imageKeys: [], createdAt: '2025-05-27' },
  ],
}

function usePersistentData() {
  const [data, setData] = useState<AppData>(starterData)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    try {
      const value = localStorage.getItem('stitch-connect-data')
      if (value) setData({ ...starterData, ...JSON.parse(value) })
    } catch {}
    setLoaded(true)
  }, [])
  useEffect(() => {
    if (!loaded) return
    try {
      localStorage.setItem('stitch-connect-data', JSON.stringify(data))
    } catch {
      // Camera frames can exceed browser storage quotas; the session remains available in memory.
    }
  }, [data, loaded])
  return [data, setData, loaded] as const
}

async function hashPin(pin: string) {
  const bytes = new TextEncoder().encode(`stitch-connect-demo:${pin}`)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function fullPhone(countryCode: string, phone: string) {
  return `${countryCode}${phone.replace(/\D/g, '').replace(/^0/, '')}`
}

function useStoredImage(key?: string) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let objectUrl = ''
    if (!key) { setUrl(''); return }
    getImage(key).then(blob => {
      if (blob) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl) }
    }).catch(() => setUrl(''))
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [key])
  return url
}

function StoredImage({ imageKey, alt, className }: { imageKey?: string; alt: string; className?: string }) {
  const src = useStoredImage(imageKey)
  return src ? <img src={src} alt={alt} className={className} /> : null
}
function CaptureImage({ value, alt }: { value: string; alt: string }) {
  return value.startsWith('idb:') ? <StoredImage imageKey={value.slice(4)} alt={alt} /> : <img src={value} alt={alt} />
}

async function persistCaptures(images: Capture) {
  const persisted: Capture = {}
  for (const view of ['front', 'side', 'back'] as const) {
    const value = images[view]
    if (!value || value.startsWith('idb:')) { persisted[view] = value; continue }
    const blob = await fetch(value).then(response => response.blob())
    const key = await saveImage(new File([blob], `${view}-measurement.jpg`, { type: blob.type || 'image/jpeg' }))
    persisted[view] = `idb:${key}`
  }
  return persisted
}

const paths: Record<string, string> = {
  home: 'M3 11.5 12 4l9 7.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  search: 'M21 21l-4.4-4.4m2.4-5.1a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
  measure: 'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3m13 5h3a2 2 0 0 0 2-2v-3M12 7v10m-3-7 3-3 3 3m-6 4 3 3 3-3',
  bag: 'M6 8V6a6 6 0 0 1 12 0v2m3 0-1 14H4L3 8z',
  user: 'M20 21a8 8 0 0 0-16 0m8-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  message: 'M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 13h4',
  chevron: 'm9 18 6-6-6-6',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5a5.5 5.5 0 0 0 1-8.9Z',
  camera: 'M14.5 4 16 7h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h4l1.5-3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  check: 'm5 12 4 4L19 6',
  logout: 'M10 17l5-5-5-5m5 5H3m11-9h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5',
  plus: 'M12 5v14M5 12h14',
  close: 'M18 6 6 18M6 6l12 12',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  switch: 'M7 7h11l-3-3m3 3-3 3M17 17H6l3 3m-3-3 3-3',
  trash: 'M4 7h16m-10 4v6m4-6v6M9 7V4h6v3m3 0-1 14H7L6 7',
  edit: 'm14 4 6 6L8 22H2v-6zM12 6l6 6',
  star: 'm12 2 3 6 7 .9-5 4.8 1.2 6.8-6.2-3.2-6.2 3.2 1.2-6.8-5-4.8 7-.9z',
}

function Icon({ name, size = 20, fill = 'none' }: { name: string; size?: number; fill?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[name]} />
    </svg>
  )
}

function Logo({ inverse = false }: { inverse?: boolean }) {
  return (
    <div className={`logo ${inverse ? 'inverse' : ''}`}>
      <span className="logo-mark">S</span>
      <span>STITCH <b>CONNECT</b></span>
    </div>
  )
}

function Button({ children, variant = 'primary', className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'light' }) {
  return <button className={`button ${variant} ${className}`} {...props}>{children}</button>
}

function Toast({ message }: { message: string }) {
  if (!message) return null
  return <div className="toast"><Icon name="check" size={18} />{message}</div>
}

function Auth({ data, onLogin, onRegister, onReset }: { data: AppData; onLogin: (country: string, phone: string, pin: string) => Promise<string>; onRegister: (profile: UserProfile) => void; onReset: (country: string, phone: string, pin: string) => Promise<string> }) {
  const [mode, setMode] = useState<'welcome' | 'login' | 'register' | 'recover'>('welcome')
  const [step, setStep] = useState(1)
  const [role, setRole] = useState<Role>('client')
  const [error, setError] = useState('')
  const [country, setCountry] = useState('+233')
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [code, setCode] = useState('')
  const [showPin, setShowPin] = useState(false)
  const [profile, setProfile] = useState({ name: '', business: '', location: 'Accra, Ghana', specialties: '', bio: '' })
  const validPhone = phone.replace(/\D/g, '').replace(/^0/, '').length >= 8
  const validPin = /^\d{4,6}$/.test(pin)
  const nextPhone = () => {
    if (!validPhone) return setError('Enter a valid phone number with at least 8 digits.')
    if (mode === 'register' && data.profiles.some(p => fullPhone(p.countryCode, p.phone) === fullPhone(country, phone))) return setError('An account already uses this phone number. Sign in instead.')
    setError(''); setStep(step + 1)
  }
  const verifyCode = () => {
    if (code !== '123456') return setError('For this prototype, enter the demo code 123456.')
    setError(''); setStep(step + 1)
  }
  const savePin = () => {
    if (!validPin) return setError('Choose a 4–6 digit numeric PIN.')
    if (pin !== confirmPin) return setError('The PINs do not match.')
    setError(''); setStep(step + 1)
  }
  const completeRegistration = async (e: FormEvent) => {
    e.preventDefault()
    if (profile.name.trim().length < 2 || (role === 'tailor' && profile.business.trim().length < 2)) return setError('Complete the required profile information.')
    onRegister({ id: crypto.randomUUID(), role, countryCode: country, phone: phone.replace(/\D/g, '').replace(/^0/, ''), pinHash: await hashPin(pin), name: profile.name.trim(), business: role === 'tailor' ? profile.business.trim() : undefined, location: role === 'tailor' ? profile.location : undefined, specialties: role === 'tailor' ? profile.specialties : undefined, bio: role === 'tailor' ? profile.bio : undefined })
  }
  const login = async (e: FormEvent) => {
    e.preventDefault(); setError('')
    if (!validPhone || !validPin) return setError('Enter your registered phone number and 4–6 digit PIN.')
    const result = await onLogin(country, phone, pin)
    if (result) setError(result)
  }
  const reset = async () => {
    if (!validPin || pin !== confirmPin) return setError('Enter the same 4–6 digit PIN twice.')
    const result = await onReset(country, phone, pin)
    if (result) return setError(result)
    setMode('login'); setStep(1); setPin(''); setConfirmPin(''); setError('PIN reset complete. Sign in with your new PIN.')
  }
  const setAuthMode = (next: typeof mode) => { setMode(next); setStep(1); setError(''); setPin(''); setConfirmPin(''); setCode('') }

  if (mode === 'welcome') return (
    <main className="welcome">
      <div className="welcome-copy">
        <Logo />
        <div className="eyebrow">CUSTOM CLOTHING, REIMAGINED</div>
        <h1>Your measurements.<br />Your style. <em>Your tailor.</em></h1>
        <p>Connect with exceptional tailors and create clothes that fit your body, your life, and your point of view.</p>
        <div className="welcome-actions">
          <Button onClick={() => setMode('register')}>Create an account <Icon name="arrow" /></Button>
          <Button variant="secondary" onClick={() => setMode('login')}>Sign in</Button>
        </div>
        <div className="demo-row">
          <span>EXPLORE DEMO</span>
          <button onClick={() => { setCountry('+233'); setPhone('201234567'); setPin('1234'); setMode('login') }}>Client: +233 20 123 4567 / 1234</button>
          <button onClick={() => { setCountry('+233'); setPhone('501234567'); setPin('1234'); setMode('login') }}>Tailor: +233 50 123 4567 / 1234</button>
        </div>
      </div>
      <div className="welcome-image">
        <img src="/stitch-atelier.png" alt="Tailor fitting a green dress in a sunlit atelier" />
        <div className="image-note"><span>01</span><p>Designed around you.<br /><b>Crafted by experts.</b></p></div>
      </div>
    </main>
  )

  return (
    <main className="auth-page">
      <div className="auth-art">
        <Logo inverse />
        <div><div className="eyebrow">STITCH CONNECT</div><h2>Thoughtful clothes<br />begin with a<br /><em>better fit.</em></h2></div>
        <p>Your photos stay on this device in prototype mode.</p>
      </div>
      <div className="auth-form-wrap">
        <button className="back-link" onClick={() => step > 1 ? setStep(step - 1) : setAuthMode('welcome')}>← {step > 1 ? 'Previous step' : 'Back to welcome'}</button>
        {mode === 'login' && <form className="auth-form" onSubmit={login}>
          <div className="eyebrow">WELCOME BACK</div><h2>Sign in with your phone</h2><p>Use the phone number and PIN linked to your account.</p>
          <PhoneField country={country} setCountry={setCountry} phone={phone} setPhone={setPhone} />
          <label className="field"><span>PIN</span><div className="pin-field"><input inputMode="numeric" pattern="[0-9]*" maxLength={6} type={showPin ? 'text' : 'password'} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="4–6 digits" /><button type="button" onClick={() => setShowPin(!showPin)}>{showPin ? 'Hide' : 'Show'}</button></div></label>
          {error && <div className={error.startsWith('PIN reset') ? 'form-note' : 'form-error'}>{error}</div>}
          <Button type="submit">Sign in securely <Icon name="arrow" /></Button>
          <button type="button" className="text-link" onClick={() => setAuthMode('recover')}>Forgot PIN?</button>
          <p className="auth-toggle">New to Stitch Connect? <button type="button" onClick={() => setAuthMode('register')}>Create an account</button></p>
          <div className="demo-credentials"><b>DEMO ACCOUNTS</b><span>Client: +233 20 123 4567 · PIN 1234</span><span>Tailor: +233 50 123 4567 · PIN 1234</span></div>
        </form>}
        {mode === 'register' && <div className="auth-form">
          <AuthProgress step={step} total={5} />
          {step === 1 && <><div className="eyebrow">STEP 1 · ACCOUNT TYPE</div><h2>How will you use Stitch Connect?</h2><p>You can create a separate account for another role later.</p><div className="role-switch role-cards"><button type="button" className={role === 'client' ? 'active' : ''} onClick={() => setRole('client')}><Icon name="user" /><span><b>Continue as a client</b>Find tailors and create custom orders</span></button><button type="button" className={role === 'tailor' ? 'active' : ''} onClick={() => setRole('tailor')}><Icon name="measure" /><span><b>Continue as a tailor</b>Manage requests and showcase your work</span></button></div><Button onClick={() => setStep(2)}>Continue <Icon name="arrow" /></Button></>}
          {step === 2 && <><div className="eyebrow">STEP 2 · PHONE NUMBER</div><h2>What’s your number?</h2><p>We support Ghanaian and international mobile numbers.</p><PhoneField country={country} setCountry={setCountry} phone={phone} setPhone={setPhone} />{error && <div className="form-error">{error}</div>}<Button onClick={nextPhone}>Continue <Icon name="arrow" /></Button></>}
          {step === 3 && <Verification code={code} setCode={setCode} phone={`${country} ${phone}`} onVerify={verifyCode} error={error} />}
          {step === 4 && <PinCreation pin={pin} setPin={setPin} confirmPin={confirmPin} setConfirmPin={setConfirmPin} onContinue={savePin} error={error} />}
          {step === 5 && <form onSubmit={completeRegistration}><div className="eyebrow">STEP 5 · YOUR PROFILE</div><h2>Complete your profile</h2><Field label="Full name" value={profile.name} onChange={e => setProfile({ ...profile, name: e.target.value })} placeholder="Your full name" />{role === 'tailor' && <><Field label="Business or professional name" value={profile.business} onChange={e => setProfile({ ...profile, business: e.target.value })} placeholder="Studio name" /><Field label="Location" value={profile.location} onChange={e => setProfile({ ...profile, location: e.target.value })} /><Field label="Specialisations" value={profile.specialties} onChange={e => setProfile({ ...profile, specialties: e.target.value })} placeholder="Bridal, menswear, alterations…" /><label className="field"><span>Professional description</span><textarea value={profile.bio} onChange={e => setProfile({ ...profile, bio: e.target.value })} placeholder="Tell clients about your approach and experience" /></label></>}{error && <div className="form-error">{error}</div>}<Button type="submit">Create my account <Icon name="arrow" /></Button></form>}
        </div>}
        {mode === 'recover' && <div className="auth-form"><AuthProgress step={step} total={3} />{step === 1 && <><div className="eyebrow">PIN RECOVERY · DEMO</div><h2>Verify your phone</h2><p>No SMS is sent in this prototype. You’ll use the on-screen demo verification code.</p><PhoneField country={country} setCountry={setCountry} phone={phone} setPhone={setPhone} />{error && <div className="form-error">{error}</div>}<Button onClick={() => { if (!validPhone) setError('Enter a valid registered phone number.'); else { setError(''); setStep(2) } }}>Continue</Button></>}{step === 2 && <Verification code={code} setCode={setCode} phone={`${country} ${phone}`} onVerify={verifyCode} error={error} />}{step === 3 && <PinCreation pin={pin} setPin={setPin} confirmPin={confirmPin} setConfirmPin={setConfirmPin} onContinue={reset} error={error} action="Reset PIN" />}</div>}
      </div>
    </main>
  )
}

function PhoneField({ country, setCountry, phone, setPhone }: { country: string; setCountry: (s: string) => void; phone: string; setPhone: (s: string) => void }) {
  return <label className="field"><span>Mobile phone number</span><div className="phone-field"><select value={country} onChange={e => setCountry(e.target.value)} aria-label="Country code"><option value="+233">GH +233</option><option value="+234">NG +234</option><option value="+44">UK +44</option><option value="+1">US +1</option><option value="+27">ZA +27</option></select><input inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="20 123 4567" /></div></label>
}
function AuthProgress({ step, total }: { step: number; total: number }) {
  return <div className="auth-progress" aria-label={`Step ${step} of ${total}`}>{Array.from({ length: total }, (_, i) => <i className={i < step ? 'active' : ''} key={i} />)}</div>
}
function Verification({ code, setCode, phone, onVerify, error }: { code: string; setCode: (s: string) => void; phone: string; onVerify: () => void; error: string }) {
  return <><div className="eyebrow">PHONE VERIFICATION · SIMULATED</div><h2>Enter the six-digit code</h2><p>For prototype testing, no SMS was sent to {phone}. Use <b>123456</b>.</p><input className="code-input" inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} placeholder="••••••" aria-label="Verification code" />{error && <div className="form-error">{error}</div>}<Button onClick={onVerify}>Verify phone <Icon name="arrow" /></Button></>
}
function PinCreation({ pin, setPin, confirmPin, setConfirmPin, onContinue, error, action = 'Continue' }: { pin: string; setPin: (s: string) => void; confirmPin: string; setConfirmPin: (s: string) => void; onContinue: () => void; error: string; action?: string }) {
  return <><div className="eyebrow">SECURE YOUR ACCOUNT</div><h2>Create your PIN</h2><p>Choose 4–6 digits you can remember. Your PIN is hashed before it is stored locally; this prototype is not production authentication.</p><Field label="New PIN" type="password" inputMode="numeric" maxLength={6} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••" /><Field label="Confirm PIN" type="password" inputMode="numeric" maxLength={6} value={confirmPin} onChange={e => setConfirmPin(e.target.value.replace(/\D/g, ''))} placeholder="••••" />{error && <div className="form-error">{error}</div>}<Button onClick={onContinue}>{action} <Icon name="arrow" /></Button></>
}

function Field({ label, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="field"><span>{label}</span><input {...props} /></label>
}

function AppShell({ role, profile, view, setView, logout, children, notifications, markRead }: { role: Role; profile: UserProfile; view: View; setView: (v: View) => void; logout: () => void; children: ReactNode; notifications: AppData['notifications']; markRead: () => void }) {
  const [showNotifications, setShowNotifications] = useState(false)
  const unread = notifications.filter(n => !n.read).length
  const clientNav: [View, string, string][] = [['home', 'Home', 'home'], ['discover', 'Discover', 'search'], ['messages', 'Messages', 'message'], ['measurements', 'Measurements', 'measure'], ['orders', 'Orders', 'bag'], ['profile', 'Profile', 'user']]
  const clientBottomNav = clientNav.filter(([key]) => key !== 'profile')
  const tailorNav: [View, string, string][] = [['home', 'Overview', 'home'], ['requests', 'Requests', 'bag'], ['clients', 'Clients', 'user'], ['review', 'Measurements', 'measure'], ['orders', 'Orders', 'bag'], ['messages', 'Messages', 'message'], ['catalogue', 'My Catalogue', 'star'], ['portfolio', 'My Portfolio', 'star'], ['profile', 'Settings', 'user']]
  const nav = role === 'client' ? clientNav : tailorNav
  return (
    <div className={`app-shell ${role}`}>
      <aside className="sidebar">
        <Logo inverse />
        <div className="workspace-label">{role === 'client' ? 'CLIENT PORTAL' : 'TAILOR WORKSPACE'}</div>
        <nav>{nav.map(([key, label, icon]) => <button key={key} className={view === key ? 'active' : ''} onClick={() => setView(key)}><Icon name={icon} />{label}{key === 'messages' && unread > 0 && <i>{unread}</i>}</button>)}</nav>
        <div className="sidebar-foot"><button onClick={() => setView('feedback')}><Icon name="message" />Send feedback</button><button onClick={logout}><Icon name="logout" />Sign out</button></div>
      </aside>
      <header className="topbar">
        <Logo />
        <div className="top-actions">
          <button className="icon-button" aria-label="Open messages" onClick={() => setView('messages')}><Icon name="message" /></button>
          <button className="icon-button" aria-label="Notifications" onClick={() => setShowNotifications(!showNotifications)}><Icon name="bell" />{unread > 0 && <i>{unread}</i>}</button>
          <button className="avatar" onClick={() => setView('profile')}><StoredImage imageKey={profile.photoKey} alt="" />{!profile.photoKey && profile.name.split(' ').map(n => n[0]).join('').slice(0, 2)}</button>
        </div>
        {showNotifications && <div className="notification-popover"><header><b>Notifications</b><button onClick={markRead}>Mark all read</button></header>{notifications.length ? notifications.slice(0, 6).map(n => <div className={n.read ? '' : 'unread'} key={n.id}><i /><span><b>{n.title}</b><p>{n.body}</p></span></div>) : <p className="notification-empty">You’re all caught up.</p>}</div>}
      </header>
      <main className="app-content">{children}</main>
      {role === 'client' && <nav className="bottom-nav">{clientBottomNav.map(([key, label, icon]) => <button key={key} className={view === key ? 'active' : ''} onClick={() => setView(key)}><Icon name={icon} /><span>{label}</span></button>)}</nav>}
    </div>
  )
}

function ClientHome({ go, data, profile }: { go: (v: View) => void; data: AppData; profile: UserProfile }) {
  const latestMessage = (data.messages?.length ? data.messages : starterData.messages).at(-1)
  const tailor = data.profiles.find(p => p.id === 'demo-tailor')
  return <div className="page dashboard">
    <PageHead eyebrow={new Date().toLocaleDateString('en', { weekday: 'long', day: '2-digit', month: 'long' }).toUpperCase()} title={`Good morning, ${profile.name.split(' ')[0]}.`} subtitle="What would you like to create today?" />
    <section className="quick-grid">
      <button className="quick-card dark" onClick={() => go('measurements')}><span className="quick-icon"><Icon name="measure" size={26} /></span><div><small>AI-ASSISTED FIT</small><h3>Take body<br />measurements</h3><p>Three guided photos. About 3 minutes.</p></div><Icon name="arrow" /></button>
      <button className="quick-card image" onClick={() => go('discover')}><div><small>FIND YOUR MATCH</small><h3>Discover expert<br />tailors</h3><p>Browse specialists near you and worldwide.</p></div><Icon name="arrow" /></button>
    </section>
    <section className="chat-entry-card">
      <div className="chat-entry-icon"><Icon name="message" size={24} /></div>
      <div>
        <small>DIRECT CONVERSATION</small>
        <h2>Chat with {tailor?.name || 'your tailor'}</h2>
        <p>{latestMessage?.text || 'Start a conversation about your order, fit, fabric, or design.'}</p>
      </div>
      <div className="chat-entry-status"><span><i /> Available</span><small>AI-assisted replies</small></div>
      <Button onClick={() => go('messages')}>Open chat <Icon name="arrow" /></Button>
    </section>
    <section className="section">
      <SectionTitle title="Active orders" action="View all" onAction={() => go('orders')} />
      <div className="order-row-list">{data.orders.slice(0, 2).map(order => <OrderRow key={order.id} order={order} />)}</div>
    </section>
    <div className="dashboard-lower">
      <section className="section">
        <SectionTitle title="Recommended for you" action="Explore tailors" onAction={() => go('discover')} />
        <div className="mini-tailors">{tailors.slice(0, 2).map(t => <button key={t.id} onClick={() => go('discover')}><Avatar name={t.name} color={t.color} /><span><b>{t.name}</b><small>{t.specialty.join(' · ')}</small></span><span className="rating">★ {t.rating}</span></button>)}</div>
      </section>
      <section className="section notification-card">
        <SectionTitle title="Latest updates" />
        {data.notifications.slice(0, 3).map(n => <div className={n.read ? '' : 'unread'} key={n.id}><span></span><p><b>{n.title}</b>{n.body}</p></div>)}
      </section>
    </div>
  </div>
}

function PageHead({ eyebrow, title, subtitle, actions }: { eyebrow?: string; title: string; subtitle?: string; actions?: ReactNode }) {
  return <div className="page-head"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{actions && <div>{actions}</div>}</div>
}
function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return <div className="section-title"><h2>{title}</h2>{action && <button onClick={onAction}>{action} <Icon name="arrow" size={16} /></button>}</div>
}
function Avatar({ name, color, large = false, imageKey }: { name: string; color: string; large?: boolean; imageKey?: string }) {
  return <span className={`photo-avatar ${large ? 'large' : ''}`} style={{ background: color }}><StoredImage imageKey={imageKey} alt={`${name} profile`} />{!imageKey && name.split(' ').map(n => n[0]).join('').slice(0, 2)}</span>
}
function OrderRow({ order }: { order: Order }) {
  const progress = Math.max(1, orderStages.indexOf(order.status) + 1)
  return <div className="order-row"><div className="garment-thumb">{order.category.includes('dress') ? '⌇' : '⌁'}</div><div className="order-main"><span className="status-pill">{order.status}</span><h3>{order.category}</h3><p>{order.tailor} · {order.id}</p></div><div className="order-progress"><span>{progress} of {orderStages.length} stages</span><div><i style={{ width: `${progress / orderStages.length * 100}%` }} /></div></div><Icon name="chevron" /></div>
}

function Discover({ data, setData, openTailor }: { data: AppData; setData: (d: AppData) => void; openTailor: (id: string) => void }) {
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState('All locations')
  const [specialty, setSpecialty] = useState('All specialities')
  const [sort, setSort] = useState('Recommended')
  const directory = useMemo(() => [...tailors.map(t => ({ ...t, photoKey: t.id === 'amara' ? data.profiles.find(p => p.id === 'demo-tailor')?.photoKey : undefined })), ...data.profiles.filter(p => p.role === 'tailor' && p.id !== 'demo-tailor').map(p => ({ id: p.id, name: p.name, studio: p.business || p.name, location: p.location || 'Ghana', specialty: (p.specialties || 'Made to measure').split(',').map(s => s.trim()), price: '$$', rating: 5, reviews: 0, available: 'Recently added', bio: p.bio || 'Independent tailor on Stitch Connect.', color: '#536b64', photoKey: p.photoKey }))], [data.profiles])
  const filtered = useMemo(() => directory.filter(t =>
    (t.name + t.studio).toLowerCase().includes(search.toLowerCase()) &&
    (location === 'All locations' || t.location.includes(location)) &&
    (specialty === 'All specialities' || t.specialty.includes(specialty))
  ).sort((a, b) => sort === 'Highest rated' ? b.rating - a.rating : a.name.localeCompare(b.name)), [directory, search, location, specialty, sort])
  const favorite = (id: string) => setData({ ...data, favorites: data.favorites.includes(id) ? data.favorites.filter(f => f !== id) : [...data.favorites, id] })
  return <div className="page">
    <PageHead eyebrow="THE STITCH NETWORK" title="Find your perfect tailor" subtitle="Discover skilled makers selected for craft, service and distinctive point of view." />
    <div className="filter-bar">
      <label className="search-box"><Icon name="search" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by tailor or studio" /></label>
      <select value={location} onChange={e => setLocation(e.target.value)}><option>All locations</option><option>Lagos</option><option>Accra</option><option>London</option></select>
      <select value={specialty} onChange={e => setSpecialty(e.target.value)}><option>All specialities</option><option>Bridal</option><option>Suits</option><option>Eveningwear</option><option>Alterations</option></select>
      <select value={sort} onChange={e => setSort(e.target.value)}><option>Recommended</option><option>Highest rated</option></select>
    </div>
    <div className="results-line"><span>{filtered.length} tailors</span><span>Each tailor is independently verified</span></div>
    {filtered.length ? <div className="tailor-grid">{filtered.map((t, index) => <article className="tailor-card" key={t.id}>
      <button className={`favorite ${data.favorites.includes(t.id) ? 'saved' : ''}`} onClick={() => favorite(t.id)} aria-label="Save tailor"><Icon name="heart" fill={data.favorites.includes(t.id) ? 'currentColor' : 'none'} /></button>
      <button className={`tailor-visual v${index}`} onClick={() => openTailor(t.id)}>{t.photoKey ? <StoredImage imageKey={t.photoKey} alt={t.name} /> : <img className={`seeded-tailor portrait-${index % 3}`} src="/tailor-portraits.png" alt={`${t.name}, professional tailor`} />}<span>{t.available}</span></button>
      <div className="tailor-info"><div><small>{t.location} · {t.price}</small><h2>{t.name}</h2><p>{t.studio}</p></div><div className="rating"><Icon name="star" size={15} fill="currentColor" /> {t.rating} <span>({t.reviews})</span></div><div className="tags">{t.specialty.map(s => <span key={s}>{s}</span>)}</div><Button variant="secondary" onClick={() => openTailor(t.id)}>View profile</Button></div>
    </article>)}</div> : <Empty icon="search" title="No matching tailors" body="Try broadening your search or clearing a filter." />}
  </div>
}

function TailorProfile({ id, data, setData, go, beginOrder, toast }: { id: string; data: AppData; setData: (d: AppData) => void; go: (v: View) => void; beginOrder: () => void; toast: (s: string) => void }) {
  const custom = data.profiles.find(p => (p.id === id || (id === 'amara' && p.id === 'demo-tailor')) && p.role === 'tailor')
  const t = tailors.find(x => x.id === id) || (custom ? { id: custom.id, name: custom.name, studio: custom.business || custom.name, location: custom.location || 'Ghana', specialty: (custom.specialties || 'Made to measure').split(',').map(s => s.trim()), price: '$$', rating: 5, reviews: 0, available: 'Recently added', bio: custom.bio || 'Independent tailor on Stitch Connect.', color: '#536b64' } : tailors[0])
  const saved = data.favorites.includes(t.id)
  const [selectedDesign, setSelectedDesign] = useState<CatalogueItem | null>(null)
  const catalogue = data.catalogue.filter(item => item.tailorId === t.id || (t.id === 'amara' && item.tailorId === 'demo-tailor'))
  const profileIndex = Math.max(0, tailors.findIndex(x => x.id === t.id))
  return <div className="page profile-page">
    <button className="back-link" onClick={() => go('discover')}>← Back to discovery</button>
    <div className="profile-hero">
      <div className="profile-photo">{custom?.photoKey ? <StoredImage imageKey={custom.photoKey} alt={t.name} /> : <img className={`seeded-tailor portrait-${profileIndex}`} src="/tailor-portraits.png" alt={`${t.name}, professional tailor`} />}</div>
      <div className="profile-copy"><div className="eyebrow">{t.studio} · {t.location}</div><h1>{t.name}</h1><p className="profile-lede">{t.bio}</p><div className="profile-meta"><span><b>★ {t.rating}</b>{t.reviews} reviews</span><span><b>8 years</b>Experience</span><span><b>{t.price}</b>Typical pricing</span></div><div className="profile-actions"><Button onClick={beginOrder}>Request an order</Button><Button variant="secondary" onClick={() => go('messages')}><Icon name="message" /> Message</Button><button className={`icon-button ${saved ? 'saved' : ''}`} onClick={() => setData({ ...data, favorites: saved ? data.favorites.filter(x => x !== t.id) : [...data.favorites, t.id] })}><Icon name="heart" fill={saved ? 'currentColor' : 'none'} /></button></div></div>
    </div>
    <section className="storefront-catalogue"><div className="eyebrow">CLOTHING CATALOGUE</div><SectionTitle title="Designs available to customise" /><div className="catalogue-grid">{catalogue.length ? catalogue.map((item, index) => <article key={item.id}><button className={`catalogue-cover fallback-${index}`} onClick={() => setSelectedDesign(item)}>{item.imageKeys[0] ? <StoredImage imageKey={item.imageKeys[0]} alt={item.name} /> : <span>{item.name.charAt(0)}</span>}</button><small>{item.category}</small><h3>{item.name}</h3><p>{item.description}</p><b>{item.price}</b><Button variant="secondary" onClick={() => setSelectedDesign(item)}>View design</Button></article>) : <Empty icon="star" title="Catalogue coming soon" body="This tailor has not published requestable designs yet." />}</div></section>
    <div className="profile-columns">
      <section><div className="eyebrow">SELECTED WORK</div><h2>Crafted with intention</h2><div className="portfolio-grid"><div className="portfolio-piece dark">Structured eveningwear</div><div className="portfolio-piece image-piece">Private fitting</div><div className="portfolio-piece gold">Modern occasionwear</div></div></section>
      <aside><h3>At a glance</h3><dl><div><dt>Specialities</dt><dd>{t.specialty.join(', ')}</dd></div><div><dt>Availability</dt><dd className="success">{t.available}</dd></div><div><dt>Consultation</dt><dd>Complimentary online</dd></div><div><dt>Typical lead time</dt><dd>4–8 weeks</dd></div></dl><Button variant="light" onClick={() => toast('Consultation request saved')}>Request consultation</Button></aside>
    </div>
    <section className="reviews"><SectionTitle title="Client notes" /><blockquote>“The entire process felt considered and personal. Amara checked every detail and the fit was extraordinary.”<footer>— Nia K. · Eveningwear client</footer></blockquote></section>
    {selectedDesign && <DesignDetail item={selectedDesign} onClose={() => setSelectedDesign(null)} onRequest={() => { setSelectedDesign(null); beginOrder() }} />}
  </div>
}

function DesignDetail({ item, onClose, onRequest }: { item: CatalogueItem; onClose: () => void; onRequest: () => void }) {
  const [active, setActive] = useState(0)
  return <div className="modal-backdrop"><div className="design-detail"><button className="icon-button design-close" onClick={onClose}><Icon name="close" /></button><div className="design-gallery"><div className="design-main-image">{item.imageKeys[active] ? <StoredImage imageKey={item.imageKeys[active]} alt={item.name} /> : <span>{item.name.charAt(0)}</span>}</div>{item.imageKeys.length > 1 && <div className="design-thumbs">{item.imageKeys.map((key, index) => <button className={active === index ? 'active' : ''} onClick={() => setActive(index)} key={key}><StoredImage imageKey={key} alt={`${item.name} view ${index + 1}`} /></button>)}</div>}</div><div className="design-copy"><div className="eyebrow">{item.category}</div><h2>{item.name}</h2><p>{item.description}</p><h3>{item.price}</h3><dl><div><dt>Fit</dt><dd>{item.sizing}</dd></div><div><dt>Fabrics</dt><dd>{item.fabrics}</dd></div><div><dt>Colours</dt><dd>{item.colours}</dd></div><div><dt>Customisation</dt><dd>{item.customisation}</dd></div></dl><Button onClick={onRequest}>Request this design <Icon name="arrow" /></Button><Button variant="secondary" onClick={onClose}>Discuss modifications</Button></div></div></div>
}

function Empty({ icon, title, body, action, onAction }: { icon: string; title: string; body: string; action?: string; onAction?: () => void }) {
  return <div className="empty"><span><Icon name={icon} /></span><h3>{title}</h3><p>{body}</p>{action && <Button onClick={onAction}>{action}</Button>}</div>
}

function Messages({ data, setData, role, profile }: { data: AppData; setData: (d: AppData) => void; role: Role; profile: UserProfile }) {
  const [text, setText] = useState('')
  const [replying, setReplying] = useState(false)
  const [replyError, setReplyError] = useState('')
  const [lastPrompt, setLastPrompt] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const conversationMessages = data.messages?.length ? data.messages : starterData.messages
  const clientProfile = role === 'client' ? profile : data.profiles.find(p => p.role === 'client')
  const tailorProfile = role === 'tailor' ? profile : data.profiles.find(p => p.id === 'demo-tailor')
  const counterpart = role === 'client' ? tailorProfile : clientProfile
  const requestTailorReply = async (prompt: string, messages: Message[]) => {
    setReplying(true)
    setReplyError('')
    try {
      const response = await fetch('/api/tailor-reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          history: messages.slice(-12).map(message => ({ role: message.from, text: message.text })),
          tailor: counterpart?.name || 'your tailor',
        }),
      })
      const result = await response.json() as { reply?: string; error?: string }
      if (!response.ok || !result.reply) throw new Error(result.error || 'Your tailor could not respond.')
      setData({ ...data, messages: [...messages, { id: crypto.randomUUID(), from: 'tailor', text: result.reply, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }] })
    } catch (error) {
      setReplyError(error instanceof Error ? error.message : 'Your tailor could not respond. Please try again.')
    } finally {
      setReplying(false)
    }
  }
  const send = () => {
    const prompt = text.trim()
    if (!prompt || replying) return
    const outgoing: Message = { id: crypto.randomUUID(), from: role, text: prompt, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
    const messages = [...conversationMessages, outgoing]
    setData({ ...data, messages })
    setText('')
    setLastPrompt(prompt)
    if (role === 'client') void requestTailorReply(prompt, messages)
  }
  const attach = (file?: File) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setData({ ...data, messages: [...conversationMessages, { id: Date.now().toString(), from: role, text: 'Shared an image', image: String(reader.result), time: 'Now' }] })
    reader.readAsDataURL(file)
  }
  return <div className="page messages-page">
    <PageHead eyebrow="CONVERSATIONS" title="Messages" subtitle="Keep every detail of your project in one place." />
    <div className="messages-shell">
      <aside className="conversation-list"><label className="search-box"><Icon name="search" /><input placeholder="Search conversations" /></label><button className="active"><Avatar name={counterpart?.name || 'Stitch Connect user'} imageKey={counterpart?.photoKey} color="#9d6b53" /><span><b>{counterpart?.name || 'Stitch Connect user'}</b><small>Evening dress · SC-1042</small><p>{conversationMessages.at(-1)?.text}</p></span><time>09:49</time></button><button><Avatar name="Kwame Mensah" color="#4e6158" /><span><b>Kwame Mensah</b><small>Two-piece suit · SC-1031</small><p>Could you confirm your preference?</p></span></button></aside>
      <section className="chat">
        <header><Avatar name={counterpart?.name || 'Stitch Connect user'} imageKey={counterpart?.photoKey} color="#9d6b53" /><div><b>{counterpart?.name || 'Stitch Connect user'}</b><span><i /> Online · Evening dress</span><small className="ai-tailor-badge">AI-assisted tailor replies</small></div><button className="icon-button"><Icon name="chevron" /></button></header>
        <div className="message-history"><div className="date-divider">TODAY</div>{conversationMessages.map(m => <div key={m.id} className={`bubble ${m.from === role ? 'mine' : ''}`}>{m.image && <img src={m.image} alt="Local message attachment" />}<p>{m.text}</p><time>{m.time}</time></div>)}{replying && <div className="bubble tailor-thinking" aria-live="polite"><span><i /><i /><i /></span><p>{counterpart?.name || 'Your tailor'} is replying…</p></div>}{replyError && <div className="chat-error" role="alert"><span>{replyError}</span><button onClick={() => void requestTailorReply(lastPrompt, conversationMessages)}>Try again</button></div>}</div>
        <div className="composer"><input ref={fileRef} hidden type="file" accept="image/*" onChange={e => attach(e.target.files?.[0])} /><button onClick={() => fileRef.current?.click()}><Icon name="plus" /></button><input value={text} disabled={replying} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && send()} placeholder={replying ? 'Waiting for tailor reply…' : 'Write a message…'} /><Button onClick={send} disabled={replying || !text.trim()}><Icon name="arrow" /></Button></div>
      </section>
    </div>
  </div>
}

function MeasurementHub({ data, setData, onStart, openSession }: { data: AppData; setData: (d: AppData) => void; onStart: () => void; openSession: (s: Session) => void }) {
  const remove = async (id: string) => {
    if (confirm('Delete this measurement session and its locally stored images?')) {
      const session = data.sessions.find(s => s.id === id)
      await Promise.all(Object.values(session?.images || {}).filter(value => value?.startsWith('idb:')).map(value => deleteImage(value!.slice(4)).catch(() => undefined)))
      setData({ ...data, sessions: data.sessions.filter(s => s.id !== id) })
    }
  }
  return <div className="page">
    <PageHead eyebrow="YOUR FIT PROFILE" title="Measurements" subtitle="Capture, review and securely manage your measurement sessions." actions={<Button onClick={onStart}><Icon name="camera" /> New measurement</Button>} />
    <div className="measurement-intro-card">
      <div><div className="eyebrow">GUIDED 3-VIEW CAPTURE</div><h2>A better fit begins<br />with three simple views.</h2><p>We’ll guide you through front, side and back photos. In this prototype, results are simulated for testing and can be edited before sharing.</p><Button variant="light" onClick={onStart}>Start measurement <Icon name="arrow" /></Button></div>
      <div className="pose-trio">{['FRONT', 'SIDE', 'BACK'].map((p, i) => <div key={p}><PersonPose side={i === 1} back={i === 2} /><span>0{i + 1} / {p}</span></div>)}</div>
    </div>
    <section className="section"><SectionTitle title="Measurement history" /><div className="history-list">{data.sessions.map(s => <div className="history-row" key={s.id}><div className="history-icon"><Icon name="measure" /></div><div><span className="demo-label">DEMO · {s.status.toUpperCase()}</span><h3>{new Date(s.date).toLocaleDateString('en', { month: 'long', day: 'numeric', year: 'numeric' })}</h3><p>{s.id} · {s.edited.length ? `${s.edited.length} client edits` : 'No manual edits'}</p></div><div className="history-values"><span><b>{s.values['Chest / Bust']}</b> cm chest</span><span><b>{s.values.Waist}</b> cm waist</span><span><b>{s.values.Hip}</b> cm hip</span></div><Button variant="secondary" onClick={() => openSession(s)}>Review</Button><button className="icon-button danger" onClick={() => remove(s.id)} aria-label="Delete session"><Icon name="trash" /></button></div>)}</div></section>
    <div className="privacy-note"><Icon name="check" /><div><b>Your body images are sensitive and private.</b><p>In this prototype, photos remain in private IndexedDB storage in your browser and are not sent to Stitch Connect or third parties. Delete a session at any time to remove its associated images.</p></div></div>
  </div>
}

function PersonPose({ side = false, back = false }: { side?: boolean; back?: boolean }) {
  return <svg className={`person-pose ${side ? 'side' : ''} ${back ? 'back' : ''}`} viewBox="0 0 100 220" aria-hidden><circle cx="50" cy="22" r="15" /><path d={side ? 'M50 38 C62 48 63 83 58 111 L64 204 M48 39 C43 65 43 89 46 111 L38 204 M44 55 L27 111 M57 55 L72 111' : 'M41 40 C31 59 34 98 40 116 L34 205 M59 40 C69 59 66 98 60 116 L66 205 M39 53 L20 116 M61 53 L80 116'} /></svg>
}

function MeasurementFlow({ onClose, onSave }: { onClose: () => void; onSave: (s: Session) => void }) {
  const [screen, setScreen] = useState<'intro' | 'prep' | 'capture' | 'processing' | 'results'>('intro')
  const [stage, setStage] = useState<keyof Capture>('front')
  const [images, setImages] = useState<Capture>({})
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [session, setSession] = useState<Session | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const stopCamera = () => { streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null }
  useEffect(() => () => stopCamera(), [])
  useEffect(() => {
    if (screen === 'capture' && !preview) startCamera()
    else if (screen !== 'capture') stopCamera()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, stage, facing, preview])

  const startCamera = async () => {
    stopCamera(); setError('')
    if (!navigator.mediaDevices?.getUserMedia) return setError('Camera access is unavailable in this browser. Use a secure HTTPS connection or localhost.')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 1920 } }, audio: false })
      streamRef.current = stream
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play() }
    } catch (e) {
      const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'PermissionDeniedError')
      setError(denied ? 'Camera permission was denied. Open your browser site settings, allow camera access, then try again.' : 'We could not start your camera. Check that another app is not using it, then try again.')
    }
  }
  const capture = () => {
    const video = videoRef.current
    if (!video || video.videoWidth < 320 || video.videoHeight < 320) return setError('The camera image is not ready or is too small. Wait a moment and try again.')
    const canvas = document.createElement('canvas')
    const max = 960
    const scale = Math.min(1, max / video.videoHeight)
    canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return setError('Your browser could not process this frame.')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const sample = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let total = 0
    for (let i = 0; i < sample.length; i += 160) total += (sample[i] + sample[i + 1] + sample[i + 2]) / 3
    const brightness = total / (sample.length / 160)
    if (brightness < 28) return setError('This image appears too dark. Add more light in front of you and retake it.')
    setPreview(canvas.toDataURL('image/jpeg', .72)); stopCamera()
  }
  const confirmCapture = () => {
    const next = { ...images, [stage]: preview }; setImages(next); setPreview('')
    if (stage === 'front') setStage('side')
    else if (stage === 'side') setStage('back')
    else {
      setScreen('processing'); stopCamera()
      window.setTimeout(() => {
        const jitter = () => Math.round((Math.random() * 1.6 - .8) * 10) / 10
        const values = Object.fromEntries(Object.entries(initialValues).map(([k, v]) => [k, v + jitter()]))
        const result: Session = { id: `MS-${Math.floor(2000 + Math.random() * 7000)}`, date: new Date().toISOString(), values, original: { ...values }, images: next, edited: [], status: 'Simulated' }
        setSession(result); setScreen('results')
      }, 2200)
    }
  }
  const close = () => { stopCamera(); onClose() }
  if (screen === 'intro') return <div className="measurement-flow light-flow">
    <header><Logo /><button className="icon-button" onClick={close}><Icon name="close" /></button></header>
    <div className="flow-intro">
      <div className="flow-copy"><div className="eyebrow">AI-ASSISTED MEASUREMENT · PROTOTYPE</div><h1>Three views.<br />One better fit.</h1><p>Stitch Connect uses front, side and back body views as one measurement session. For this prototype, your images are processed locally and measurements are simulated.</p>
        <div className="requirement-list"><div><Icon name="check" /><span><b>Wear fitted clothing</b>Avoid loose layers that obscure your outline.</span></div><div><Icon name="check" /><span><b>Use a plain, well-lit space</b>Place the light in front of you, not behind.</span></div><div><Icon name="check" /><span><b>Ask someone to help</b>Position the device to show your full body.</span></div></div>
        <Button onClick={() => setScreen('prep')}>Prepare my camera <Icon name="arrow" /></Button>
        <small className="privacy-inline">Images stay on this device and are never made public.</small>
      </div>
      <div className="flow-poses">{['FRONT', 'SIDE', 'BACK'].map((x, i) => <div key={x}><PersonPose side={i === 1} back={i === 2} /><span>0{i + 1}</span><b>{x} VIEW</b></div>)}</div>
    </div>
  </div>
  if (screen === 'prep') return <div className="measurement-flow dark-flow">
    <header><Logo inverse /><button className="icon-button" onClick={close}><Icon name="close" /></button></header>
    <div className="prep-panel"><div className="eyebrow">BEFORE WE BEGIN</div><h1>Set up your space</h1><p>Take a moment to get these details right. Better inputs make the final measurement model more reliable.</p><div className="checklist">{['Bright, even lighting in front of you', 'Plain background with clear contrast', 'Entire body visible, including feet', 'Fitted clothing with no accessories', 'Arms slightly away from your torso', 'Camera steady at about waist height'].map((x, i) => <label key={x}><input type="checkbox" defaultChecked={i < 2} /><span><b>0{i + 1}</b>{x}</span></label>)}</div><div className="permission-box"><Icon name="camera" /><p><b>Camera permission required</b>Your browser will ask to use your camera on the next step. Choose “Allow” to continue.</p></div><Button variant="light" onClick={() => setScreen('capture')}>Allow camera & continue <Icon name="arrow" /></Button></div>
  </div>
  if (screen === 'capture') {
    const stageIndex = ['front', 'side', 'back'].indexOf(stage)
    return <div className="capture-flow">
      <header><button className="icon-button" aria-label={stageIndex ? 'Previous view' : 'Close measurement'} onClick={() => { if (!stageIndex) close(); else { setPreview(''); setError(''); setStage(stageIndex === 2 ? 'side' : 'front') } }}><Icon name={stageIndex ? 'chevron' : 'close'} /></button><div className="capture-progress">{['FRONT', 'SIDE', 'BACK'].map((x, i) => <span className={i <= stageIndex ? 'active' : ''} key={x}><i>{i < stageIndex ? '✓' : i + 1}</i>{x}</span>)}</div><button className="switch-button" onClick={() => { setPreview(''); setFacing(facing === 'environment' ? 'user' : 'environment') }}><Icon name="switch" /> Switch</button></header>
      <div className="camera-stage">
        {!preview ? <video ref={videoRef} autoPlay muted playsInline /> : <img src={preview} alt={`${stage} view preview`} />}
        {!preview && !error && <div className="silhouette-overlay"><PersonPose side={stage === 'side'} back={stage === 'back'} /></div>}
        <div className="capture-instruction"><span>0{stageIndex + 1} / 03</span><h2>{stage === 'front' ? 'Face the camera' : stage === 'side' ? 'Turn to your side' : 'Turn away from the camera'}</h2><p>{stage === 'front' ? 'Stand tall with feet hip-width apart and arms slightly away.' : stage === 'side' ? 'Keep your head level, feet together and arms relaxed.' : 'Stand naturally with your full body visible in the guide.'}</p></div>
        {error && <div className="camera-error"><b>Camera needs attention</b><p>{error}</p><Button variant="light" onClick={startCamera}>Try camera again</Button></div>}
        <div className="capture-controls">{preview ? <><Button variant="secondary" onClick={() => { setPreview(''); setError('') }}>Retake</Button><Button onClick={confirmCapture}>Use this photo <Icon name="check" /></Button></> : <button className="shutter" onClick={capture} aria-label={`Capture ${stage} view`}><span /></button>}</div>
      </div>
    </div>
  }
  if (screen === 'processing') return <div className="processing-screen"><Logo inverse /><div className="processing-ring"><PersonPose /></div><div className="eyebrow">SIMULATED MEASUREMENT ENGINE</div><h1>Preparing your demo results</h1><p>Checking all three confirmed images and creating a prototype measurement profile…</p><div className="loading-line"><i /></div><small>No body measurements are being calculated by a trained model.</small></div>
  if (screen === 'results' && session) return <MeasurementResults session={session} onChange={setSession} onSave={() => onSave(session)} onRetake={() => { setImages({}); setPreview(''); setStage('front'); setScreen('intro') }} onClose={close} />
  return null
}

function MeasurementResults({ session, onChange, onSave, onRetake, onClose }: { session: Session; onChange: (s: Session) => void; onSave: () => void; onRetake: () => void; onClose: () => void }) {
  const update = (key: string, value: number) => onChange({ ...session, values: { ...session.values, [key]: value }, edited: session.edited.includes(key) ? session.edited : [...session.edited, key] })
  return <div className="results-screen">
    <header><Logo /><div><Button variant="secondary" onClick={onRetake}>Retake session</Button><Button onClick={onSave}>Save profile</Button><button className="icon-button" onClick={onClose}><Icon name="close" /></button></div></header>
    <main>
      <div className="results-heading"><div><span className="demo-label">DEMO MEASUREMENTS — SIMULATED RESULTS</span><h1>Your measurement profile</h1><p>Session {session.id} · {new Date(session.date).toLocaleString()}</p></div><div className="simulation-notice"><Icon name="measure" /><p><b>Prototype results only</b>These measurements are generated for prototype testing and have not been calculated by the final trained measurement model.</p></div></div>
      <div className="results-grid">
        <section className="image-review"><h3>Confirmed views</h3><div>{(['front', 'side', 'back'] as const).map(x => <figure key={x}>{session.images[x] ? <CaptureImage value={session.images[x]!} alt={`${x} body view, private`} /> : <div><PersonPose side={x === 'side'} back={x === 'back'} /></div>}<figcaption>{x.toUpperCase()}</figcaption></figure>)}</div><p><Icon name="check" /> Stored privately in IndexedDB on this device</p></section>
        <section className="measurement-table"><div className="table-head"><div><h2>Measurements</h2><p>Values use centimetres. Select any value to edit it.</p></div><span>{session.edited.length} EDITED</span></div>{measurementLabels.map(label => <label key={label}><span>{label}<small>{session.edited.includes(label) ? 'CLIENT EDITED' : 'SIMULATED'}</small></span><div><input type="number" step=".1" value={session.values[label]} onChange={e => update(label, Number(e.target.value))} /><b>cm</b><Icon name="edit" size={15} /></div></label>)}</section>
      </div>
      <div className="result-actions"><p>Review these values with your tailor before production.</p><Button onClick={onSave}>Save measurement profile <Icon name="arrow" /></Button></div>
    </main>
  </div>
}

function OrderModal({ sessions, tailor, onClose, onSubmit }: { sessions: Session[]; tailor: string; onClose: () => void; onSubmit: (o: Order) => void }) {
  const [error, setError] = useState('')
  const [imageName, setImageName] = useState('')
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = new FormData(e.currentTarget)
    if (!f.get('category') || !f.get('description')) return setError('Choose a category and describe what you would like made.')
    onSubmit({ id: `SC-${Math.floor(1100 + Math.random() * 8000)}`, client: 'Maya Thompson', tailor, category: String(f.get('category')), description: String(f.get('description')), fabric: String(f.get('fabric')), measurementId: String(f.get('measurement')), status: 'Request submitted', date: new Date().toISOString().slice(0, 10) })
  }
  return <div className="modal-backdrop"><div className="order-modal"><header><div><div className="eyebrow">NEW CUSTOM ORDER</div><h2>Tell us what you envision</h2></div><button className="icon-button" onClick={onClose}><Icon name="close" /></button></header><form onSubmit={submit}><label className="field"><span>Tailor</span><input value={tailor} readOnly /></label><label className="field"><span>Clothing category</span><select name="category" defaultValue=""><option value="" disabled>Select a category</option><option>Evening dress</option><option>Bridal gown</option><option>Two-piece suit</option><option>Casual separates</option><option>Alterations</option></select></label><label className="field"><span>Describe your outfit</span><textarea name="description" placeholder="Silhouette, occasion, details, and how you want it to feel…" /></label><div className="form-two"><label className="field"><span>Fabric preference</span><select name="fabric"><option>Open to recommendations</option><option>Silk blend</option><option>Linen</option><option>Lightweight wool</option><option>Cotton</option></select></label><label className="field"><span>Measurement profile</span><select name="measurement">{sessions.map(s => <option value={s.id} key={s.id}>{s.id} · {new Date(s.date).toLocaleDateString()}</option>)}</select></label></div><label className="upload-box"><input type="file" accept="image/*" onChange={e => setImageName(e.target.files?.[0]?.name || '')} /><Icon name="plus" /><span><b>{imageName || 'Add design inspiration'}</b>{imageName ? 'Image attached locally' : 'JPG or PNG · kept on this device'}</span></label>{error && <div className="form-error">{error}</div>}<div className="modal-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit">Submit order request <Icon name="arrow" /></Button></div><p className="no-payment">No payment will be taken. Your tailor will review the request and provide a quotation separately.</p></form></div></div>
}

function Orders({ data, role, setData, create }: { data: AppData; role: Role; setData: (d: AppData) => void; create?: () => void }) {
  const [selected, setSelected] = useState(data.orders[0]?.id || '')
  const order = data.orders.find(o => o.id === selected)
  const update = (status: string) => setData({ ...data, orders: data.orders.map(o => o.id === selected ? { ...o, status } : o), notifications: [{ id: Date.now().toString(), title: 'Order updated', body: `${selected} is now ${status.toLowerCase()}.`, read: false }, ...data.notifications] })
  return <div className="page">
    <PageHead eyebrow={role === 'client' ? 'YOUR PROJECTS' : 'ORDER MANAGEMENT'} title={role === 'client' ? 'Orders' : 'Client orders'} subtitle={role === 'client' ? 'Follow every garment from first request to delivery.' : 'Review requests and keep clients informed at every stage.'} actions={role === 'client' && create ? <Button onClick={create}><Icon name="plus" /> New order</Button> : undefined} />
    {!data.orders.length ? <Empty icon="bag" title="No orders yet" body="Start with a tailor you love and share what you would like made." action="Discover tailors" /> : <div className="orders-layout">
      <div className="order-cards">{data.orders.map(o => <button className={selected === o.id ? 'active' : ''} onClick={() => setSelected(o.id)} key={o.id}><span className="status-pill">{o.status}</span><h3>{o.category}</h3><p>{role === 'client' ? o.tailor : o.client}</p><small>{o.id} · Submitted {new Date(o.date).toLocaleDateString()}</small><Icon name="chevron" /></button>)}</div>
      {order && <section className="order-detail"><div className="order-detail-head"><div><span className="demo-label">{order.id}</span><h2>{order.category}</h2><p>{role === 'client' ? `Made by ${order.tailor}` : `Requested by ${order.client}`}</p></div><span className="status-pill">{order.status}</span></div><div className="order-summary"><div><small>FABRIC</small><b>{order.fabric}</b></div><div><small>MEASUREMENTS</small><b>{order.measurementId}</b></div><div><small>QUOTE</small><b>Awaiting confirmation</b></div></div><div className="description-box"><small>CLIENT BRIEF</small><p>{order.description}</p></div><h3>Order progress</h3><div className="timeline">{orderStages.map((s, i) => { const current = orderStages.indexOf(order.status); return <div className={i <= current ? 'done' : ''} key={s}><i>{i < current ? '✓' : i + 1}</i><span><b>{s}</b>{i === current && <small>CURRENT STAGE</small>}</span></div> })}</div>{role === 'tailor' && <div className="tailor-order-actions"><label className="field"><span>Update production status</span><select value={order.status} onChange={e => update(e.target.value)}>{orderStages.map(s => <option key={s}>{s}</option>)}</select></label><Button variant="secondary" onClick={() => update('Awaiting measurement confirmation')}>Request clarification</Button><Button onClick={() => update('Accepted')}>Accept request</Button></div>}</section>}
    </div>}
  </div>
}

function ProfileSettings({ role, profile, data, setData, updateProfile, logout, toast }: { role: Role; profile: UserProfile; data: AppData; setData: (d: AppData) => void; updateProfile: (p: UserProfile) => void; logout: () => void; toast: (s: string) => void }) {
  const [unit, setUnit] = useState('cm')
  const [name, setName] = useState(profile.name)
  const [phone, setPhone] = useState(profile.phone)
  const saveDetails = () => {
    if (name.trim().length < 2) return toast('Enter your full name')
    const normalized = phone.replace(/\D/g, '').replace(/^0/, '')
    if (normalized !== profile.phone && prompt('Demo phone verification: enter code 123456') !== '123456') return toast('Phone number was not changed because verification was incomplete')
    updateProfile({ ...profile, name: name.trim(), phone: normalized })
    toast('Profile changes saved everywhere')
  }
  return <div className="page settings-page"><PageHead eyebrow="ACCOUNT & PRIVACY" title="Profile settings" subtitle="Manage your details, profile photograph, preferences and local data." /><div className="settings-layout"><aside><button className="active">Personal details</button><button>Measurements & units</button><button>Notifications</button><button>Privacy</button><button>Security & PIN</button></aside><div className="settings-panel"><section><h2>Personal details</h2><p>Keep your information current so {role === 'client' ? 'tailors can recognise you across projects.' : 'clients see consistent information on your storefront.'}</p><ProfilePhotoEditor profile={profile} onUpdate={updateProfile} toast={toast} /><div className="form-two"><Field label="Full name" value={name} onChange={e => setName(e.target.value)} /><label className="field"><span>Verified phone</span><div className="phone-field"><input value={profile.countryCode} readOnly /><input value={phone} onChange={e => setPhone(e.target.value)} /></div></label></div>{role === 'tailor' && <Field label="Business name" defaultValue={profile.business} onBlur={e => updateProfile({ ...profile, business: e.target.value })} />}<div className="verification-hint">Changing a phone number requires demo verification with code 123456.</div><Button onClick={saveDetails}>Save changes</Button></section><section><h2>Measurement preferences</h2><div className="setting-row"><span><b>Preferred unit</b><small>Used throughout measurement profiles</small></span><select value={unit} onChange={e => setUnit(e.target.value)}><option value="cm">Centimetres (cm)</option><option value="in">Inches (in)</option></select></div><Toggle label="Measurement review reminders" defaultChecked /><Toggle label="Order and production updates" defaultChecked /><Toggle label="New message notifications" defaultChecked /></section><section><h2>Security</h2><p>Your PIN is stored as a one-way hash in this browser. Use “Forgot PIN” from the sign-in screen to complete the simulated phone verification reset flow.</p><Button variant="secondary" onClick={() => toast('Sign out, then choose Forgot PIN to reset securely')}>Change PIN</Button></section><section className="danger-zone"><h2>Privacy & local data</h2><p>Private measurement photographs are separate from public profile and catalogue images. Clear all saved measurement sessions from this browser.</p><Button variant="secondary" onClick={() => { if (confirm('Delete every measurement session and image?')) { setData({ ...data, sessions: [] }); toast('Local measurement data deleted') } }}><Icon name="trash" /> Delete measurement data</Button></section><Button variant="secondary" onClick={logout}><Icon name="logout" /> Sign out</Button></div></div></div>
}
function ProfilePhotoEditor({ profile, onUpdate, toast }: { profile: UserProfile; onUpdate: (p: UserProfile) => void; toast: (s: string) => void }) {
  const [busy, setBusy] = useState(false)
  const upload = async (file?: File) => {
    if (!file) return
    const error = validateImage(file)
    if (error) return toast(error)
    setBusy(true)
    try {
      const key = await saveImage(file)
      if (profile.photoKey) await deleteImage(profile.photoKey)
      onUpdate({ ...profile, photoKey: key }); toast('Profile photograph updated')
    } catch { toast('The photograph could not be saved. Check browser storage permissions.') }
    finally { setBusy(false) }
  }
  const remove = async () => {
    if (!profile.photoKey || !confirm('Remove your profile photograph? Your default avatar will be shown instead.')) return
    await deleteImage(profile.photoKey).catch(() => undefined)
    onUpdate({ ...profile, photoKey: undefined }); toast('Profile photograph removed')
  }
  return <div className="profile-photo-editor"><Avatar large name={profile.name} color="#9d6b53" imageKey={profile.photoKey} /><div><b>Profile photograph</b><span>JPG, PNG or WebP · maximum 8 MB</span><div><label className="button secondary file-button">{busy ? 'Saving…' : profile.photoKey ? 'Change photograph' : 'Upload photograph'}<input disabled={busy} type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={e => upload(e.target.files?.[0])} /></label>{profile.photoKey && <button className="text-link danger-text" onClick={remove}>Remove</button>}</div></div></div>
}
function Toggle({ label, defaultChecked }: { label: string; defaultChecked?: boolean }) {
  return <label className="setting-row"><span><b>{label}</b><small>You can change this at any time</small></span><input type="checkbox" className="toggle" defaultChecked={defaultChecked} /></label>
}

function TailorHome({ data, go, profile }: { data: AppData; go: (v: View) => void; profile: UserProfile }) {
  const incoming = data.orders.filter(o => o.status === 'Request submitted' || o.status === 'Tailor reviewing')
  const completed = data.orders.filter(o => o.status === 'Delivered').length
  return <div className="page dashboard tailor-dashboard"><PageHead eyebrow="VIRTUAL WORKSHOP" title={`Good morning, ${profile.name.split(' ')[0]}.`} subtitle={`Welcome back to ${profile.business || 'your workshop'}.`} actions={<Button onClick={() => go('catalogue')}><Icon name="plus" /> Add catalogue design</Button>} /><div className="stat-grid"><div><small>INCOMING REQUESTS</small><b>{incoming.length}</b><span>{incoming.length} need a response</span></div><div><small>ACTIVE ORDERS</small><b>{data.orders.filter(o => !['Delivered', 'Request submitted'].includes(o.status)).length}</b><span>Across all production stages</span></div><div><small>AWAITING MEASUREMENTS</small><b>{data.orders.filter(o => o.status === 'Awaiting measurement confirmation').length}</b><button onClick={() => go('review')}>Review profiles →</button></div><div><small>COMPLETED ORDERS</small><b>{completed}</b><span className="success">Based on saved order data</span></div></div><div className="tailor-main-grid"><section className="section"><SectionTitle title="Requests needing attention" action="View all" onAction={() => go('requests')} />{data.orders.map(o => <div className="request-row" key={o.id}><Avatar name={o.client} color="#755d53" /><div><span className="status-pill">{o.status}</span><h3>{o.client}</h3><p>{o.category} · {o.id}</p></div><div className="request-meta"><small>SUBMITTED</small>{new Date(o.date).toLocaleDateString()}</div><div className="request-meta"><small>MEASUREMENTS</small><span className="success">Available</span></div><button className="icon-button" onClick={() => go('orders')}><Icon name="chevron" /></button></div>)}</section><aside className="agenda"><div className="eyebrow">WORKSHOP SHORTCUTS</div><h2>Keep work moving</h2>{[['01', 'Catalogue', `${data.catalogue.filter(i => i.tailorId === profile.id || (profile.id === 'demo-tailor' && i.tailorId === 'amara')).length} published designs`], ['02', 'Messages', `${data.messages.length} conversation updates`], ['03', 'Measurements', `${data.sessions.length} client profiles`]].map((a, i) => <button key={a[0]} onClick={() => go((['catalogue', 'messages', 'review'] as View[])[i])}><b>{a[0]}</b><p><strong>{a[1]}</strong>{a[2]}</p></button>)}</aside></div><section className="section"><SectionTitle title="Production overview" /><div className="production-bars">{['Accepted', 'In production', 'Ready', 'Delivered'].map(s => { const count = data.orders.filter(o => o.status === s).length; return <div key={s}><span>{s}</span><b>{count}</b><i><em style={{ width: `${Math.min(100, count * 25)}%` }} /></i></div> })}</div></section></div>
}

function TailorReview({ data, setData, toast }: { data: AppData; setData: (d: AppData) => void; toast: (s: string) => void }) {
  const [selected, setSelected] = useState(data.sessions[0]?.id || '')
  const session = data.sessions.find(s => s.id === selected)
  const [corrections, setCorrections] = useState<Measurements>({})
  if (!session) return <div className="page"><PageHead title="Measurement reviews" /><Empty icon="measure" title="Nothing to review" body="Client measurement profiles will appear here." /></div>
  const confirmReview = () => {
    setData({ ...data, sessions: data.sessions.map(s => s.id === selected ? { ...s, values: { ...s.values, ...corrections }, status: 'Reviewed' as const, notes: 'Reviewed and confirmed by tailor.' } : s), notifications: [{ id: Date.now().toString(), title: 'Measurements confirmed', body: 'Amara reviewed your measurement profile.', read: false }, ...data.notifications] }); toast('Measurements confirmed and client notified')
  }
  return <div className="page review-page"><PageHead eyebrow="CLIENT FIT PROFILES" title="Measurement review" subtitle="Compare simulated, client-edited and tailor-confirmed values before production." /><div className="review-layout"><aside><div className="eyebrow">PENDING REVIEW</div>{data.sessions.map(s => <button className={selected === s.id ? 'active' : ''} key={s.id} onClick={() => setSelected(s.id)}><Avatar name={data.profiles.find(p => p.role === 'client')?.name || 'Client'} imageKey={data.profiles.find(p => p.role === 'client')?.photoKey} color="#755d53" /><span><b>{data.profiles.find(p => p.role === 'client')?.name || 'Client'}</b><small>{s.id} · {new Date(s.date).toLocaleDateString()}</small></span><i /></button>)}</aside><section className="review-workspace"><header><div><span className="demo-label">SIMULATED SOURCE DATA</span><h2>{data.profiles.find(p => p.role === 'client')?.name || 'Client'}</h2><p>{session.id} · submitted measurement profile</p></div><Button variant="secondary">Message client</Button></header><div className="review-images">{(['front', 'side', 'back'] as const).map(x => <figure key={x}>{session.images[x] ? <CaptureImage value={session.images[x]!} alt={`${x} view, private client measurement`} /> : <PersonPose side={x === 'side'} back={x === 'back'} />}<figcaption>{x.toUpperCase()} VIEW</figcaption></figure>)}</div><div className="comparison-head"><div><h3>Measurement comparison</h3><p>Enter only values that need professional correction.</p></div><div className="legend"><span>● Simulated</span><span>● Client edited</span><span>● Tailor confirmed</span></div></div><div className="comparison-table"><div className="comparison-row table-labels"><span>MEASUREMENT</span><span>ORIGINAL</span><span>CLIENT VALUE</span><span>TAILOR VALUE</span></div>{measurementLabels.map(label => <div className="comparison-row" key={label}><b>{label}</b><span>{session.original[label]} cm</span><span className={session.edited.includes(label) ? 'client-edit' : ''}>{session.values[label]} cm {session.edited.includes(label) && <small>EDITED</small>}</span><label><input type="number" step=".1" placeholder={String(session.values[label])} value={corrections[label] ?? ''} onChange={e => setCorrections({ ...corrections, [label]: Number(e.target.value) })} /><b>cm</b></label></div>)}</div><label className="field"><span>Review notes</span><textarea placeholder="Add a fitting note or explain any correction…" /></label><div className="review-actions"><Button variant="secondary" onClick={() => toast('New measurement request sent')}>Request new measurement</Button><Button onClick={confirmReview}><Icon name="check" /> Confirm reviewed measurements</Button></div></section></div></div>
}

type DraftImage = { id: string; key?: string; file?: File; url?: string }
function CatalogueManager({ data, setData, profile, toast }: { data: AppData; setData: (d: AppData) => void; profile: UserProfile; toast: (s: string) => void }) {
  const [editing, setEditing] = useState<CatalogueItem | 'new' | null>(null)
  const ids = profile.id === 'demo-tailor' ? [profile.id, 'amara'] : [profile.id]
  const items = data.catalogue.filter(item => ids.includes(item.tailorId))
  const remove = async (item: CatalogueItem) => {
    if (!confirm(`Delete “${item.name}” from your public catalogue? Existing orders keep their historical details.`)) return
    await Promise.all(item.imageKeys.map(key => deleteImage(key).catch(() => undefined)))
    setData({ ...data, catalogue: data.catalogue.filter(i => i.id !== item.id) }); toast('Design removed from the public catalogue')
  }
  return <div className="page"><PageHead eyebrow="VIRTUAL WORKSHOP" title="My Catalogue" subtitle="Manage requestable designs shown on your public storefront." actions={<Button onClick={() => setEditing('new')}><Icon name="plus" /> Add new design</Button>} />{items.length ? <div className="catalogue-management">{items.map((item, index) => <article key={item.id}><div className={`catalogue-manager-cover fallback-${index}`}>{item.imageKeys[0] ? <StoredImage imageKey={item.imageKeys[0]} alt={item.name} /> : <span>{item.name.charAt(0)}</span>}<span className="published-badge">PUBLISHED</span></div><div><small>{item.category}</small><h3>{item.name}</h3><p>{item.description}</p><b>{item.price}</b><div className="management-actions"><Button variant="secondary" onClick={() => setEditing(item)}><Icon name="edit" /> Edit</Button><button className="icon-button danger" onClick={() => remove(item)}><Icon name="trash" /></button></div></div></article>)}</div> : <Empty icon="star" title="Your catalogue is ready for its first design" body="Add photographs, pricing, fabrics and customisation details. Published designs become available to clients immediately." action="Add new design" onAction={() => setEditing('new')} />}{editing && <CatalogueEditor item={editing === 'new' ? undefined : editing} profile={profile} onClose={() => setEditing(null)} onSave={item => { const exists = data.catalogue.some(i => i.id === item.id); setData({ ...data, catalogue: exists ? data.catalogue.map(i => i.id === item.id ? item : i) : [item, ...data.catalogue] }); setEditing(null); toast(exists ? 'Catalogue design updated publicly' : 'Design published to your storefront') }} toast={toast} />}</div>
}

function CatalogueEditor({ item, profile, onClose, onSave, toast }: { item?: CatalogueItem; profile: UserProfile; onClose: () => void; onSave: (item: CatalogueItem) => void; toast: (s: string) => void }) {
  const [images, setImages] = useState<DraftImage[]>(() => (item?.imageKeys || []).map(key => ({ id: key, key })))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const addImages = (files: FileList | null) => {
    if (!files) return
    const incoming: DraftImage[] = []
    for (const file of Array.from(files)) {
      const issue = validateImage(file)
      if (issue) { setError(`${file.name}: ${issue}`); continue }
      incoming.push({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) })
    }
    setImages(current => [...current, ...incoming]); if (incoming.length) setError('')
  }
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= images.length) return
    const next = [...images]; [next[index], next[target]] = [next[target], next[index]]; setImages(next)
  }
  const removeImage = (index: number) => setImages(images.filter((_, i) => i !== index))
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const form = new FormData(e.currentTarget)
    const name = String(form.get('name') || '').trim()
    if (!name || !form.get('category') || !form.get('description')) return setError('Add a design name, category and description.')
    if (!images.length) return setError('Add at least one design photograph before publishing.')
    setSaving(true); setError('')
    try {
      const imageKeys = await Promise.all(images.map(image => image.key ? image.key : saveImage(image.file!)))
      const removed = (item?.imageKeys || []).filter(key => !imageKeys.includes(key))
      await Promise.all(removed.map(key => deleteImage(key).catch(() => undefined)))
      onSave({ id: item?.id || crypto.randomUUID(), tailorId: item?.tailorId || profile.id, name, category: String(form.get('category')), description: String(form.get('description')), price: String(form.get('price') || 'Price on request'), sizing: String(form.get('sizing') || 'Custom measurements'), fabrics: String(form.get('fabrics') || 'Discuss with tailor'), colours: String(form.get('colours') || 'Custom colours'), customisation: String(form.get('customisation') || 'Made to measure'), imageKeys, createdAt: item?.createdAt || new Date().toISOString() })
    } catch { setError('Images could not be saved. Check available browser storage and try again.'); setSaving(false) }
  }
  return <div className="modal-backdrop"><div className="catalogue-editor"><header><div><div className="eyebrow">{item ? 'EDIT PUBLISHED DESIGN' : 'NEW CATALOGUE DESIGN'}</div><h2>{item ? item.name : 'Create a requestable design'}</h2></div><button className="icon-button" onClick={onClose}><Icon name="close" /></button></header><form onSubmit={submit}><div className="editor-grid"><div><Field name="name" label="Design name" defaultValue={item?.name} placeholder="e.g. Aster Evening Gown" /><label className="field"><span>Clothing category</span><select name="category" defaultValue={item?.category || ''}><option value="" disabled>Select category</option>{['Dresses', 'Traditional wear', 'Office wear', 'Casual wear', 'Bridal wear', "Men's clothing", "Children's clothing", 'Special occasion outfits'].map(c => <option key={c}>{c}</option>)}</select></label><label className="field"><span>Description</span><textarea name="description" defaultValue={item?.description} placeholder="Describe the silhouette, details and occasion…" /></label><div className="form-two"><Field name="price" label="Indicative price or range" defaultValue={item?.price} placeholder="GHS 1,800–2,400" /><Field name="sizing" label="Sizing" defaultValue={item?.sizing || 'Custom measurements'} /></div><div className="form-two"><Field name="fabrics" label="Fabric options" defaultValue={item?.fabrics} placeholder="Linen, silk, cotton" /><Field name="colours" label="Colour options" defaultValue={item?.colours} placeholder="Navy, ivory, custom" /></div><Field name="customisation" label="Customisation details" defaultValue={item?.customisation} placeholder="Sleeves, length, neckline…" /></div><div className="catalogue-upload-panel"><h3>Design photographs</h3><p>Upload multiple JPG, PNG or WebP images, up to 8 MB each. The first image is the public cover.</p><label className="upload-box"><input type="file" multiple accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={e => addImages(e.target.files)} /><Icon name="plus" /><span><b>Select photographs</b>Images are saved in IndexedDB when you publish</span></label><div className="draft-gallery">{images.map((image, index) => <figure key={image.id}>{image.key ? <StoredImage imageKey={image.key} alt={`Design photograph ${index + 1}`} /> : <img src={image.url} alt={`New design preview ${index + 1}`} />}<figcaption>{index === 0 ? 'COVER' : `IMAGE ${index + 1}`}</figcaption><div><button type="button" disabled={index === 0} onClick={() => move(index, -1)}>←</button><button type="button" disabled={index === images.length - 1} onClick={() => move(index, 1)}>→</button><button type="button" onClick={() => removeImage(index)}><Icon name="trash" size={14} /></button></div></figure>)}</div>{images.length > 0 && <div className="catalogue-preview"><small>PUBLIC CARD PREVIEW</small><h3>{(document.querySelector<HTMLInputElement>('[name="name"]')?.value || item?.name || 'Your design')}</h3><span>{images.length} photograph{images.length === 1 ? '' : 's'} ready</span></div>}</div></div>{error && <div className="form-error">{error}</div>}<footer><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving images…' : item ? 'Save changes' : 'Publish design'} <Icon name="arrow" /></Button></footer></form></div></div>
}

function Portfolio({ data, setData, toast }: { data: AppData; setData: (d: AppData) => void; toast: (s: string) => void }) {
  const add = async (file?: File) => {
    if (!file) return
    const error = validateImage(file)
    if (error) return toast(error)
    try {
      const key = await saveImage(file)
      setData({ ...data, portfolio: [...data.portfolio, { id: Date.now().toString(), title: file.name.replace(/\.[^.]+$/, ''), category: 'Uncategorised', image: `idb:${key}` }] }); toast('Portfolio item saved')
    } catch { toast('Portfolio image could not be saved') }
  }
  const remove = async (id: string) => { if (confirm('Delete this portfolio item?')) { const item = data.portfolio.find(p => p.id === id); if (item?.image?.startsWith('idb:')) await deleteImage(item.image.slice(4)).catch(() => undefined); setData({ ...data, portfolio: data.portfolio.filter(p => p.id !== id) }) } }
  const edit = (id: string) => { const item = data.portfolio.find(p => p.id === id); const title = prompt('Portfolio title', item?.title); if (title?.trim()) { const category = prompt('Category', item?.category) || item?.category || 'Uncategorised'; setData({ ...data, portfolio: data.portfolio.map(p => p.id === id ? { ...p, title: title.trim(), category } : p) }); toast('Portfolio details updated') } }
  return <div className="page"><PageHead eyebrow="YOUR CRAFT" title="Portfolio" subtitle="Show prospective clients the quality and range of your completed work. Portfolio pieces remain separate from requestable catalogue designs." actions={<label className="button primary file-button"><Icon name="plus" /> Add new work<input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={e => add(e.target.files?.[0])} /></label>} /><div className="portfolio-management">{data.portfolio.map((p, i) => <article key={p.id}><div className={`portfolio-image p${i}`}>{p.image ? <CaptureImage value={p.image} alt={p.title} /> : <span>{p.title.charAt(0)}</span>}<div><button onClick={() => edit(p.id)}><Icon name="edit" /></button><button onClick={() => remove(p.id)}><Icon name="trash" /></button></div></div><span>{p.category}</span><h3>{p.title}</h3><p>Completed work · Portfolio showcase</p></article>)}<label className="add-portfolio"><input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={e => add(e.target.files?.[0])} /><Icon name="plus" /><b>Add portfolio item</b><span>Upload a completed garment photograph</span></label></div></div>
}

function Feedback({ data, setData, toast }: { data: AppData; setData: (d: AppData) => void; toast: (s: string) => void }) {
  const [overall, setOverall] = useState(0), [ease, setEase] = useState(0), [comment, setComment] = useState('')
  const submit = () => { if (!overall || !ease) return toast('Please choose both ratings'); setData({ ...data, feedback: [...data.feedback, { overall, ease, comment }] }); setComment(''); toast('Thank you — your feedback was saved locally') }
  return <div className="page feedback-page"><PageHead eyebrow="EARLY ACCESS RESEARCH" title="Help shape Stitch Connect" subtitle="Your feedback helps us make custom clothing more accessible and the measurement flow easier to use." /><div className="feedback-card"><h2>How was your experience?</h2><Rating label="Overall experience" value={overall} setValue={setOverall} /><Rating label="Ease of use" value={ease} setValue={setEase} /><label className="field"><span>Measurement workflow feedback</span><textarea value={comment} onChange={e => setComment(e.target.value)} placeholder="What felt clear? Where did you have difficulty? What should we improve?" /></label><label className="field"><span>Biggest difficulty encountered</span><select><option>No significant difficulty</option><option>Camera positioning</option><option>Understanding the instructions</option><option>Finding a tailor</option><option>Creating an order</option></select></label><Button onClick={submit}>Submit feedback</Button><p>{data.feedback.length} response{data.feedback.length === 1 ? '' : 's'} saved on this device.</p></div></div>
}
function Rating({ label, value, setValue }: { label: string; value: number; setValue: (n: number) => void }) {
  return <div className="rating-field"><span>{label}</span><div>{[1, 2, 3, 4, 5].map(n => <button className={n <= value ? 'active' : ''} onClick={() => setValue(n)} key={n}>★</button>)}</div><small>{value ? ['Very poor', 'Poor', 'Okay', 'Good', 'Excellent'][value - 1] : 'Select a rating'}</small></div>
}

export default function App() {
  const [data, setData, dataLoaded] = usePersistentData()
  const [profileId, setProfileId] = useState<string | null>(null)
  const [sessionLoaded, setSessionLoaded] = useState(false)
  useEffect(() => {
    const saved = localStorage.getItem('stitch-connect-profile')
    const oldRole = localStorage.getItem('stitch-connect-role')
    setProfileId(saved || (oldRole === 'tailor' ? 'demo-tailor' : oldRole === 'client' ? 'demo-client' : null))
    setSessionLoaded(true)
  }, [])
  const [view, setView] = useState<View>('home')
  const [tailorId, setTailorId] = useState('amara')
  const [measurementFlow, setMeasurementFlow] = useState(false)
  const [openResult, setOpenResult] = useState<Session | null>(null)
  const [orderModal, setOrderModal] = useState(false)
  const [toast, setToast] = useState('')
  const profile = data.profiles.find(p => p.id === profileId)
  const role = profile?.role || null
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(''), 3000); return () => clearTimeout(t) } }, [toast])
  const login = async (country: string, phone: string, pin: string) => {
    const match = data.profiles.find(p => fullPhone(p.countryCode, p.phone) === fullPhone(country, phone))
    if (!match) return 'No account was found for that phone number.'
    const valid = match.pinHash === 'demo' ? pin === '1234' : match.pinHash === await hashPin(pin)
    if (!valid) return 'That PIN is not correct. Try again or reset it.'
    setProfileId(match.id); localStorage.setItem('stitch-connect-profile', match.id); localStorage.removeItem('stitch-connect-role'); setView('home'); setToast(`Welcome back, ${match.name.split(' ')[0]}`)
    return ''
  }
  const register = (newProfile: UserProfile) => {
    setData({ ...data, profiles: [...data.profiles, newProfile] }); setProfileId(newProfile.id); localStorage.setItem('stitch-connect-profile', newProfile.id); setView('home'); setToast(`Welcome to Stitch Connect, ${newProfile.name.split(' ')[0]}`)
  }
  const resetPin = async (country: string, phone: string, pin: string) => {
    const match = data.profiles.find(p => fullPhone(p.countryCode, p.phone) === fullPhone(country, phone))
    if (!match) return 'No account was found for that phone number.'
    const pinHash = await hashPin(pin)
    setData({ ...data, profiles: data.profiles.map(p => p.id === match.id ? { ...p, pinHash } : p) })
    return ''
  }
  const updateProfile = (next: UserProfile) => setData({ ...data, profiles: data.profiles.map(p => p.id === next.id ? next : p) })
  const logout = () => { setProfileId(null); localStorage.removeItem('stitch-connect-profile'); localStorage.removeItem('stitch-connect-role'); setView('home') }
  const go = (v: View) => { setView(v); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const saveSession = async (s: Session) => {
    try {
      const images = await persistCaptures(s.images)
      setData({ ...data, sessions: [{ ...s, images }, ...data.sessions.filter(existing => existing.id !== s.id)] })
      setMeasurementFlow(false); setOpenResult(null); setView('measurements'); setToast('Measurement profile and private images saved locally')
    } catch {
      setToast('The private images could not be saved. Check browser storage and try again.')
    }
  }
  const submitOrder = (o: Order) => { const namedOrder = { ...o, client: profile?.name || o.client }; setData({ ...data, orders: [namedOrder, ...data.orders], notifications: [{ id: Date.now().toString(), title: 'Order request sent', body: `${o.tailor} will review your ${o.category.toLowerCase()} request.`, read: false }, ...data.notifications] }); setOrderModal(false); setView('orders'); setToast('Order request submitted') }
  if (!dataLoaded || !sessionLoaded) return <div className="app-loading"><Logo /><span>Preparing your workspace…</span></div>
  if (!profile || !role) return <><Auth data={data} onLogin={login} onRegister={register} onReset={resetPin} /><Toast message={toast} /></>
  if (measurementFlow) return <><MeasurementFlow onClose={() => setMeasurementFlow(false)} onSave={saveSession} /><Toast message={toast} /></>
  if (openResult) return <MeasurementResults session={openResult} onChange={setOpenResult} onSave={() => saveSession(openResult)} onRetake={() => { setOpenResult(null); setMeasurementFlow(true) }} onClose={() => setOpenResult(null)} />
  let content: ReactNode
  if (role === 'client') {
    if (view === 'home') content = <ClientHome go={go} data={data} profile={profile} />
    else if (view === 'discover') content = <Discover data={data} setData={setData} openTailor={id => { setTailorId(id); setView('tailor') }} />
    else if (view === 'tailor') content = <TailorProfile id={tailorId} data={data} setData={setData} go={go} beginOrder={() => setOrderModal(true)} toast={setToast} />
    else if (view === 'messages') content = <Messages data={data} setData={setData} role={role} profile={profile} />
    else if (view === 'measurements') content = <MeasurementHub data={data} setData={setData} onStart={() => setMeasurementFlow(true)} openSession={setOpenResult} />
    else if (view === 'orders') content = <Orders data={data} role={role} setData={setData} create={() => setOrderModal(true)} />
    else if (view === 'feedback') content = <Feedback data={data} setData={setData} toast={setToast} />
    else content = <ProfileSettings role={role} profile={profile} data={data} setData={setData} updateProfile={updateProfile} logout={logout} toast={setToast} />
  } else {
    if (view === 'home') content = <TailorHome data={data} go={go} profile={profile} />
    else if (view === 'orders' || view === 'requests') content = <Orders data={data} role={role} setData={setData} />
    else if (view === 'clients') content = <div className="page"><PageHead eyebrow="CLIENT DIRECTORY" title="Clients" subtitle="People with active or historical work in your workshop." /><div className="mini-tailors">{Array.from(new Set(data.orders.map(o => o.client))).map(name => <button key={name} onClick={() => go('orders')}><Avatar name={name} color="#755d53" /><span><b>{name}</b><small>{data.orders.filter(o => o.client === name).length} order records</small></span><Icon name="chevron" /></button>)}</div></div>
    else if (view === 'review') content = <TailorReview data={data} setData={setData} toast={setToast} />
    else if (view === 'messages') content = <Messages data={data} setData={setData} role={role} profile={profile} />
    else if (view === 'catalogue') content = <CatalogueManager data={data} setData={setData} profile={profile} toast={setToast} />
    else if (view === 'portfolio') content = <Portfolio data={data} setData={setData} toast={setToast} />
    else if (view === 'feedback') content = <Feedback data={data} setData={setData} toast={setToast} />
    else content = <ProfileSettings role={role} profile={profile} data={data} setData={setData} updateProfile={updateProfile} logout={logout} toast={setToast} />
  }
  return <><AppShell role={role} profile={profile} view={view} setView={go} logout={logout} notifications={data.notifications} markRead={() => setData({ ...data, notifications: data.notifications.map(n => ({ ...n, read: true })) })}>{content}</AppShell>{orderModal && <OrderModal sessions={data.sessions} tailor={tailors.find(t => t.id === tailorId)?.name || data.profiles.find(p => p.id === tailorId)?.name || tailors[0].name} onClose={() => setOrderModal(false)} onSubmit={submitOrder} />}<Toast message={toast} /></>
}
