/**
 * M3b push on this device (spec §1.6, AD-20): whether notifications can be offered here, turning
 * them on and off, and keeping the device tied to whoever is signed in. The phone's own prompt
 * only appears after the person taps "Turn on".
 */
import { api, ApiError, publicConfig } from './api'

/**
 * unsupported: this browser cannot do push. ios-install: an iPhone that must add the app to the
 * Home Screen first. blocked: the person said no in the phone's prompt. off / on: this device.
 */
export type PushState = 'unsupported' | 'ios-install' | 'blocked' | 'off' | 'on'

export const isIos = (nav: Navigator = navigator) =>
  /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)

export const isInstalled = (w: Window = window) =>
  w.matchMedia?.('(display-mode: standalone)').matches || (w.navigator as Navigator & { standalone?: boolean }).standalone === true

const canPush = (w: Window = window) => 'serviceWorker' in w.navigator && 'PushManager' in w && 'Notification' in w

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  return (await navigator.serviceWorker.getRegistration()) ?? null
}

export async function pushState(): Promise<PushState> {
  if (!canPush()) return isIos() && !isInstalled() ? 'ios-install' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  const reg = await registration()
  if (!reg) return 'unsupported'
  const sub = await reg.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

/** The public push key as bytes (base64url → Uint8Array). */
export function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4)
  const raw = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** Asks the phone for permission (after the person's tap) and saves this device. */
export async function enablePush(accessToken: string): Promise<PushState> {
  const { vapidPublicKey } = await publicConfig()
  if (!vapidPublicKey) throw new ApiError('not_configured')
  const reg = await registration()
  if (!reg || !canPush()) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off'
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidPublicKey) }))
  await api('push/subscribe', sub.toJSON(), accessToken)
  return 'on'
}

/** Stops notifications on this device (Profile switch, and on sign-out so the next person does not get them). */
export async function disablePush(accessToken: string): Promise<PushState> {
  const reg = await registration()
  const sub = reg ? await reg.pushManager.getSubscription() : null
  if (sub) {
    if (accessToken) await api('push/unsubscribe', { endpoint: sub.endpoint }, accessToken).catch(() => {})
    await sub.unsubscribe().catch(() => false)
  }
  return canPush() ? 'off' : 'unsupported'
}

/** On app start: a device that already has notifications on is tied to whoever is signed in now. */
export async function refreshPush(accessToken: string): Promise<void> {
  if (!canPush() || Notification.permission !== 'granted') return
  const reg = await registration()
  const sub = reg ? await reg.pushManager.getSubscription() : null
  if (sub) await api('push/subscribe', sub.toJSON(), accessToken)
}

/** The "Get a notification when … replies" card is offered once per device. */
const ASKED = 'sc-push-asked'
export const pushAsked = () => {
  try {
    return localStorage.getItem(ASKED) === '1'
  } catch {
    return true
  }
}
export const markPushAsked = () => {
  try {
    localStorage.setItem(ASKED, '1')
  } catch {
    // Private mode: the card simply shows again next time.
  }
}
