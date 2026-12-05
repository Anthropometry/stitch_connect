import { useEffect, useState } from 'react'
import { publicConfig } from './api'

/**
 * Whether the WhatsApp ownership check is on ('whatsapp') or on hold ('off', AD-41), from the
 * server's public settings. Until they load, or if they fail, the safe default is 'whatsapp':
 * the server refuses anything the current mode does not allow.
 */
export function usePhoneCheck(): 'whatsapp' | 'off' {
  const [mode, setMode] = useState<'whatsapp' | 'off'>('whatsapp')
  useEffect(() => {
    let live = true
    publicConfig()
      .then((c) => live && setMode(c.phoneCheck === 'off' ? 'off' : 'whatsapp'))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return mode
}
