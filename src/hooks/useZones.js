import { useState, useEffect, useCallback, useRef } from 'react'

const POLL_INTERVAL = 15000

export function useZones({ config }) {
  const [zones, setZones] = useState([])
  const [loading, setLoading] = useState(true)
  const timerRef = useRef(null)

  const fetchZones = useCallback(async () => {
    try {
      const res = await fetch('/api/zones')
      if (!res.ok) return
      const data = await res.json()

      if (Array.isArray(data)) {
        const mapped = data.map(zone => ({
          uuid: zone.uuid,
          name: zone.coordinator?.roomName || zone.name || 'Unknown',
          members: zone.members?.map(m => ({
            roomName: m.roomName,
            uuid: m.uuid,
          })) || [],
          state: {
            playbackState: zone.coordinator?.state?.playbackState || zone.state?.playbackState,
            volume: zone.coordinator?.state?.volume ?? zone.state?.volume,
            currentTrack: zone.coordinator?.state?.currentTrack || zone.state?.currentTrack,
          },
        }))
        setZones(mapped)
      }
    } catch {} finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchZones()
    timerRef.current = setInterval(fetchZones, POLL_INTERVAL)
    return () => clearInterval(timerRef.current)
  }, [fetchZones])

  const refresh = useCallback(() => { fetchZones() }, [fetchZones])

  return { zones, loading, refresh }
}
