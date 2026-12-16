/**
 * M5 camera measurement (spec §1): intro, live camera with photo checks, results and save, and the
 * Keep my photos upload. Ported from the prototype (CaptureFlow, LiveCamera, useSpeaker) with the
 * M5 D-list. Photos stay in memory only and are cleared when the screen closes (SEC-101).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import { en, type MessageKey } from '../../i18n/en'
import { errorText } from '../../lib/api'
import { type Attempt, KEEP_PHOTOS_VERSION, logAttempt, saveCameraSet, uploadResearchPhoto } from '../../lib/camera'
import { clearDraft, draftOwner, readDraft, saveDraft } from '../../lib/cameraDraft'
import { codesFor, GROUPS, inRange, parseValue, showValue, type SetKind, type Values } from '../../lib/measureCatalogue'
import { useSession } from '../../lib/session'
import { fmt, Sheet, toast, TopBar } from '../../ui/chrome'
import { Icon } from '../../ui/Icon'
import { groupKey, useUnit, type MeasureTarget } from '../measurements/Measurements'
import { checkInput, LIMITS, readOutput, stateOf, type AnthroOutput } from './contract'
import { BodymFailed, bodymBytes, bodymOn, canRunHere, MANIFEST_SHA256, personFor, READY_KEY as BODYM_READY, startBodym, stopBodym, type FailKind } from './bodym'
import { FLAG_KEYS, refusalText, retakeText, warningText, type Mapped } from './bodymText'
import { DARK_LUMA, judge, meanLuma, VIEWS, type PhotoProblem, type Pt, type Shot, type ViewId } from './estimate'
import { hideFaces, hidePreviewHead, type Box } from './faceHide'
import { LIVE_CAMERA } from './mode'
import { loadTools, totalBytes, type Tools } from './vision'

/** Everything the camera downloads once: Body M with its runtime, and MediaPipe for the live guidance. */
const DOWNLOAD_MB = Math.round((bodymBytes + totalBytes) / 1e6)

const LABEL_MAX = 60
const LEAN_MAX = 5

type Tilt = { beta: number; gamma: number } | null
/** A taken photo: the pose and outline for the engine, the picture (memory only) and the phone's angle. */
interface Taken extends Shot {
  canvas: HTMLCanvasElement
  tilt: Tilt
}
type Reason = PhotoProblem | 'none'

const reasonOf = (shot: Shot, p: PhotoProblem): Reason => (p === 'outline' && (!shot.mask || shot.pts.length < 33) ? 'none' : p)
/**
 * The only check on a taken photo before Body M: enough light. Body M cuts out the body with its own
 * tool and refuses a bad outline with its own reasons. The old outline check (estimate-v0) is no longer
 * used here: its sizes were never kept, and on many devices the pose tool's outline came back empty, so
 * it refused clear photos ("could not see your outline"; owner's test photos, 2026-12-11).
 */
const lightProblem = (luma: number): PhotoProblem | null => (luma < DARK_LUMA ? 'dark' : null)
const clear = (c: HTMLCanvasElement) => {
  c.width = 0
  c.height = 0
}
const inFrame = () => {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

/** Shows a canvas from memory (no image file or address is made). */
/** A photo shown on screen, always with the head covered (owner, 2026-12-12). */
function CanvasView({ canvas, mirror, pts }: { canvas: HTMLCanvasElement; mirror: boolean; pts: Pt[] | null | 'covered' }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = ref.current
    if (!box) return
    const c = document.createElement('canvas')
    c.width = canvas.width
    c.height = canvas.height
    c.getContext('2d', { willReadFrequently: true })?.drawImage(canvas, 0, 0)
    if (pts !== 'covered') hidePreviewHead(c, pts)
    box.appendChild(c)
    return () => {
      box.removeChild(c)
      clear(c)
    }
  }, [canvas, pts])
  return <div ref={ref} className={'cam-shot' + (mirror ? ' mirror' : '')} />
}

// ---------- voice ----------

function useSpeaker(lang: 'en' | 'fr', on: boolean) {
  const muted = useRef(!on)
  const last = useRef({ text: '', at: 0, forced: false })
  const say = useCallback(
    (text: string, force = false) => {
      if (muted.current || !('speechSynthesis' in window)) return
      const now = Date.now()
      if (!force) {
        if (last.current.text === text && now - last.current.at < 6000) return
        if (window.speechSynthesis.speaking && now - last.current.at < 2800) return
      }
      last.current = { text, at: now, forced: force }
      window.speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.lang = lang === 'fr' ? 'fr-FR' : 'en-GB'
      u.rate = 0.95
      window.speechSynthesis.speak(u)
    },
    [lang],
  )
  const mute = useCallback((on: boolean) => {
    muted.current = on
    if (on && 'speechSynthesis' in window) window.speechSynthesis.cancel()
  }, [])
  /** Stops a correction the person has already followed ("Step back…" once they have stepped back). */
  const hush = useCallback(() => {
    if (!last.current.forced && 'speechSynthesis' in window && window.speechSynthesis.speaking) {
      window.speechSynthesis.cancel()
      last.current = { text: '', at: 0, forced: false }
    }
  }, [])
  return { say, mute, hush }
}

// ---------- level (owner, Q3): shown, recorded, never blocks ----------

function useTilt(enabled: boolean) {
  const now = useRef<Tilt>(null)
  const [lean, setLean] = useState<number | null>(null)
  useEffect(() => {
    if (!enabled) return
    const on = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return
      now.current = { beta: Math.round(e.beta), gamma: Math.round(e.gamma) }
      setLean(Math.round(Math.max(Math.abs(90 - Math.abs(e.beta)), Math.abs(e.gamma))))
    }
    window.addEventListener('deviceorientation', on)
    return () => window.removeEventListener('deviceorientation', on)
  }, [enabled])
  return { now, lean }
}

/** iPhone asks for motion access, and only inside a tap. Elsewhere the sensor simply works or is absent. */
async function askMotion(): Promise<boolean> {
  const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent
  if (!D) return false
  if (!D.requestPermission) return true
  return D.requestPermission()
    .then((r) => r === 'granted')
    .catch(() => false)
}

// ---------- the flow ----------

type Step = 'intro' | 'download' | 'camera' | 'measuring' | 'cannot' | 'results'
/** Why the camera cannot run: a failed check or download, the phone (O4), or Body M switched off (F41). */
type Cannot = FailKind | 'off'
type Labels = Record<string, string>

const toJpeg = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('photo'))), 'image/jpeg', 0.95))

/** Body M's sentences in our own words (AD-48); an unknown sentence is shown as written. */
function useModelText() {
  const { t } = useI18n()
  return useCallback(
    (m: Mapped | null, raw: string) => {
      if (!m) return raw
      const vars: Record<string, string> = { ...m.vars }
      if (m.name) {
        const key = `m.${m.name.code}`
        vars.name = m.name.code && key in en ? t(key as MessageKey) : m.name.label.charAt(0).toUpperCase() + m.name.label.slice(1)
      }
      if (vars.view) vars.view = t(`cam.view.${vars.view}` as MessageKey)
      for (const k of ['where', 'level'])
        if (vars[k]) vars[k] = vars[k].split(' and ').map((lv) => (`bm.lv.${lv}` in en ? t(`bm.lv.${lv}` as MessageKey) : lv)).join(t('bm.and'))
      return fmt(t(m.key), vars)
    },
    [t],
  )
}

export function CameraPage({ client }: { client?: MeasureTarget }) {
  const { t } = useI18n()
  const [, navigate] = useLocation()
  const session = useSession()
  const me = session.profile!
  const tell = (outcome: Attempt, reason: string | null = null, engine?: string) => logAttempt(outcome, reason, session.accessToken(), engine)
  const reasonCode = (reasons: string[]) => (reasons[0] ? (refusalText(reasons[0]).text?.key ?? 'other') : null)
  const set: SetKind = client ? client.set : me.gender_set === 'male' ? 'men' : 'women'
  const home = client ? `/clients/${client.kind}/${client.id}` : '/measurements'
  const byHand = client ? `${home}/sets/new` : '/measurements/new'
  const [step, setStep] = useState<Step>('intro')
  const [intro, setIntro] = useState<IntroAnswers | null>(null)
  const [shots, setShots] = useState<Partial<Record<ViewId, Taken>>>({})
  const [todo, setTodo] = useState<ViewId[]>([...VIEWS])
  const [out, setOut] = useState<AnthroOutput | null>(null)
  const [refused, setRefused] = useState<string[]>([])
  const [on, setOn] = useState<boolean | null>(null)
  const [labels, setLabels] = useState<Labels>({})
  const [cannot, setCannot] = useState<Cannot>('run')
  const [phase, setPhase] = useState<MeasurePhase>('prepare')
  const owner = draftOwner(me.id, client)
  const shotsRef = useRef(shots)
  useEffect(() => {
    let live = true
    void bodymOn().then((b) => live && setOn(b))
    // The Body M worker (and its memory) ends with the camera screen.
    return () => {
      live = false
      stopBodym()
    }
  }, [])
  useEffect(() => {
    shotsRef.current = shots
  }, [shots])

  // Photos are cleared when the screen closes, saved or not (SEC-101).
  useEffect(
    () => () => {
      for (const s of Object.values(shotsRef.current)) if (s) clear(s.canvas)
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    },
    [],
  )

  const back = (reasons: string[], views: ViewId[]) => {
    setRefused(reasons)
    setTodo(views.length ? views : [...VIEWS])
    setStep('camera')
  }
  const bodymViews = (reasons: string[]) => [...new Set(reasons.map((r) => refusalText(r).view).filter((v): v is 'front' | 'side' => !!v))]

  // M8: front and side photos to Body M in its Web Worker; tilt is kept with the set, never sent (O2).
  const work = async (all: Partial<Record<ViewId, Taken>>, a: IntroAnswers) => {
    const front = all.front
    const side = all.side
    if (!front || !side) return
    setPhase('prepare')
    setStep('measuring')
    try {
      const b = startBodym()
      setLabels(await b.ready)
      const [f, sd] = await Promise.all([toJpeg(front.canvas), toJpeg(side.canvas)])
      setPhase('measure')
      const r = await b.measure(f, sd, personFor(set, a))
      if (!r.ok) {
        tell('refused', reasonCode(r.reasons))
        return back(r.reasons, bodymViews(r.reasons))
      }
      accept(r.doc)
    } catch (e) {
      stopBodym()
      tell('failed', e instanceof BodymFailed ? e.kind : 'run')
      setCannot(e instanceof BodymFailed ? e.kind : 'run')
      setStep('cannot')
    }
  }

  const accept = (raw: unknown) => {
    const read = readOutput(JSON.parse(JSON.stringify(raw)))
    if (!read.ok) {
      tell('failed', 'result')
      toast(t('cam.err.result'))
      setStep('intro')
      return
    }
    const state = stateOf(read.out)
    // Back to the failing photos with every reason (spec §1.6).
    if (state === 'refused') {
      tell('refused', reasonCode(read.out.retake.reasons), read.out.model_version)
      return back(read.out.retake.reasons, bodymViews(read.out.retake.reasons))
    }
    tell(state === 'retake' ? 'retake' : 'measured', null, read.out.model_version)
    setRefused([])
    setOut(read.out)
    setStep('results')
  }

  const taken = (list: Taken[]) => {
    const all = { ...shots }
    for (const s of list) {
      const old = all[s.view]
      if (old) clear(old.canvas)
      all[s.view] = s
    }
    setShots(all)
    void work(all, intro!)
  }
  const leave = () => setStep(Object.keys(shots).length === VIEWS.length && out ? 'results' : 'intro')

  if (step === 'camera' && intro?.source === 'gallery')
    return (
      <GalleryPick
        key={todo.join()}
        views={todo}
        reasons={refused}
        onCancel={leave}
        onManual={() => navigate(byHand)}
        onDone={taken}
      />
    )

  if (step === 'camera' && intro)
    return (
      <LiveCamera
        key={todo.join()}
        views={todo}
        intro={intro}
        tailor={!!client}
        reasons={refused}
        onCancel={leave}
        onManual={() => navigate(byHand)}
        onDone={taken}
      />
    )

  if (step === 'download')
    return (
      <BodymDownload
        onBack={() => setStep('intro')}
        onManual={() => navigate(byHand)}
        onReady={(l) => {
          setLabels(l)
          setStep('camera')
        }}
        onFail={(k) => {
          setCannot(k)
          setStep('cannot')
        }}
      />
    )

  if (step === 'measuring') return <Measuring phase={phase} />

  if (step === 'cannot')
    return (
      <div className="page fade-in">
        <TopBar onBack={() => setStep('intro')} title={t(LIVE_CAMERA ? 'meas.live' : 'up.tile')} />
        <div className="pad form">
          <p>{t(cannot === 'integrity' ? 'cam.err.files' : cannot === 'download' ? 'cam.err.load' : cannot === 'off' ? 'bm.off' : 'bm.weak')}</p>
        </div>
        <div className="foot">
          <button className="btn primary" onClick={() => navigate(byHand)}>
            {t('cam.byHand')}
          </button>
        </div>
      </div>
    )

  if (step === 'results' && intro && out)
    return (
      <Results
        labels={labels}
        client={client}
        set={set}
        intro={intro}
        out={out}
        shots={shots}
        onRetake={(v) => {
          setTodo(v ? [v] : [...VIEWS])
          setStep('camera')
        }}
        onSaved={() => {
          clearDraft(owner)
          navigate(home)
        }}
        onDiscard={() => {
          clearDraft(owner)
          navigate(home)
        }}
      />
    )

  return (
    <Intro
      client={client}
      owner={owner}
      initial={intro}
      ready={on !== null}
      onCancel={() => navigate(home)}
      onManual={() => navigate(byHand)}
      onStart={(a) => {
        setIntro(a)
        setTodo([...VIEWS])
        setRefused([])
        // F41: Body M switched off; O4: a phone that cannot run it. Both go to entry by hand.
        if (!on || !canRunHere()) {
          setCannot(on ? 'run' : 'off')
          return setStep('cannot')
        }
        // O3: first use asks before downloading.
        if (localStorage.getItem(BODYM_READY) !== MANIFEST_SHA256) return setStep('download')
        // Already downloaded: open it from the phone's cache while the photos are taken.
        void startBodym().ready.then(setLabels, () => {})
        setStep('camera')
      }}
    />
  )
}

// ---------- measuring progress (M8 §11.2) ----------

type MeasurePhase = 'prepare' | 'measure'
/** Where the bar stands when Body M starts, and how quickly it then fills (Body M reports no progress). */
const PREPARE_END = 15
const MEASURE_TAU_MS = 6000
const BAR_MAX = 95

/** The bar's share (0–100) at `ms` into a phase: the stage is real, the movement inside it is by time. */
export function measureShare(phase: MeasurePhase, ms: number) {
  if (phase === 'prepare') return Math.min(PREPARE_END - 1, 3 + ms / 250)
  return Math.min(BAR_MAX, PREPARE_END + (BAR_MAX - PREPARE_END) * (1 - Math.exp(-ms / MEASURE_TAU_MS)))
}
/** The stage shown for a share: preparing, front photo, side photo, sizes. */
export function measureStage(share: number): 'prepare' | 'front' | 'side' | 'sizes' {
  return share < PREPARE_END ? 'prepare' : share < 40 ? 'front' : share < 65 ? 'side' : 'sizes'
}

/** Processing screen: a bar and the current stage, so the person can see the work going on. */
function Measuring({ phase }: { phase: MeasurePhase }) {
  const { t } = useI18n()
  const [share, setShare] = useState(() => measureShare(phase, 0))
  useEffect(() => {
    const since = Date.now()
    const id = window.setInterval(() => setShare((was) => Math.max(was, measureShare(phase, Date.now() - since))), 200)
    return () => window.clearInterval(id)
  }, [phase])
  const stage = measureStage(share)
  return (
    <div className="page fade-in">
      <div className="pad form center-msg up-measuring">
        <h2 className="serif">{t('up.measuring')}</h2>
        <progress max={100} value={Math.round(share)} aria-label={t('up.measuring')} />
        <p role="status">{t(`up.stage.${stage}` as MessageKey)}</p>
        <p className="muted">{t('up.wait')}</p>
      </div>
    </div>
  )
}

// ---------- intro (spec §1.2) ----------

export interface IntroAnswers {
  heightCm: number
  heightKind: 'measured' | 'stated'
  weightKg: number | null
  weightKind: 'scale' | 'stated' | null
  voice: boolean
  keep: boolean
  motion: boolean
  /** Photos from the camera, or picked from the gallery (owner, 2026-12-10: everyone can upload). */
  source: 'camera' | 'gallery'
}

function Intro({
  client,
  owner,
  initial,
  ready,
  onStart,
  onCancel,
  onManual,
}: {
  client?: MeasureTarget
  /** Where the answers are kept while the person tries the camera or measures by hand (`cameraDraft`). */
  owner: string
  initial: IntroAnswers | null
  /** The app's settings have arrived (whether Body M is on). */
  ready: boolean
  onStart: (a: IntroAnswers) => void
  onCancel: () => void
  onManual: () => void
}) {
  const { t, lang } = useI18n()
  const { unit, show } = useUnit()
  // This visit's answers first, then what was typed earlier in this tab (owner, 2026-12-11).
  const [draft] = useState(() => (initial ? null : readDraft(owner)))
  const from = initial ?? draft
  const [height, setHeight] = useState(from?.heightCm ? show(from.heightCm) : '')
  const [heightKind, setHeightKind] = useState<'measured' | 'stated'>(from?.heightKind ?? 'measured')
  const [weight, setWeight] = useState(from?.weightKg ? String(from.weightKg) : '')
  const [weightKind, setWeightKind] = useState<'scale' | 'stated'>(from?.weightKind ?? 'scale')
  const [voice, setVoice] = useState(from?.voice ?? true)
  const [keep, setKeep] = useState(from?.keep ?? false)
  const [error, setError] = useState('')
  useEffect(() => {
    saveDraft(owner, {
      heightCm: height.trim() ? parseValue(height, unit) : null,
      heightKind,
      weightKg: weight.trim() ? parseValue(weight, 'cm') : null,
      weightKind,
      voice,
      keep,
    })
  }, [owner, height, unit, heightKind, weight, weightKind, voice, keep])
  const u = t(`meas.unit.${unit}` as MessageKey)
  const name = client?.name

  const start = async (source: 'camera' | 'gallery' = 'camera') => {
    setError('')
    const h = parseValue(height, unit)
    const w = weight.trim() ? parseValue(weight, 'cm') : null
    if (h === null) return setError(fmt(t('cam.needHeight'), { min: show(LIMITS.height.min), max: show(LIMITS.height.max), unit: u }))
    if (weight.trim() && w === null) return setError(fmt(t('cam.needWeight'), { min: LIMITS.weight.min, max: LIMITS.weight.max }))
    const bad = checkInput(h, w)
    if (bad === 'height') return setError(fmt(t('cam.needHeight'), { min: show(LIMITS.height.min), max: show(LIMITS.height.max), unit: u }))
    if (bad === 'weight') return setError(fmt(t('cam.needWeight'), { min: LIMITS.weight.min, max: LIMITS.weight.max }))
    // Speaking once inside the tap unlocks the voice on iPhone; motion access is asked inside the tap too.
    const camera = source === 'camera'
    if (camera && voice && 'speechSynthesis' in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance(' '))
    const motion = camera ? await askMotion() : false
    void loadTools().catch(() => {})
    onStart({ heightCm: h, heightKind, weightKg: w, weightKind: w === null ? null : weightKind, voice, keep, motion, source })
  }

  const seg = <T extends string>(value: T, options: [T, MessageKey][], pick: (v: T) => void) => (
    <div className="segment inline">
      {options.map(([v, k]) => (
        <button key={v} type="button" className={value === v ? 'on' : ''} onClick={() => pick(v)}>
          {t(k)}
        </button>
      ))}
    </div>
  )

  return (
    <div className="page fade-in">
      <TopBar onBack={onCancel} title={name ? fmt(t('clients.measureTitle'), { name }) : t(LIVE_CAMERA ? 'meas.live' : 'up.tile')} />
      <div className="pad form">
        <h1 className="serif h1">{t(LIVE_CAMERA ? 'cam.title' : 'up.title')}</h1>
        {LIVE_CAMERA ? (
          <>
            <p className="muted">{name ? fmt(t('cam.introTailor'), { name }) : t('cam.intro')}</p>
            <p className="cam-adult">{t('cam.adults')}</p>
            <ul className="checklist">
              <li>{t('cam.check.clothes')}</li>
              <li>{t('cam.check.space')}</li>
              <li>{t(name ? 'cam.check.phoneTailor' : 'cam.check.phone')}</li>
            </ul>
          </>
        ) : (
          <>
            <p className="muted">{name ? fmt(t('up.introTailor'), { name }) : t('up.intro')}</p>
            <p className="cam-adult">{t('up.adults')}</p>
            <ul className="checklist">
              <li>{t('cam.check.clothes')}</li>
              <li>{t('up.check.wall')}</li>
              <li>{t('up.check.phone')}</li>
            </ul>
          </>
        )}
        <label className="field">
          <span>{name ? fmt(t('cam.heightOf'), { name }) : t('cam.height')}</span>
          <span className="inline-unit big">
            <input value={height} inputMode="decimal" placeholder={unit === 'cm' ? '165' : '65'} onChange={(e) => setHeight(e.target.value.replace(/[^\d.,]/g, ''))} />
            <em>{u}</em>
          </span>
          <small className="hint">{t('cam.heightHint')}</small>
        </label>
        {seg(heightKind, [['measured', 'cam.heightMeasured'], ['stated', 'cam.heightStated']], setHeightKind)}
        <label className="field">
          <span>{t('cam.weight')}</span>
          <span className="inline-unit">
            <input value={weight} inputMode="decimal" placeholder="–" onChange={(e) => setWeight(e.target.value.replace(/[^\d.,]/g, ''))} />
            <em>kg</em>
          </span>
        </label>
        {weight.trim() !== '' && seg(weightKind, [['scale', 'cam.weightScale'], ['stated', 'cam.weightStated']], setWeightKind)}
        {LIVE_CAMERA && (
          <button type="button" className={'toggle-row' + (voice ? ' on' : '')} onClick={() => setVoice(!voice)}>
            <Icon name={voice ? 'sound' : 'mute'} />
            <span>
              <b>{t('cam.voice')}</b>
              <small>{voice ? t(lang === 'fr' ? 'cam.voiceOnFr' : 'cam.voiceOnEn') : t('cam.voiceOff')}</small>
            </span>
            <span className="switch-pill" />
          </button>
        )}
        {name ? (
          // Measuring someone else: the tailor reads the agreement aloud and records the person's own answer
          // (security review, finding 2; owner decision 2026-12-12).
          <div className="consent-box">
            <p className="kicker">{fmt(t('cam.keepReadKicker'), { name })}</p>
            <p>{t('cam.keepStatement')}</p>
            <label className="check">
              <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
              <span>{fmt(t('cam.keepAgreed'), { name })}</span>
            </label>
            <p className="muted small">{t('cam.keepNoNeed')}</p>
          </div>
        ) : (
          <label className="check">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            <span>
              {t('cam.keep')} <small>{t('cam.keepWithdraw')}</small>
            </span>
          </label>
        )}
        {error && <p className="error">{error}</p>}
      </div>
      <div className="foot">
        {LIVE_CAMERA ? (
          <>
            <button className="btn primary" onClick={() => void start()} disabled={!height.trim() || !ready}>
              <Icon name="camera" size={18} /> {t('cam.start')}
            </button>
            <button className="btn ghost" onClick={() => void start('gallery')} disabled={!height.trim() || !ready}>
              <Icon name="image" size={18} /> {t('pick.start')}
            </button>
          </>
        ) : (
          <button className="btn primary" onClick={() => void start('gallery')} disabled={!height.trim() || !ready}>
            <Icon name="image" size={18} /> {t('up.start')}
          </button>
        )}
        <button className="btn ghost" onClick={onManual}>
          {t('cam.byHand')}
        </button>
      </div>
    </div>
  )
}

// ---------- live camera (spec §1.3, §1.4) ----------

type Phase = 'loading' | 'live' | 'rejected' | 'error'
/** How long a problem must last before the guide says it (frames come every ~70 ms). */
const ISSUE_HOLD_MS = 700
type Say = 'start' | 'startTailor' | 'still' | 'got' | 'done' | `issue.${string}` | `intro.${ViewId}`

function LiveCamera({
  views,
  intro,
  tailor,
  reasons,
  onDone,
  onCancel,
  onManual,
}: {
  views: ViewId[]
  intro: IntroAnswers
  tailor: boolean
  reasons: string[]
  onDone: (shots: Taken[]) => void
  onCancel: () => void
  onManual: () => void
}) {
  const { t, lang } = useI18n()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [progress, setProgress] = useState(0)
  const [problem, setProblem] = useState('')
  const [idx, setIdx] = useState(0)
  const [caption, setCaption] = useState('')
  const [count, setCount] = useState<number | null>(null)
  const [mutedUi, setMutedUi] = useState(!intro.voice)
  const [rejected, setRejected] = useState<{ canvas: HTMLCanvasElement; reason: Reason } | null>(null)
  const { say, mute, hush } = useSpeaker(lang, intro.voice)
  const { now: tilt, lean } = useTilt(intro.motion)
  const resume = useRef<() => void>(() => {})
  const text = useCallback((k: Say) => t(`cam.say.${k}` as MessageKey), [t])
  const front = !tailor

  useEffect(() => {
    let stopped = false
    let paused = false
    let stream: MediaStream | null = null
    let raf = 0
    let lastRun = 0
    let goodSince = 0
    let countStart = 0
    let shownCount: number | null = null
    let shownCaption = ''
    let pauseUntil = 0
    // An issue is said only once it has lasted ISSUE_HOLD_MS, so one shaky frame does not change the instruction.
    let pending: string | null = null
    let pendingSince = 0
    let view = 0
    let delivered = false
    let gone = false
    const taken: Taken[] = []
    const trail: { t: number; x: number; y: number }[] = []
    const small = document.createElement('canvas')
    small.width = 36
    small.height = 64

    const show = (key: Say, speak = true, force = false) => {
      const s = text(key)
      if (s !== shownCaption) {
        shownCaption = s
        setCaption(s)
      }
      if (speak) say(s, force)
    }
    const setCountUi = (n: number | null) => {
      if (n !== shownCount) {
        shownCount = n
        setCount(n)
        if (n) say(String(n), true)
      }
    }
    const stop = () => {
      stopped = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach((x) => x.stop())
    }

    const begin = async () => {
      let tools: Tools
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no media'), { name: 'NoMedia' })
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: front ? 'user' : 'environment', // M8: Body M's cut-out tool wants the photo's short side at 1024 px or more.
          width: { ideal: 1080 }, height: { ideal: 1920 } },
          audio: false,
        })
      } catch (e) {
        if (stopped) return
        const name = (e as { name?: string } | null)?.name ?? ''
        setProblem(
          t(
            (name === 'NotAllowedError' || name === 'SecurityError') && inFrame()
              ? 'cam.err.frame'
              : name === 'NotAllowedError'
                ? 'cam.err.denied'
                : name === 'NotFoundError'
                  ? 'cam.err.none'
                  : name === 'NoMedia'
                    ? 'cam.err.browser'
                    : 'cam.err.start',
          ),
        )
        setPhase('error')
        return
      }
      if (stopped) return stream.getTracks().forEach((x) => x.stop())
      const video = videoRef.current!
      video.srcObject = stream
      await video.play().catch(() => {})
      try {
        tools = await loadTools(setProgress)
      } catch (e) {
        if (stopped) return
        setProblem(t((e as Error).name === 'IntegrityError' ? 'cam.err.files' : 'cam.err.load'))
        setPhase('error')
        return
      }
      if (stopped) return
      setPhase('live')
      show(tailor ? 'startTailor' : 'start', true, true)
      pauseUntil = performance.now() + 4500
      setTimeout(() => !stopped && show(`intro.${views[0]}`, true, true), 4200)

      const next = (at: number) => {
        goodSince = 0
        countStart = 0
        trail.length = 0
        if (view < views.length - 1) {
          view += 1
          setIdx(view)
          show('got', true, true)
          pauseUntil = at + 3200
          setTimeout(() => !stopped && show(`intro.${views[view]}`, true, true), 1100)
        } else {
          show('done', true, true)
          stop()
          setTimeout(() => {
            if (gone) return
            delivered = true
            onDone(taken)
          }, 600)
        }
      }
      resume.current = () => {
        goodSince = 0
        countStart = 0
        trail.length = 0
        pauseUntil = performance.now() + 2500
        paused = false
        setPhase('live')
        show(`intro.${views[view]}`, true, true)
      }

      const tick = () => {
        if (stopped) return
        raf = requestAnimationFrame(tick)
        if (paused || video.readyState < 2) return
        const at = performance.now()
        if (at - lastRun < 70) return
        lastRun = at
        tools.pose.detectForVideo(video, at, (res) => {
          if (stopped || paused) return
          const raw = res.landmarks[0]
          const P: Pt[] | null = raw ? raw.map((p) => ({ x: p.x, y: p.y, v: p.visibility ?? 1 })) : null
          if (at < pauseUntil) return
          const id = views[view]
          const issue = judge(id, P, res.landmarks.length)
          if (issue) {
            goodSince = 0
            countStart = 0
            setCountUi(null)
            if (issue !== pending) {
              pending = issue
              pendingSince = at
            }
            if (at - pendingSince >= ISSUE_HOLD_MS) show(`issue.${issue}`)
            return
          }
          if (pending) {
            pending = null
            hush()
          }
          const pts = P as Pt[]
          const cx = (pts[23].x + pts[24].x) / 2
          const cy = (pts[23].y + pts[24].y) / 2
          trail.push({ t: at, x: cx, y: cy })
          while (trail.length && at - trail[0].t > 800) trail.shift()
          if (trail.some((p) => Math.abs(p.x - cx) > 0.02 || Math.abs(p.y - cy) > 0.02)) {
            countStart = 0
            setCountUi(null)
            show('still')
            return
          }
          if (!goodSince) goodSince = at
          if (!countStart && at - goodSince > 600) {
            countStart = at
            show('still', false)
          }
          if (!countStart) return
          const left = 3 - Math.floor((at - countStart) / 1000)
          if (left > 0) return setCountUi(left)
          setCountUi(null)
          const canvas = document.createElement('canvas')
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          canvas.getContext('2d')!.drawImage(video, 0, 0)
          const sctx = small.getContext('2d', { willReadFrequently: true })!
          sctx.drawImage(canvas, 0, 0, small.width, small.height)
          const luma = meanLuma(sctx.getImageData(0, 0, small.width, small.height).data)
          const shot: Taken = { view: id, pts, mask: null, w: canvas.width, h: canvas.height, canvas, tilt: intro.motion ? tilt.current : null }
          const bad = lightProblem(luma)
          if (bad) {
            paused = true
            const reason = reasonOf(shot, bad)
            setRejected((old) => {
              if (old) clear(old.canvas)
              return { canvas, reason }
            })
            setPhase('rejected')
            say(t(`cam.reject.${reason}` as MessageKey), true)
            return
          }
          taken.push(shot)
          next(at)
        })
      }
      raf = requestAnimationFrame(tick)
    }
    void begin()
    return () => {
      gone = true
      stop()
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
      // Photos not handed over (closed mid-way) are cleared here (SEC-101).
      if (!delivered) for (const s of taken) clear(s.canvas)
      setRejected((old) => {
        if (old) clear(old.canvas)
        return null
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleMute = () => {
    mute(!mutedUi)
    setMutedUi(!mutedUi)
  }
  const again = () => {
    if (rejected) clear(rejected.canvas)
    setRejected(null)
    resume.current()
  }

  const view = views[idx]
  return (
    <div className="cam">
      <video ref={videoRef} className={'cam-video' + (front ? '' : ' back')} playsInline muted />
      <div className="cam-top">
        <button className="icon-btn light" onClick={onCancel} aria-label={t('common.close')}>
          <Icon name="close" />
        </button>
        <div className="cam-steps">
          {views.map((v, i) => (
            <span key={v} className={i < idx ? 'done' : i === idx ? 'on' : ''}>
              {i < idx ? <Icon name="check" size={13} /> : null}
              {t(`cam.view.${v}` as MessageKey)}
            </span>
          ))}
        </div>
        <button className="icon-btn light" onClick={toggleMute} aria-label={t(mutedUi ? 'cam.voiceTurnOn' : 'cam.voiceTurnOff')}>
          <Icon name={mutedUi ? 'mute' : 'sound'} />
        </button>
      </div>
      {phase === 'live' && lean !== null && (
        <div className={'cam-level' + (lean > LEAN_MAX ? ' lean' : '')} role="status">
          {t(lean > LEAN_MAX ? 'cam.levelLean' : 'cam.levelOk')}
        </div>
      )}
      {phase === 'live' && (
        <svg className="cam-guide" viewBox="0 0 120 240" aria-hidden="true">
          {view === 'side' ? (
            <path d="M60 14a13 13 0 110 26 13 13 0 010-26zM55 44h11l4 32 2 52-4 46 2 52H58l-4-52-2-46-2-52z" />
          ) : (
            <path d="M60 14a13 13 0 110 26 13 13 0 010-26zM40 46h40l14 54-8 3-8-32v52l4 62H70l-10-58-10 58H38l4-62V71l-8 32-8-3z" />
          )}
        </svg>
      )}
      {phase === 'rejected' && rejected && (
        <div className="cam-reject">
          <CanvasView canvas={rejected.canvas} mirror={front} pts={null} />
        </div>
      )}
      {count !== null && <div className="cam-count">{count}</div>}
      <div className="cam-caption">
        {phase === 'loading' && (
          <>
            <span className="spinner light" />
            <p>{progress > 0 && progress < 1 ? fmt(t('cam.downloading'), { pct: Math.round(progress * 100) }) : t('cam.loading')}</p>
            {reasons.length > 0 && <ReasonList reasons={reasons} />}
          </>
        )}
        {phase === 'live' && <p>{caption}</p>}
        {phase === 'rejected' && rejected && (
          <>
            <p>{t(`cam.reject.${rejected.reason}` as MessageKey)}</p>
            <div className="cam-actions">
              <button className="btn primary slim" onClick={again}>
                {t('cam.again')}
              </button>
            </div>
          </>
        )}
        {phase === 'error' && (
          <>
            <p>{problem}</p>
            <div className="cam-actions">
              {inFrame() && (
                <button className="btn primary slim" onClick={() => window.open(window.location.href, '_blank', 'noopener')}>
                  {t('cam.ownTab')}
                </button>
              )}
              <button className="btn ghost slim" onClick={onManual}>
                {t('cam.byHand')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ---------- photos from the gallery (owner, 2026-12-10) ----------

/** Older than this, the person is reminded that the body may have changed. Never blocks. */
const OLD_DAYS = 90
const DAY_MS = 24 * 3600 * 1000
/** Body M's cut-out wants the short side at 1024 px or more; very large photos are scaled down to this long side. */
const MAX_SIDE = 2560

/** Runs the pose tool on one still picture (IMAGE mode), then puts it back for the live camera. */
async function poseOf(tools: Tools, canvas: HTMLCanvasElement) {
  await tools.pose.setOptions({ runningMode: 'IMAGE' })
  try {
    let pts: Pt[] | null = null
    let people = 0
    tools.pose.detect(canvas, (res) => {
      people = res.landmarks.length
      const raw = res.landmarks[0]
      pts = raw ? raw.map((p) => ({ x: p.x, y: p.y, v: p.visibility ?? 1 })) : null
    })
    return { pts: pts as Pt[] | null, people }
  } finally {
    await tools.pose.setOptions({ runningMode: 'VIDEO' }).catch(() => {})
  }
}

/** The picked file, upright (phone photos carry their turn in EXIF), in a canvas kept in memory only. */
async function canvasOf(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return c
}

/** Upload order (owner, 2026-12-11: front first, then side and back, M8 §11). */
const UPLOAD_ORDER: readonly ViewId[] = ['front', 'side', 'back']
const THUMB_W = 120

/** A small copy of a photo for the step row, with the head covered (memory only, cleared with the screen, SEC-101). */
const thumbOf = (c: HTMLCanvasElement, P: Pt[] | null) => {
  const s = document.createElement('canvas')
  s.width = THUMB_W
  s.height = Math.round((THUMB_W * c.height) / Math.max(1, c.width))
  s.getContext('2d', { willReadFrequently: true })?.drawImage(c, 0, 0, s.width, s.height)
  hidePreviewHead(s, P)
  return s
}

/**
 * Drawn example of the pose wanted for each photo (M8 §11.3): front with arms a little away and feet
 * apart, side with the arms hanging, back like the front. The dashed frame is the photo: head to feet.
 */
export function PoseExample({ view, small = false }: { view: ViewId; small?: boolean }) {
  const { t } = useI18n()
  return (
    <svg className={'pose-ex' + (small ? ' small' : '')} viewBox="0 0 120 240" data-view={view} {...(small ? { 'aria-hidden': true } : { role: 'img', 'aria-label': t(`up.example.${view}` as MessageKey) })}>
      <rect className="frame" x="4" y="2" width="112" height="236" rx="8" />
      {view === 'side' ? (
        <g>
          <circle cx="60" cy="26" r="13" />
          <path d="M72 24l5 4-5 3z" />
          <rect x="55" y="38" width="9" height="8" />
          <path d="M51 46q10-4 18 0l3 30-2 42H52l-3-42z" />
          <line className="limb edge" x1="61" y1="52" x2="61" y2="120" />
          <line className="limb arm" x1="61" y1="52" x2="61" y2="120" />
          <line className="limb leg" x1="60" y1="116" x2="59" y2="226" />
          <line className="limb foot" x1="57" y1="229" x2="71" y2="229" />
        </g>
      ) : (
        <g>
          <circle cx="60" cy="26" r="13" />
          <rect x="55" y="38" width="10" height="8" />
          <path d="M40 48q20-8 40 0l-4 68H44z" />
          <line className="limb arm" x1="44" y1="52" x2="22" y2="122" />
          <line className="limb arm" x1="76" y1="52" x2="98" y2="122" />
          <line className="limb leg" x1="53" y1="114" x2="42" y2="226" />
          <line className="limb leg" x1="67" y1="114" x2="78" y2="226" />
          {view === 'front' ? (
            <g className="mark">
              <circle cx="55" cy="25" r="1.8" />
              <circle cx="65" cy="25" r="1.8" />
            </g>
          ) : (
            <line className="spine" x1="60" y1="52" x2="60" y2="110" />
          )}
        </g>
      )}
    </svg>
  )
}

/**
 * Upload only (M8 §11, the live camera on hold): one step per photo, front, side then back, each with a
 * drawn example of the pose. Each photo is checked as soon as it is chosen (one person, pose, feet in
 * view, light; Body M then checks the outline). A photo that fails is refused with the reason and the
 * person picks another. A reminder asks for recent photos; one older than 90 days gets a note.
 */
function GalleryPick({
  views,
  reasons,
  onDone,
  onCancel,
  onManual,
}: {
  views: ViewId[]
  reasons: string[]
  onDone: (shots: Taken[]) => void
  onCancel: () => void
  onManual: () => void
}) {
  const { t } = useI18n()
  const session = useSession()
  const order = useMemo(() => UPLOAD_ORDER.filter((v) => views.includes(v)), [views])
  const [idx, setIdx] = useState(0)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [old, setOld] = useState(false)
  const [thumbs, setThumbs] = useState<Partial<Record<ViewId, HTMLCanvasElement>>>({})
  const taken = useRef<Taken[]>([])
  const thumbsRef = useRef(thumbs)
  const delivered = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const view = order[idx]
  useEffect(() => {
    thumbsRef.current = thumbs
  }, [thumbs])

  // Photos not handed over (closed mid-way) are cleared, and the small copies always (SEC-101).
  useEffect(
    () => () => {
      if (!delivered.current) for (const s of taken.current) clear(s.canvas)
      for (const c of Object.values(thumbsRef.current)) if (c) clear(c)
    },
    [],
  )

  const pick = async (file?: File) => {
    if (!file) return
    setProblem('')
    setBusy(true)
    let canvas: HTMLCanvasElement | null = null
    // What the monitor records if this photo is refused (M10): a short code, never the photo.
    let fail: [Attempt, string] = ['failed', 'load']
    try {
      fail = ['refused', 'notImage']
      canvas = await canvasOf(file).catch(() => {
        throw new Error(t('err.notImage'))
      })
      fail = ['failed', 'load']
      const tools = await loadTools().catch((e: Error) => {
        if (e.name === 'IntegrityError') fail = ['failed', 'files']
        throw new Error(t(e.name === 'IntegrityError' ? 'cam.err.files' : 'cam.err.load'))
      })
      fail = ['failed', 'pose']
      const { pts, people } = await poseOf(tools, canvas)
      const issue = judge(view, pts, people, true)
      if (issue) {
        fail = ['refused', `pick.${issue}`]
        throw new Error(t(`pick.issue.${issue}` as MessageKey))
      }
      const small = document.createElement('canvas')
      small.width = 36
      small.height = 64
      const sctx = small.getContext('2d', { willReadFrequently: true })!
      sctx.drawImage(canvas, 0, 0, small.width, small.height)
      const luma = meanLuma(sctx.getImageData(0, 0, small.width, small.height).data)
      const shot: Taken = { view, pts: pts as Pt[], mask: null, w: canvas.width, h: canvas.height, canvas, tilt: null }
      const bad = lightProblem(luma)
      if (bad) {
        fail = ['refused', `cam.${reasonOf(shot, bad)}`]
        throw new Error(t(`cam.reject.${reasonOf(shot, bad)}` as MessageKey))
      }
      setOld(Date.now() - file.lastModified > OLD_DAYS * DAY_MS)
      taken.current = [...taken.current.filter((s) => s.view !== view), shot]
      const thumb = thumbOf(canvas, shot.pts)
      setThumbs((all) => {
        const before = all[view]
        if (before) clear(before)
        return { ...all, [view]: thumb }
      })
      canvas = null
      if (idx < order.length - 1) setIdx(idx + 1)
      else {
        delivered.current = true
        onDone(taken.current)
      }
    } catch (e) {
      logAttempt(fail[0], fail[1], session.accessToken())
      setProblem((e as Error).message || t('cam.err.load'))
    } finally {
      if (canvas) clear(canvas)
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  const name = t(`cam.view.${view}` as MessageKey)
  return (
    <div className="page fade-in">
      <TopBar onBack={onCancel} title={t(LIVE_CAMERA ? 'pick.title' : 'up.tile')} />
      <div className="pad form">
        <ol className="up-slots" aria-label={t('up.steps')}>
          {order.map((v, i) => {
            const thumb = thumbs[v]
            return (
              <li key={v} className={(i === idx ? 'on' : '') + (thumb ? ' done' : '')} aria-current={i === idx ? 'step' : undefined}>
                <span className="up-slot-pic">{thumb ? <CanvasView canvas={thumb} mirror={false} pts="covered" /> : <PoseExample view={v} small />}</span>
                <span className="up-slot-name">
                  {thumb && <Icon name="check" size={13} />}
                  {t(`cam.view.${v}` as MessageKey)}
                </span>
              </li>
            )
          })}
        </ol>
        {reasons.length > 0 && <ReasonList reasons={reasons} />}
        <div className="up-example">
          <PoseExample view={view} />
          <div>
            <p className="up-step-count">{fmt(t('up.stepOf'), { n: idx + 1, total: order.length })}</p>
            <h2 className="serif">{name}</h2>
            <p>{t(`up.how.${view}` as MessageKey)}</p>
          </div>
        </div>
        {busy && (
          <p className="up-checking" role="status">
            <span className="spinner small" /> {t('pick.checking')}
          </p>
        )}
        <p className="hint">{t('pick.recent')}</p>
        {old && <p className="hint">{t('pick.old')}</p>}
      </div>
      <div className="foot">
        <button className="btn primary" onClick={() => input.current?.click()} disabled={busy}>
          <Icon name="image" size={18} /> {t(problem ? 'pick.another' : (`up.choose.${view}` as MessageKey))}
        </button>
        <button className="btn ghost" onClick={onManual}>
          {t('cam.byHand')}
        </button>
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" hidden onChange={(e) => void pick(e.target.files?.[0])} />
      {problem && (
        // A refused photo opens a pop-up: the reason, what a good photo looks like, and the two ways on.
        <Sheet onClose={() => setProblem('')}>
          <div className="sheet-body up-refused" role="alertdialog" aria-labelledby="up-refused-title">
            <h2 id="up-refused-title" className="serif h2">
              {t('pick.popTitle')}
            </h2>
            <p className="up-refused-why">{problem}</p>
            <div className="up-example">
              <PoseExample view={view} />
              <div>
                <p className="up-step-count">{t('pick.popGood')}</p>
                <p>{t(`up.how.${view}` as MessageKey)}</p>
              </div>
            </div>
            <button
              className="btn primary"
              onClick={() => {
                setProblem('')
                input.current?.click()
              }}
            >
              <Icon name="image" size={18} /> {t('pick.another')}
            </button>
            <button className="btn ghost" onClick={onManual}>
              {t('cam.byHand')}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

// ---------- Body M download (M8 §2.1, O3) ----------

function BodymDownload({
  onReady,
  onBack,
  onManual,
  onFail,
}: {
  onReady: (labels: Labels) => void
  onBack: () => void
  onManual: () => void
  onFail: (kind: FailKind) => void
}) {
  const { t } = useI18n()
  const [got, setGot] = useState<number | null>(null)
  const stopped = useRef(false)
  // One bar for everything the phone needs once: Body M and the pose tool that checks each photo (§11).
  const mb = DOWNLOAD_MB
  const all = DOWNLOAD_MB
  const go = () => {
    stopped.current = false
    const b = startBodym()
    let n = 0
    let share = 0
    const show = () => setGot(Math.floor((n + share * totalBytes) / 1e6))
    setGot(0)
    b.onProgress = (x) => {
      n += x
      show()
    }
    const tools = loadTools((s) => {
      share = s
      show()
    }).catch((e: Error) => {
      throw new BodymFailed(e.name === 'IntegrityError' ? 'integrity' : 'download')
    })
    Promise.all([b.ready, tools]).then(
      ([l]) => {
        if (stopped.current) return
        localStorage.setItem(BODYM_READY, MANIFEST_SHA256)
        onReady(l)
      },
      (e) => !stopped.current && onFail(e instanceof BodymFailed ? e.kind : 'run'),
    )
  }
  const cancel = () => {
    stopped.current = true
    stopBodym()
    onBack()
  }
  return (
    <div className="page fade-in">
      <TopBar onBack={cancel} title={t('bm.download.title')} />
      <div className="pad form">
        <p>{fmt(t(LIVE_CAMERA ? 'bm.download.text' : 'up.download.text'), { mb: all })}</p>
        {got !== null && (
          <>
            <progress max={mb} value={Math.min(got, mb)} />
            <p className="muted">{fmt(t('bm.download.progress'), { got: Math.min(got, mb), mb })}</p>
          </>
        )}
      </div>
      <div className="foot">
        {got === null ? (
          <button className="btn primary" onClick={go}>
            {t('bm.download.go')}
          </button>
        ) : (
          <button className="btn ghost" onClick={cancel}>
            {t('bm.download.cancel')}
          </button>
        )}
        <button className="btn ghost" onClick={onManual}>
          {t('cam.byHand')}
        </button>
      </div>
    </div>
  )
}

/** The tool's standing limits, the same on every result: folded under the values, never removed. */
const STANDING: ReadonlySet<MessageKey> = new Set<MessageKey>(['bm.w.clothing', 'bm.w.notValidated', 'bm.w.ansur', 'bm.w.noReport'])

function ReasonList({ reasons }: { reasons: string[] }) {
  const { t } = useI18n()
  const say = useModelText()
  return (
    <ul className="cam-reasons">
      {reasons.map((r) => {
        // Body M's refusals ("front photo: …") and retake reasons, in our own words (AD-48).
        const ref = refusalText(r)
        const photo = /^(front|side) photo: /.test(r)
        return (
          <li key={r}>
            {photo && ref.view ? `${t(`cam.view.${ref.view}` as MessageKey)}: ` : ''}
            {ref.text ? say(ref.text, r) : photo ? r.replace(/^\w+ photo: /, '') : say(retakeText(r), r)}
          </li>
        )
      })}
    </ul>
  )
}

// ---------- results (spec §1.6, §1.7) ----------

/** The results screen (exported for its tests). */
export function Results({
  labels,
  client,
  set,
  intro,
  out,
  shots,
  onRetake,
  onSaved,
  onDiscard,
}: {
  labels: Labels
  client?: MeasureTarget
  set: SetKind
  intro: IntroAnswers
  out: AnthroOutput
  shots: Partial<Record<ViewId, Taken>>
  onRetake: (view?: ViewId) => void
  onSaved: () => void
  onDiscard: () => void
}) {
  const { t } = useI18n()
  const s = useSession()
  const [discarding, setDiscarding] = useState(false)
  const { unit, lang, show } = useUnit()
  const u = t(`meas.unit.${unit}` as MessageKey)
  const say = useModelText()
  const original = useMemo(() => {
    // Only the set's own measurements are shown and saved (Body M also returns height, the input).
    const known = new Set(codesFor(set).map((c) => c.code))
    const m: Record<string, string> = {}
    for (const [code, v] of Object.entries(out.measurements)) if (v.value_cm !== null && known.has(code)) m[code] = showValue(v.value_cm, unit, lang)
    return m
  }, [out, unit, lang, set])
  const [texts, setTexts] = useState<Record<string, string>>(original)
  const [label, setLabel] = useState(client ? t('clients.defaultLabel') : t('meas.defaultLabel'))
  const [busy, setBusy] = useState<'' | 'saving' | 'photos'>('')
  const state = stateOf(out)
  // Notes about this result go in one box above the values; the tool's standing limits fold away below them.
  const notes = out.warnings.map((w) => ({ w, m: warningText(w, labels) }))
  const checks = notes.filter((n) => !n.m || !STANDING.has(n.m.key))
  const about = notes.filter((n) => n.m && STANDING.has(n.m.key))

  const cmOf = (code: string) => {
    const text = texts[code] ?? ''
    if (text === original[code]) return out.measurements[code].value_cm
    return parseValue(text, unit)
  }

  const save = async () => {
    const name = label.trim()
    if (!name) return toast(t('meas.needLabel'))
    const values: Values = {}
    const edited: string[] = []
    for (const [code, text] of Object.entries(texts)) {
      if (!text.trim()) continue
      const cm = cmOf(code)
      if (cm === null || !inRange(code, cm)) return toast(fmt(t('meas.check'), { name: t(`m.${code}` as MessageKey), value: text.trim(), unit: u }))
      values[code] = cm
      if (text !== original[code]) edited.push(code)
    }
    if (Object.keys(values).length === 0) return toast(t('meas.needOne'))
    setBusy('saving')
    try {
      // The version of the agreement text the person agreed to (cam.keepStatement / cam.keep).
      const keepVersion = intro.keep ? KEEP_PHOTOS_VERSION : null
      const tiltOf = (v: ViewId) => shots[v]?.tilt ?? null
      const id = await saveCameraSet({
        client: client ? { kind: client.kind, id: client.id } : null,
        label: name,
        height: intro.heightCm,
        weight: intro.weightKg,
        values,
        engine: 'bodym-r4',
        engineVersion: out.model_version,
        result: out,
        capture: {
          height_kind: intro.heightKind,
          weight_kind: intro.weightKind,
          camera: client ? 'back' : 'front',
          tilt: { front: tiltOf('front'), side: tiltOf('side'), back: tiltOf('back') },
          edited,
        },
        keepPhotos: keepVersion,
      })
      if (intro.keep) {
        setBusy('photos')
        const failed = await keepPhotos(id, shots, await s.accessToken())
        if (failed) toast(t('cam.photosFailed'))
      }
      toast(client ? fmt(t('clients.savedTo'), { name: client.name }) : t('meas.savedToast'))
      onSaved()
    } catch (e) {
      toast(errorText(e, t))
      setBusy('')
    }
  }

  return (
    <div className="page fade-in">
      <TopBar onBack={() => onRetake()} title={client ? fmt(t('cam.resultsOf'), { name: client.name }) : t('cam.results')} />
      <div className="pad form">
        <div className="shots">
          {VIEWS.map((v) => {
            const shot = shots[v]
            return shot ? (
              <figure key={v}>
                <CanvasView canvas={shot.canvas} mirror={!client} pts={shot.pts} />
                <figcaption>{t(`cam.view.${v}` as MessageKey)}</figcaption>
              </figure>
            ) : null
          })}
        </div>
        {(state === 'retake' || checks.length > 0) && (
          <div className="cam-note">
            {state === 'retake' && (
              <>
                <p className="cam-note-h">{t('cam.retakeAdvised')}</p>
                <ReasonList reasons={out.retake.reasons} />
              </>
            )}
            {checks.length > 0 && (
              <>
                <p className="cam-note-h">{t('cam.checkThese')}</p>
                <ul className="cam-reasons">
                  {checks.map((n) => (
                    <li key={n.w}>{say(n.m, n.w)}</li>
                  ))}
                </ul>
              </>
            )}
            {state === 'retake' && (
              <button className="btn ghost slim" onClick={() => onRetake()}>
                {t('cam.measureAgain')}
              </button>
            )}
          </div>
        )}
        <p className="muted">{t(client ? 'cam.checkTailor' : 'cam.checkSelf')}</p>
        {GROUPS.map((g) => {
          const codes = codesFor(set).filter((c) => c.group === g && c.code in out.measurements)
          if (codes.length === 0) return null
          return (
            <div key={g} className="value-group">
              <p className="kicker">{t(groupKey(g, set))}</p>
              <div className="values">
                {codes.map((c) => {
                  const m = out.measurements[c.code]
                  if (m.value_cm === null)
                    return (
                      <div key={c.code} className="value-row">
                        <span>{t(`m.${c.code}` as MessageKey)}</span>
                        <small className="muted">{t('cam.notAvailable')}</small>
                      </div>
                    )
                  const text = texts[c.code] ?? ''
                  return (
                    <label key={c.code} className="value-row cam-value">
                      <span className="cam-value-text">
                        <span className="cam-value-name">
                          {t(`m.${c.code}` as MessageKey)}
                          {text !== original[c.code] && <small className="edited"> · {t('cam.edited')}</small>}
                        </span>
                        <small className="muted cam-value-tags">
                          {[
                            m.expected_error_cm !== null ? `± ${show(m.expected_error_cm)}` : null,
                            m.quality === 'rough' ? t('bm.rough') : null,
                            ...new Set(m.flags.filter((f) => !(m.quality === 'rough' && f === 'order_check_failed')).map((f) => (FLAG_KEYS[f] ? t(FLAG_KEYS[f]) : f))),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                          {(m.definition_match === 'differs' || m.definition_match === 'presumed') && (
                            <span className="def-mark" title={t('bm.defMark')} aria-label={t('bm.defMark')}>
                              {' '}
                              ≈
                            </span>
                          )}
                        </small>
                      </span>
                      <input value={text} inputMode="decimal" placeholder="–" onChange={(e) => setTexts((x) => ({ ...x, [c.code]: e.target.value.replace(/[^\d.,]/g, '') }))} />
                      <em>{u}</em>
                    </label>
                  )
                })}
              </div>
            </div>
          )
        })}
        {about.length > 0 && (
          <details className="cam-about">
            <summary>{t('cam.aboutTool')}</summary>
            <ul className="cam-reasons">
              {about.map((n) => (
                <li key={n.w}>{say(n.m, n.w)}</li>
              ))}
            </ul>
          </details>
        )}
        <label className="field">
          <span>{t('cam.saveAs')}</span>
          <input value={label} maxLength={LABEL_MAX} onChange={(e) => setLabel(e.target.value)} />
        </label>
      </div>
      <div className="foot">
        <button className="btn primary" onClick={() => void save()} disabled={!!busy}>
          {busy === 'photos' ? t('cam.savingPhotos') : busy ? t('common.saving') : t('meas.save')}
        </button>
        <button className="btn ghost" onClick={() => onRetake()} disabled={!!busy}>
          {t('cam.measureAgain')}
        </button>
        <button className="btn ghost" onClick={() => setDiscarding(true)} disabled={!!busy}>
          {t('cam.discard')}
        </button>
      </div>
      {discarding && (
        <Sheet onClose={() => setDiscarding(false)}>
          <div className="sheet-body" role="alertdialog" aria-labelledby="cam-discard-title">
            <h2 id="cam-discard-title" className="serif h2">
              {t('cam.discardTitle')}
            </h2>
            <p className="muted">{t('cam.discardLead')}</p>
            <button className="btn primary" onClick={onDiscard}>
              {t('cam.discardYes')}
            </button>
            <button className="btn ghost" onClick={() => setDiscarding(false)}>
              {t('cam.discardKeep')}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

/**
 * Keep my photos (spec §1.7): each photo is face-hidden on the phone (face boxes and the head zone),
 * then sent. A photo whose head cannot be placed is not sent (SEC-107). Returns true if any failed.
 */
async function keepPhotos(setId: string, shots: Partial<Record<ViewId, Taken>>, token: string): Promise<boolean> {
  let failed = false
  let tools: Tools
  try {
    tools = await loadTools()
  } catch {
    return true
  }
  for (const v of VIEWS) {
    const shot = shots[v]
    if (!shot) continue
    try {
      const boxes: Box[] = tools.face.detect(shot.canvas).detections.flatMap((d) =>
        d.boundingBox ? [{ x: d.boundingBox.originX, y: d.boundingBox.originY, w: d.boundingBox.width, h: d.boundingBox.height }] : [],
      )
      const photo = await hideFaces(shot.canvas, shot.pts, boxes)
      if (!photo) continue
      await uploadResearchPhoto(setId, v, photo, token)
    } catch {
      failed = true
    }
  }
  return failed
}
