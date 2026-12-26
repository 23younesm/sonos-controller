import { useState, useCallback } from 'react'
import { sonosUrl } from '../lib/sonosApi'

function boolToOnOff(val) {
  return val ? 'on' : 'off'
}

async function apiGet(url) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 9000)
  try {
    const res = await fetch(url, { signal: controller.signal })
    clearTimeout(timeout)
    return res
  } catch (err) {
    clearTimeout(timeout)
    throw err
  }
}

export function useSonosApi() {
  const [applying, setApplying] = useState(false)
  const [testing, setTesting] = useState(false)
  const [fetchingSettings, setFetchingSettings] = useState(false)

  const testConnection = useCallback(async (config) => {
    setTesting(true)
    try {
      const res = await apiGet(sonosUrl(config.room, 'state'))
      if (res.status === 404) {
        return { ok: false, message: `Room "${config.room}" not found — check the zone selector.` }
      }
      if (res.status >= 500) {
        const body = await res.text().catch(() => '')
        return { ok: false, message: body.includes('timeout') ? 'Speaker timed out — is it powered on?' : `Speaker error (${res.status})` }
      }
      if (res.ok) {
        return { ok: true, message: 'Connected successfully' }
      }
      return { ok: false, message: `Unexpected response (${res.status})` }
    } catch (err) {
      if (err.name === 'AbortError') {
        return { ok: false, message: 'Request timed out (9s)' }
      }
      return { ok: false, message: err.message || 'Unknown error' }
    } finally {
      setTesting(false)
    }
  }, [])

  const applyProfile = useCallback(async (config, profile) => {
    setApplying(true)
    const room = config.room

    const commands = [
      sonosUrl(room, 'volume', profile.volume),
      sonosUrl(room, 'bass', profile.bass),
      sonosUrl(room, 'treble', profile.treble),
      sonosUrl(room, 'nightmode', boolToOnOff(profile.nightMode)),
      sonosUrl(room, 'speechenhancement', boolToOnOff(profile.speechEnhancement)),
      sonosUrl(room, 'sub', profile.subwooferEnabled !== false ? 'on' : 'off'),
      ...(profile.subwooferEnabled !== false
        ? [sonosUrl(room, 'sub', `gain/${profile.subwooferGain}`)]
        : []),
    ]

    const settled = await Promise.allSettled(commands.map(url => apiGet(url)))
    const results = settled.map((outcome, i) => {
      if (outcome.status === 'fulfilled') {
        const res = outcome.value
        return { url: commands[i], ok: res.ok || res.status < 500, status: res.status }
      }
      return { url: commands[i], ok: false, error: outcome.reason?.message }
    })

    setApplying(false)

    const failures = results.filter((r) => !r.ok)
    if (failures.length > 0 && failures.length === results.length) {
      return {
        ok: false,
        message: `All commands failed — check Settings and confirm the speakers are reachable.`,
        results,
      }
    }
    if (failures.length > 0) {
      return {
        ok: true,
        partial: true,
        message: `Applied with ${failures.length} warning(s) — some commands may not be supported by your setup.`,
        results,
      }
    }

    return { ok: true, message: `"${profile.name}" applied successfully`, results }
  }, [])

  const fetchCurrentSettings = useCallback(async (config) => {
    setFetchingSettings(true)
    try {
      const res = await apiGet(sonosUrl(config.room, 'state'))
      if (!res.ok && res.status >= 500) {
        return { ok: false, message: `Failed to fetch state (${res.status})` }
      }
      const data = await res.json()
      const eq = data.equalizer || {}
      const sub = data.sub || {}
      return {
        ok: true,
        settings: {
          volume: typeof data.volume === 'number' ? data.volume : 40,
          bass: typeof eq.bass === 'number' ? eq.bass : 0,
          treble: typeof eq.treble === 'number' ? eq.treble : 0,
          nightMode: !!eq.nightMode,
          subwooferEnabled: typeof sub.enabled === 'boolean' ? sub.enabled : false,
          subwooferGain: typeof sub.gain === 'number' ? sub.gain : 0,
        },
      }
    } catch (err) {
      if (err.name === 'AbortError') return { ok: false, message: 'Request timed out' }
      return { ok: false, message: err.message || 'Unknown error' }
    } finally {
      setFetchingSettings(false)
    }
  }, [])

  return { applying, testing, fetchingSettings, testConnection, applyProfile, fetchCurrentSettings }
}
