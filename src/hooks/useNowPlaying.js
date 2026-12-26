import { useState, useEffect, useRef, useCallback } from 'react'

const POLL_PLAYING = 2000
const POLL_PAUSED  = 3000
const POLL_IDLE    = 10000

export function useNowPlaying({ config, enabled = true }) {
  const [state, setState]           = useState(null)
  const [deviceBase, setDeviceBase] = useState(null)
  const [groupMembers, setGroupMembers] = useState([])
  const timerRef      = useRef(null)
  const pollRef       = useRef(null)
  const deviceBaseRef = useRef(null)
  const stateKeyRef   = useRef(null)

  useEffect(() => {
    if (!enabled || !config?.room) return

    const poll = async () => {
      try {
        const res = await fetch('/api/zones')
        if (!res.ok) return
        const zones = await res.json()
        if (!Array.isArray(zones)) return

        const zone = zones.find(z => z.members?.some(m => m.roomName === config.room))
        if (!zone) return

        const trackState = zone.coordinator?.state || zone.state

        if (!deviceBaseRef.current) {
          const match = JSON.stringify(zone).match(/http:\/\/\d+\.\d+\.\d+\.\d+:1400/)
          if (match) {
            deviceBaseRef.current = match[0]
            setDeviceBase(match[0])
          }
        }

        const eq = trackState?.equalizer || {}
        const sub = trackState?.sub || {}
        const stateKey = [
          trackState?.playbackState, trackState?.trackNo, trackState?.currentTrack?.title, trackState?.currentTrack?.uri,
          eq.nightMode, eq.speechEnhancement, sub.enabled, sub.gain,
        ].join('|')
        if (stateKey !== stateKeyRef.current) {
          stateKeyRef.current = stateKey
          setState(trackState)
        }
        const newMembers = (zone.members || []).map(m => m.roomName)
        setGroupMembers(prev =>
          prev.join(',') === newMembers.join(',') ? prev : newMembers
        )

        const interval =
          trackState.playbackState === 'PLAYING'         ? POLL_PLAYING :
          trackState.playbackState === 'PAUSED_PLAYBACK' ? POLL_PAUSED  :
                                                           POLL_IDLE
        timerRef.current = setTimeout(poll, interval)
      } catch {
        timerRef.current = setTimeout(poll, POLL_IDLE)
      }
    }

    pollRef.current = poll
    poll()
    return () => clearTimeout(timerRef.current)
  }, [enabled, config])

  const refresh = useCallback(() => {
    clearTimeout(timerRef.current)
    pollRef.current?.()
  }, [])

  return { state, refresh, deviceBase, groupMembers }
}
