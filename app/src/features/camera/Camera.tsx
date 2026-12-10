/**
 * M5 camera measurement (spec §1): intro, live camera with photo checks, results and save, and the
 * Keep my photos upload. Ported from the prototype (CaptureFlow, LiveCamera, useSpeaker) with the
 * M5 D-list. Photos stay in memory only and are cleared when the screen closes (SEC-101).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'wouter'
import { useI18n } from '../../i18n/I18nProvider'
import { en, type MessageKey } from '../../i18n/en'
import { errorText, publicConfig } from '../../lib/api'
import { saveCameraSet, uploadResearchPhoto } from '../../lib/camera'
import { codesFor, GROUPS, inRange, parseValue, showValue, type SetKind, type Values } from '../../lib/measureCatalogue'
import { useSession } from '../../lib/session'
import { fmt, toast, TopBar } from '../../ui/chrome'
import { Icon } from '../../ui/Icon'
import { groupKey, useUnit, type MeasureTarget } from '../measurements/Measurements'
import { checkInput, LIMITS, readOutput, stateOf, type AnthroOutput } from './contract'
import { estimateV0 } from './engine'
import { BodymFailed, bodymBytes, canRunHere, engineFor, MANIFEST_SHA256, personFor, READY_KEY as BODYM_READY, startBodym, stopBodym, type FailKind } from './bodym'
import { FLAG_KEYS, refusalText, retakeText, warningText, type Mapped } from './bodymText'
import { checkShot, judge, meanLuma, VIEWS, type PhotoProblem, type Pt, type Shot, type ViewId } from './estimate'
import { hideFaces, type Box } from './faceHide'
import FILES from './files.json'
import { loadTools, totalBytes, type Tools } from './vision'

const LABEL_MAX = 60
const READY_KEY = 'sc.cameraFiles'
const LEAN_MAX = 5

type Tilt = { beta: number; gamma: number } | null
/** A taken photo: the pose and outline for the engine, the picture (memory only) and the phone's angle. */
interface Taken extends Shot {
  canvas: HTMLCanvasElement
  tilt: Tilt
}
type Reason = PhotoProblem | 'none'

const reasonOf = (shot: Shot, p: PhotoProblem): Reason => (p === 'outline' && (!shot.mask || shot.pts.length < 33) ? 'none' : p)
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
function CanvasView({ canvas, mirror }: { canvas: HTMLCanvasElement; mirror: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = ref.current
    if (!box) return
    const c = document.createElement('canvas')
    c.width = canvas.width
    c.height = canvas.height
    c.getContext('2d')?.drawImage(canvas, 0, 0)
    box.appendChild(c)
    return () => {
      box.removeChild(c)
      clear(c)
    }
  }, [canvas])
  return <div ref={ref} className={'cam-shot' + (mirror ? ' mirror' : '')} />
}

// ---------- voice ----------

function useSpeaker(lang: 'en' | 'fr', on: boolean) {
  const muted = useRef(!on)
  const last = useRef({ text: '', at: 0 })
  const say = useCallback(
    (text: string, force = false) => {
      if (muted.current || !('speechSynthesis' in window)) return
      const now = Date.now()
      if (!force) {
        if (last.current.text === text && now - last.current.at < 6000) return
        if (window.speechSynthesis.speaking && now - last.current.at < 2800) return
      }
      last.current = { text, at: now }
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
  return { say, mute }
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
type Engine = 'estimate-v0' | 'bodym-r4'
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
  const me = useSession().profile!
  const set: SetKind = client ? client.set : me.gender_set === 'male' ? 'men' : 'women'
  const home = client ? `/clients/${client.kind}/${client.id}` : '/measurements'
  const byHand = client ? `${home}/sets/new` : '/measurements/new'
  const [step, setStep] = useState<Step>('intro')
  const [intro, setIntro] = useState<IntroAnswers | null>(null)
  const [shots, setShots] = useState<Partial<Record<ViewId, Taken>>>({})
  const [todo, setTodo] = useState<ViewId[]>([...VIEWS])
  const [out, setOut] = useState<AnthroOutput | null>(null)
  const [refused, setRefused] = useState<string[]>([])
  const [engine, setEngine] = useState<Engine | null>(null)
  const [labels, setLabels] = useState<Labels>({})
  const [cannot, setCannot] = useState<FailKind>('run')
  const shotsRef = useRef(shots)
  useEffect(() => {
    let live = true
    void engineFor().then((e) => live && setEngine(e))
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

  const work = (all: Partial<Record<ViewId, Taken>>, a: IntroAnswers) => (engine === 'bodym-r4' ? void workBodym(all, a) : workEstimate(all, a))

  // M8: front and side photos to Body M in its Web Worker; tilt is kept with the set, never sent (O2).
  const workBodym = async (all: Partial<Record<ViewId, Taken>>, a: IntroAnswers) => {
    const front = all.front
    const side = all.side
    if (!front || !side) return
    setStep('measuring')
    try {
      const b = startBodym()
      setLabels(await b.ready)
      const [f, sd] = await Promise.all([toJpeg(front.canvas), toJpeg(side.canvas)])
      const r = await b.measure(f, sd, personFor(set, a))
      if (!r.ok) return back(r.reasons, bodymViews(r.reasons))
      accept(r.doc, () => [])
    } catch (e) {
      stopBodym()
      setCannot(e instanceof BodymFailed ? e.kind : 'run')
      setStep('cannot')
    }
  }

  const workEstimate = (all: Partial<Record<ViewId, Taken>>, a: IntroAnswers) => {
    const list = VIEWS.map((v) => all[v]).filter((s): s is Taken => !!s)
    const raw = estimateV0.run({ set, heightCm: a.heightCm, heightKind: a.heightKind, weightKg: a.weightKg, weightKind: a.weightKind, shots: list })
    accept(raw, (reasons) => [...new Set(reasons.map((r) => r.split(':')[0]).filter((v): v is ViewId => VIEWS.includes(v as ViewId)))])
  }

  const accept = (raw: unknown, viewsOf: (reasons: string[]) => ViewId[]) => {
    const read = readOutput(JSON.parse(JSON.stringify(raw)))
    if (!read.ok) {
      toast(t('cam.err.result'))
      setStep('intro')
      return
    }
    const state = stateOf(read.out)
    // Back to the failing photos with every reason (spec §1.6).
    if (state === 'refused') return back(read.out.retake.reasons, viewsOf(read.out.retake.reasons))
    setRefused([])
    setOut(read.out)
    setStep('results')
  }

  if (step === 'camera' && intro)
    return (
      <LiveCamera
        key={todo.join()}
        set={set}
        views={todo}
        intro={intro}
        hiRes={engine === 'bodym-r4'}
        tailor={!!client}
        reasons={refused}
        onCancel={() => setStep(Object.keys(shots).length === VIEWS.length && out ? 'results' : 'intro')}
        onManual={() => navigate(byHand)}
        onDone={(taken) => {
          const all = { ...shots }
          for (const s of taken) {
            const old = all[s.view]
            if (old) clear(old.canvas)
            all[s.view] = s
          }
          setShots(all)
          work(all, intro)
        }}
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

  if (step === 'measuring')
    return (
      <div className="page fade-in">
        <div className="pad form center-msg">
          <span className="spinner" />
          <p>{t('bm.working')}</p>
        </div>
      </div>
    )

  if (step === 'cannot')
    return (
      <div className="page fade-in">
        <TopBar onBack={() => setStep('intro')} title={t('meas.live')} />
        <div className="pad form">
          <p>{t(cannot === 'integrity' ? 'cam.err.files' : cannot === 'download' ? 'cam.err.load' : 'bm.weak')}</p>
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
        engine={engine ?? 'estimate-v0'}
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
        onSaved={() => navigate(home)}
      />
    )

  return (
    <Intro
      client={client}
      initial={intro}
      engine={engine}
      onCancel={() => navigate(home)}
      onManual={() => navigate(byHand)}
      onStart={(a) => {
        setIntro(a)
        setTodo([...VIEWS])
        setRefused([])
        if (engine === 'bodym-r4') {
          // O4: a phone that cannot run Body M goes to entry by hand; O3: first use asks before downloading.
          if (!canRunHere()) {
            setCannot('run')
            return setStep('cannot')
          }
          if (localStorage.getItem(BODYM_READY) !== MANIFEST_SHA256) return setStep('download')
          // Already downloaded: open it from the phone's cache while the photos are taken.
          void startBodym().ready.then(setLabels, () => {})
        }
        setStep('camera')
      }}
    />
  )
}

// ---------- intro (spec §1.2) ----------

interface IntroAnswers {
  heightCm: number
  heightKind: 'measured' | 'stated'
  weightKg: number | null
  weightKind: 'scale' | 'stated' | null
  voice: boolean
  keep: boolean
  motion: boolean
}

function Intro({
  client,
  initial,
  engine,
  onStart,
  onCancel,
  onManual,
}: {
  client?: MeasureTarget
  initial: IntroAnswers | null
  engine: Engine | null
  onStart: (a: IntroAnswers) => void
  onCancel: () => void
  onManual: () => void
}) {
  const { t, lang } = useI18n()
  const { unit, show } = useUnit()
  const [height, setHeight] = useState(initial ? show(initial.heightCm) : '')
  const [heightKind, setHeightKind] = useState<'measured' | 'stated'>(initial?.heightKind ?? 'measured')
  const [weight, setWeight] = useState(initial?.weightKg ? String(initial.weightKg) : '')
  const [weightKind, setWeightKind] = useState<'scale' | 'stated'>(initial?.weightKind ?? 'scale')
  const [voice, setVoice] = useState(initial?.voice ?? true)
  const [keep, setKeep] = useState(initial?.keep ?? false)
  const [error, setError] = useState('')
  // Body M asks on its own download screen (M8 §2.1); estimate-v0 keeps its first-use note.
  const firstTime = engine === 'estimate-v0' && typeof localStorage !== 'undefined' && localStorage.getItem(READY_KEY) !== FILES.base
  const u = t(`meas.unit.${unit}` as MessageKey)
  const name = client?.name

  const start = async () => {
    setError('')
    const h = parseValue(height, unit)
    const w = weight.trim() ? parseValue(weight, 'cm') : null
    if (h === null) return setError(fmt(t('cam.needHeight'), { min: show(LIMITS.height.min), max: show(LIMITS.height.max), unit: u }))
    if (weight.trim() && w === null) return setError(fmt(t('cam.needWeight'), { min: LIMITS.weight.min, max: LIMITS.weight.max }))
    const bad = checkInput(h, w)
    if (bad === 'height') return setError(fmt(t('cam.needHeight'), { min: show(LIMITS.height.min), max: show(LIMITS.height.max), unit: u }))
    if (bad === 'weight') return setError(fmt(t('cam.needWeight'), { min: LIMITS.weight.min, max: LIMITS.weight.max }))
    // Speaking once inside the tap unlocks the voice on iPhone; motion access is asked inside the tap too.
    if (voice && 'speechSynthesis' in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance(' '))
    const motion = await askMotion()
    void loadTools().catch(() => {})
    onStart({ heightCm: h, heightKind, weightKg: w, weightKind: w === null ? null : weightKind, voice, keep, motion })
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
      <TopBar onBack={onCancel} title={name ? fmt(t('clients.measureTitle'), { name }) : t('meas.live')} />
      <div className="pad form">
        <h1 className="serif h1">{t('cam.title')}</h1>
        <p className="muted">{name ? fmt(t('cam.introTailor'), { name }) : t('cam.intro')}</p>
        <p className="cam-adult">{t('cam.adults')}</p>
        <ul className="checklist">
          <li>{t('cam.check.clothes')}</li>
          <li>{t('cam.check.space')}</li>
          <li>{t(name ? 'cam.check.phoneTailor' : 'cam.check.phone')}</li>
        </ul>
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
        <button type="button" className={'toggle-row' + (voice ? ' on' : '')} onClick={() => setVoice(!voice)}>
          <Icon name={voice ? 'sound' : 'mute'} />
          <span>
            <b>{t('cam.voice')}</b>
            <small>{voice ? t(lang === 'fr' ? 'cam.voiceOnFr' : 'cam.voiceOnEn') : t('cam.voiceOff')}</small>
          </span>
          <span className="switch-pill" />
        </button>
        <label className="check">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          <span>
            {t('cam.keep')}
            {name && <small> {t('cam.keepTailor')}</small>}
          </span>
        </label>
        {firstTime && <p className="hint">{fmt(t('cam.firstUse'), { mb: Math.max(1, Math.round(totalBytes / 1e6)) })}</p>}
        {error && <p className="error">{error}</p>}
      </div>
      <div className="foot">
        <button className="btn primary" onClick={() => void start()} disabled={!height.trim() || engine === null}>
          <Icon name="camera" size={18} /> {t('cam.start')}
        </button>
        <button className="btn ghost" onClick={onManual}>
          {t('cam.byHand')}
        </button>
      </div>
    </div>
  )
}

// ---------- live camera (spec §1.3, §1.4) ----------

type Phase = 'loading' | 'live' | 'rejected' | 'error'
type Say = 'start' | 'startTailor' | 'still' | 'got' | 'done' | `issue.${string}` | `intro.${ViewId}`

function LiveCamera({
  set,
  views,
  intro,
  tailor,
  reasons,
  hiRes,
  onDone,
  onCancel,
  onManual,
}: {
  set: SetKind
  views: ViewId[]
  intro: IntroAnswers
  tailor: boolean
  reasons: string[]
  /** M8: Body M's cut-out tool wants the photo's short side at 1024 px or more. */
  hiRes: boolean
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
  const { say, mute } = useSpeaker(lang, intro.voice)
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
          video: { facingMode: front ? 'user' : 'environment', width: { ideal: hiRes ? 1080 : 720 }, height: { ideal: hiRes ? 1920 : 1280 } },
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
        localStorage.setItem(READY_KEY, FILES.base)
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
            show(`issue.${issue}`)
            return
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
          // The shutter: the outline must be copied inside this callback, while MediaPipe still holds it.
          let mask: Shot['mask'] = null
          try {
            const m = res.segmentationMasks?.[0]
            if (m) mask = { w: m.width, h: m.height, data: m.getAsFloat32Array().slice() }
          } catch {
            mask = null
          }
          const canvas = document.createElement('canvas')
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          canvas.getContext('2d')!.drawImage(video, 0, 0)
          const sctx = small.getContext('2d', { willReadFrequently: true })!
          sctx.drawImage(canvas, 0, 0, small.width, small.height)
          const luma = meanLuma(sctx.getImageData(0, 0, small.width, small.height).data)
          const shot: Taken = { view: id, pts, mask, w: canvas.width, h: canvas.height, canvas, tilt: intro.motion ? tilt.current : null }
          const bad = checkShot(shot, intro.heightCm, set, luma)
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
          <CanvasView canvas={rejected.canvas} mirror={front} />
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
  const mb = Math.round(bodymBytes / 1e6)
  const go = () => {
    const b = startBodym()
    let n = 0
    setGot(0)
    b.onProgress = (x) => {
      n += x
      setGot(Math.floor(n / 1e6))
    }
    b.ready.then(
      (l) => {
        localStorage.setItem(BODYM_READY, MANIFEST_SHA256)
        onReady(l)
      },
      (e) => onFail(e instanceof BodymFailed ? e.kind : 'run'),
    )
  }
  const cancel = () => {
    stopBodym()
    onBack()
  }
  return (
    <div className="page fade-in">
      <TopBar onBack={cancel} title={t('bm.download.title')} />
      <div className="pad form">
        <p>{fmt(t('bm.download.text'), { mb })}</p>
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

function ReasonList({ reasons }: { reasons: string[] }) {
  const { t } = useI18n()
  const say = useModelText()
  return (
    <ul className="cam-reasons">
      {reasons.map((r) => {
        // Body M (M8): refusals ("front photo: …") and retake reasons are its own sentences.
        if (!/^\w+:\w+$/.test(r)) {
          const ref = refusalText(r)
          const photo = /^(front|side) photo: /.test(r)
          return (
            <li key={r}>
              {photo && ref.view ? `${t(`cam.view.${ref.view}` as MessageKey)}: ` : ''}
              {ref.text ? say(ref.text, r) : photo ? r.replace(/^\w+ photo: /, '') : say(retakeText(r), r)}
            </li>
          )
        }
        const [v, p] = r.split(':')
        const known = ['outline', 'dark', 'arms', 'feet', 'impossible', 'none'].includes(p)
        return (
          <li key={r}>
            {t(`cam.view.${v}` as MessageKey)}: {known ? t(`cam.reject.${p}` as MessageKey) : p}
          </li>
        )
      })}
    </ul>
  )
}

// ---------- results (spec §1.6, §1.7) ----------

function Results({
  engine,
  labels,
  client,
  set,
  intro,
  out,
  shots,
  onRetake,
  onSaved,
}: {
  engine: Engine
  labels: Labels
  client?: MeasureTarget
  set: SetKind
  intro: IntroAnswers
  out: AnthroOutput
  shots: Partial<Record<ViewId, Taken>>
  onRetake: (view?: ViewId) => void
  onSaved: () => void
}) {
  const { t } = useI18n()
  const s = useSession()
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
  const bodym = engine === 'bodym-r4'
  const [texts, setTexts] = useState<Record<string, string>>(original)
  const [label, setLabel] = useState(client ? t('clients.defaultLabel') : t('meas.defaultLabel'))
  const [busy, setBusy] = useState<'' | 'saving' | 'photos'>('')
  const state = stateOf(out)
  const rough = Object.values(out.measurements).every((m) => m.quality === 'rough')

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
      const keepVersion = intro.keep
        ? await publicConfig()
            .then((c) => c.termsVersion)
            .catch(() => '0.1')
        : null
      const tiltOf = (v: ViewId) => shots[v]?.tilt ?? null
      const id = await saveCameraSet({
        client: client ? { kind: client.kind, id: client.id } : null,
        label: name,
        height: intro.heightCm,
        weight: intro.weightKg,
        values,
        engine,
        engineVersion: bodym ? out.model_version : estimateV0.version,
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
                <CanvasView canvas={shot.canvas} mirror={!client} />
                <figcaption>{t(`cam.view.${v}` as MessageKey)}</figcaption>
              </figure>
            ) : null
          })}
        </div>
        {rough && !bodym && <p className="cam-note">{t('cam.estimateNote')}</p>}
        {state === 'retake' && (
          <div className="cam-note">
            <p>{t('cam.retakeAdvised')}</p>
            <ReasonList reasons={out.retake.reasons} />
            <button className="btn ghost slim" onClick={() => onRetake()}>
              {t('cam.measureAgain')}
            </button>
          </div>
        )}
        {out.warnings.map((w) => (
          <p key={w} className="cam-note">
            {bodym ? say(warningText(w, labels), w) : w}
          </p>
        ))}
        <p className="muted">{t(client ? 'cam.checkTailor' : 'cam.checkSelf')}</p>
        {GROUPS.map((g) => {
          const codes = codesFor(set).filter((c) => c.group === g && c.code in out.measurements)
          if (codes.length === 0) return null
          return (
            <div key={g} className="value-group">
              <p className="kicker">{t(groupKey(g, set))}</p>
              <div className={'values' + (bodym && state === 'retake' ? ' unsure' : '')}>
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
                    <label key={c.code} className="value-row">
                      <span>
                        {t(`m.${c.code}` as MessageKey)}
                        {text !== original[c.code] && <small className="edited"> · {t('cam.edited')}</small>}
                        {m.expected_error_cm !== null && <small className="muted"> ± {show(m.expected_error_cm)}</small>}
                        {bodym && (m.definition_match === 'differs' || m.definition_match === 'presumed') && (
                          <small className="muted def-mark" title={t('bm.defMark')} aria-label={t('bm.defMark')}>
                            {' '}
                            ≈
                          </small>
                        )}
                        {bodym && m.quality === 'rough' && <small className="muted"> · {t('bm.rough')}</small>}
                        {bodym &&
                          [...new Set(m.flags.map((f) => (FLAG_KEYS[f] ? t(FLAG_KEYS[f]) : f)))].map((f) => (
                            <small key={f} className="muted">
                              {' '}
                              · {f}
                            </small>
                          ))}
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
      </div>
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
