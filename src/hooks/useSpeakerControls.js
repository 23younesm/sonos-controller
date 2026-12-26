import { useState, useEffect, useRef, useCallback } from 'react'
import { useHardwareVolume } from './useHardwareVolume'
import { sonosUrl } from '../lib/sonosApi'

// Master → member mapping. Pins 0→0 and 100→100 and keeps each speaker's place
// relative to the group: below the starting average every speaker scales toward 0,
// above it every speaker closes the gap to 100 by the same fraction.
// The group's average always equals the master value.
export function scaleMemberVolume(base, avg, master) {
  let v
  if (master <= avg) v = avg > 0 ? base * (master / avg) : 0
  else v = avg < 100 ? base + (100 - base) * ((master - avg) / (100 - avg)) : 100
  return Math.max(0, Math.min(100, Math.round(v)))
}

function useDebouncedApply(config, command, delay = 350) {
  const timerRef = useRef(null)
  const [pending, setPending] = useState(false)

  const send = useCallback(async (value) => {
    try { await fetch(sonosUrl(config.room, command, value)) } catch {}
    setPending(false)
  }, [config.room, command])

  const trigger = useCallback((value) => {
    setPending(true)
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => send(value), delay)
  }, [send, delay])

  useEffect(() => () => clearTimeout(timerRef.current), [])

  return { trigger, pending }
}

export function useSpeakerControls({ config, appliedProfile, onLog }) {
  const [volume, setVolume] = useState(40)
  const [sub, setSub] = useState(0)
  const [subEnabled, setSubEnabled] = useState(false)
  const [bass, setBass] = useState(0)
  const [treble, setTreble] = useState(0)
  const [memberVolumes, setMemberVolumes] = useState([])
  const [allSpeakers, setAllSpeakers] = useState([])
  const [groupedSpeakers, setGroupedSpeakers] = useState([])
  const [groupPending, setGroupPending] = useState(new Set())
  const [groups, setGroups] = useState([]) // arrays of room names, one per multi-speaker zone
  const [masterDrag, setMasterDrag] = useState(null)
  const [masterPending, setMasterPending] = useState(false)
  const zonesRef = useRef([])
  const masterBaseRef = useRef(null)
  const masterTimerRef = useRef(null)

  const interactingRef = useRef(false)
  const interactingTimerRef = useRef(null)
  const memberTimersRef = useRef({})

  const markInteracting = () => {
    interactingRef.current = true
    clearTimeout(interactingTimerRef.current)
    interactingTimerRef.current = setTimeout(() => {
      interactingRef.current = false
      masterBaseRef.current = null
      setMasterDrag(null)
    }, 2000)
  }

  const isGrouped = groupedSpeakers.length > 1
  const volApply = useDebouncedApply(config, 'volume')
  const subApply = useDebouncedApply(config, 'sub/gain')
  const bassApply = useDebouncedApply(config, 'bass')
  const trebleApply = useDebouncedApply(config, 'treble')

  const pollZones = useCallback(() => {
    if (!config?.room) return
    fetch('/api/zones')
      .then(r => r.json())
      .then(zones => {
        if (!Array.isArray(zones)) return
        zonesRef.current = zones
        const multi = zones.filter(z => z.members?.length > 1).map(z => z.members.map(m => m.roomName))
        setGroups(prev => JSON.stringify(prev) === JSON.stringify(multi) ? prev : multi)
        const all = zones.flatMap(z => z.members.map(m => m.roomName))
          .sort((a, b) => a.localeCompare(b))
        setAllSpeakers(prev => {
          const same = prev.length === all.length && prev.every((n, i) => n === all[i])
          return same ? prev : all
        })

        const myZone = zones.find(z => z.members?.some(m => m.roomName === config.room))
        if (!myZone) return

        setGroupedSpeakers(myZone.members.map(m => m.roomName))

        if (interactingRef.current) return
        const coord = myZone.coordinator || {}
        const groupVol = coord.groupState?.volume ?? coord.state?.volume
        if (typeof groupVol === 'number') setVolume(groupVol)
        const eq = coord.state?.equalizer
        if (eq) {
          if (typeof eq.bass === 'number') setBass(eq.bass)
          if (typeof eq.treble === 'number') setTreble(eq.treble)
        }
        const subState = coord.state?.sub
        if (subState) {
          if (typeof subState.gain === 'number') setSub(subState.gain)
          if (typeof subState.enabled === 'boolean') setSubEnabled(subState.enabled)
        }

        const members = zones.flatMap(z => z.members)
          .map(m => ({ roomName: m.roomName, volume: m.state?.volume ?? 0 }))
        setMemberVolumes(prev => {
          const same = members.length === prev.length &&
            members.every((m, i) => prev[i]?.roomName === m.roomName && prev[i]?.volume === m.volume)
          return same ? prev : members
        })
      })
      .catch(() => {})
  }, [config])

  useEffect(() => {
    pollZones()
    const interval = setInterval(pollZones, 5000)
    return () => clearInterval(interval)
  }, [pollZones])

  useEffect(() => {
    if (!appliedProfile) return
    if (typeof appliedProfile.volume === 'number') setVolume(appliedProfile.volume)
    if (typeof appliedProfile.subwooferEnabled === 'boolean') setSubEnabled(appliedProfile.subwooferEnabled)
    if (typeof appliedProfile.subwooferGain === 'number') setSub(appliedProfile.subwooferGain)
    if (typeof appliedProfile.bass === 'number') setBass(appliedProfile.bass)
    if (typeof appliedProfile.treble === 'number') setTreble(appliedProfile.treble)
  }, [appliedProfile])

  // Master volume: the average of the selected group (or the selected speaker alone)
  const groupVols = memberVolumes.filter(m => groupedSpeakers.includes(m.roomName))
  const avgVolume = isGrouped && groupVols.length
    ? Math.round(groupVols.reduce((a, m) => a + m.volume, 0) / groupVols.length)
    : (memberVolumes.find(m => m.roomName === config.room)?.volume ?? volume)
  const displayVolume = masterDrag ?? avgVolume

  const memberVolumesRef = useRef(memberVolumes)
  useEffect(() => { memberVolumesRef.current = memberVolumes }, [memberVolumes])
  const groupedRef = useRef(groupedSpeakers)
  useEffect(() => { groupedRef.current = groupedSpeakers }, [groupedSpeakers])

  const handleVolume = useCallback((v) => {
    const members = groupedRef.current
    if (members.length > 1) {
      // Move every group member by the same amount the master moved
      if (!masterBaseRef.current) {
        const vols = {}
        memberVolumesRef.current
          .filter(m => members.includes(m.roomName))
          .forEach(m => { vols[m.roomName] = m.volume })
        const list = Object.values(vols)
        const avg = list.length ? list.reduce((a, x) => a + x, 0) / list.length : v
        masterBaseRef.current = { avg, vols }
      }
      markInteracting()
      setMasterDrag(v)
      const { avg, vols } = masterBaseRef.current
      const next = {}
      for (const [name, base] of Object.entries(vols)) {
        next[name] = scaleMemberVolume(base, avg, v)
      }
      setMemberVolumes(prev => prev.map(m => m.roomName in next ? { ...m, volume: next[m.roomName] } : m))
      setMasterPending(true)
      clearTimeout(masterTimerRef.current)
      masterTimerRef.current = setTimeout(async () => {
        await Promise.all(Object.entries(next).map(([name, vol]) =>
          fetch(sonosUrl(name, 'volume', vol)).catch(() => {})))
        setMasterPending(false)
      }, 350)
    } else {
      markInteracting()
      setVolume(v)
      setMemberVolumes(prev => prev.map(m => m.roomName === config.room ? { ...m, volume: v } : m))
      volApply.trigger(v)
    }
  }, [volApply, config.room])

  const volumeRef = useRef(displayVolume)
  useEffect(() => { volumeRef.current = displayVolume }, [displayVolume])
  useHardwareVolume(() => volumeRef.current, handleVolume)

  const handleMemberVolume = useCallback((roomName, v) => {
    markInteracting()
    masterBaseRef.current = null
    setMasterDrag(null)
    setMemberVolumes(prev => prev.map(m => m.roomName === roomName ? { ...m, volume: v } : m))
    clearTimeout(memberTimersRef.current[roomName])
    memberTimersRef.current[roomName] = setTimeout(() => {
      fetch(sonosUrl(roomName, 'volume', v)).catch(() => {})
    }, 350)
  }, [])

  const handleSub = useCallback((v) => {
    markInteracting()
    setSub(v)
    subApply.trigger(v)
  }, [subApply])

  const handleSubToggle = useCallback((enabled) => {
    onLog?.({ type: 'setting_toggled', action: 'EQ', what: 'Subwoofer', before: !enabled, after: enabled })
    setSubEnabled(enabled)
    fetch(sonosUrl(config.room, 'sub', enabled ? 'on' : 'off')).catch(() => {})
  }, [config.room, onLog])

  const handleBass = useCallback((v) => {
    markInteracting()
    setBass(v)
    bassApply.trigger(v)
  }, [bassApply])

  const handleTreble = useCallback((v) => {
    markInteracting()
    setTreble(v)
    trebleApply.trigger(v)
  }, [trebleApply])

  const handleSpeakerToggle = useCallback(async (roomName) => {
    if (groupPending.has(roomName)) return
    setGroupPending(prev => new Set(prev).add(roomName))
    try {
      const isInGroup = groupedSpeakers.includes(roomName)
      if (isInGroup && roomName !== config.room) {
        await fetch(sonosUrl(roomName, 'leave'))
      } else if (!isInGroup) {
        await fetch(sonosUrl(config.room, 'add', roomName))
      }
      setTimeout(pollZones, 1000)
    } catch {}
    setGroupPending(prev => { const n = new Set(prev); n.delete(roomName); return n })
  }, [groupPending, groupedSpeakers, config.room, pollZones])

  const handleGroupAll = useCallback(async () => {
    const toAdd = allSpeakers.filter(n => !groupedSpeakers.includes(n))
    if (toAdd.length === 0) return
    setGroupPending(new Set(toAdd))
    try {
      await Promise.all(toAdd.map(n => fetch(sonosUrl(config.room, 'add', n))))
      setTimeout(pollZones, 1000)
    } catch {}
    setGroupPending(new Set())
  }, [allSpeakers, groupedSpeakers, config.room, pollZones])

  const handleUngroupAll = useCallback(async () => {
    const toRemove = groupedSpeakers.filter(n => n !== config.room)
    if (toRemove.length === 0) return
    setGroupPending(new Set(toRemove))
    try {
      await Promise.all(toRemove.map(n => fetch(sonosUrl(n, 'leave'))))
      setTimeout(pollZones, 1000)
    } catch {}
    setGroupPending(new Set())
  }, [groupedSpeakers, config.room, pollZones])

  // Make `selected` the one and only group. Returns the room that now coordinates it.
  const applyGroup = useCallback(async (selected) => {
    const zones = zonesRef.current
    const zoneOf = (name) => zones.find(z => z.members?.some(m => m.roomName === name))
    const coordName = (z) => z?.coordinator?.roomName
    const coordinator = selected.includes(config.room) ? config.room : selected[0]
    if (!coordinator) return config.room

    const affected = new Set(zones.filter(z => z.members.length > 1).flatMap(z => z.members.map(m => m.roomName)))
    selected.forEach(n => affected.add(n))
    setGroupPending(affected)
    try {
      // 1. The coordinator must be standalone or already lead its own group
      const cz = zoneOf(coordinator)
      if (cz && cz.members.length > 1 && coordName(cz) !== coordinator) {
        await fetch(sonosUrl(coordinator, 'leave'))
      }
      // 2. Anything grouped that isn't selected leaves (only one group at a time)
      const toLeave = zones
        .filter(z => z.members.length > 1)
        .flatMap(z => z.members.map(m => m.roomName))
        .filter(n => !selected.includes(n) && n !== coordinator)
      // one at a time: parallel leaves race and can leave a group behind
      for (const n of toLeave) await fetch(sonosUrl(n, 'leave')).catch(() => {})
      // 3. Add selected speakers that aren't already with the coordinator
      const already = coordName(cz) === coordinator ? cz.members.map(m => m.roomName) : [coordinator]
      for (const n of selected) {
        if (!already.includes(n)) await fetch(sonosUrl(coordinator, 'add', n)).catch(() => {})
      }
    } catch {}
    // Sonos takes a moment to publish the new layout
    ;[800, 2000, 4000].forEach(ms => setTimeout(pollZones, ms))
    setGroupPending(new Set())
    return coordinator
  }, [config.room, pollZones])

  return {
    volume: displayVolume, handleVolume, volPending: volApply.pending || masterPending,
    groups, applyGroup,
    memberVolumes, handleMemberVolume,
    sub, handleSub, subPending: subApply.pending,
    subEnabled, handleSubToggle,
    bass, handleBass, bassPending: bassApply.pending,
    treble, handleTreble, treblePending: trebleApply.pending,
    allSpeakers, groupedSpeakers, isGrouped, groupPending,
    handleSpeakerToggle, handleGroupAll, handleUngroupAll,
  }
}
