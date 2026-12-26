import { useState, useEffect, useCallback, useRef } from 'react'

export function useSpotify() {
  const [authenticated, setAuthenticated] = useState(false)
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [devices, setDevices] = useState([])
  const [activeDevice, setActiveDevice] = useState(null)
  const [searchResults, setSearchResults] = useState(null)
  const [searching, setSearching] = useState(false)
  const [playlists, setPlaylists] = useState([])
  const [currentView, setCurrentView] = useState('home')
  const [viewData, setViewData] = useState(null)
  const [recentlyPlayed, setRecentlyPlayed] = useState([])
  const searchTimer = useRef(null)

  const checkAuth = useCallback(async () => {
    try {
      const res = await fetch('/api/spotify/me')
      if (res.ok) {
        const data = await res.json()
        setUser(data)
        setAuthenticated(true)
      } else {
        setAuthenticated(false)
        setUser(null)
      }
    } catch {
      setAuthenticated(false)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { checkAuth() }, [checkAuth])

  const login = useCallback(() => {
    window.location.href = '/api/spotify/login'
  }, [])

  const logout = useCallback(async () => {
    await fetch('/api/spotify/logout', { method: 'POST' })
    setAuthenticated(false)
    setUser(null)
    setPlaylists([])
    setDevices([])
  }, [])

  const fetchDevices = useCallback(async () => {
    try {
      const res = await fetch('/api/spotify/devices')
      if (res.ok) {
        const data = await res.json()
        setDevices(data.devices || [])
        const active = data.devices?.find(d => d.is_active)
        if (active) setActiveDevice(active)
      }
    } catch {}
  }, [])

  const fetchPlaylists = useCallback(async () => {
    try {
      const res = await fetch('/api/spotify/playlists')
      if (res.ok) {
        const data = await res.json()
        setPlaylists(data.items || [])
      }
    } catch {}
  }, [])

  const fetchRecentlyPlayed = useCallback(async () => {
    try {
      const res = await fetch('/api/spotify/recently-played')
      if (res.ok) {
        const data = await res.json()
        setRecentlyPlayed(data.items || [])
      }
    } catch {}
  }, [])

  useEffect(() => {
    if (authenticated) {
      fetchDevices()
      fetchPlaylists()
      fetchRecentlyPlayed()
    }
  }, [authenticated, fetchDevices, fetchPlaylists, fetchRecentlyPlayed])

  const search = useCallback(async (query) => {
    if (!query || query.length < 2) {
      setSearchResults(null)
      return
    }
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(async () => {
      setSearching(true)
      try {
        const res = await fetch(`/api/spotify/search?q=${encodeURIComponent(query)}`)
        if (res.ok) {
          const data = await res.json()
          setSearchResults(data)
        }
      } catch {} finally {
        setSearching(false)
      }
    }, 300)
  }, [])

  const play = useCallback(async (uri, deviceId, context) => {
    const body = {}
    if (context) {
      body.context_uri = context
      if (uri) body.offset = { uri }
    } else if (uri) {
      body.uris = [uri]
    }
    try {
      const params = deviceId ? `?device_id=${deviceId}` : ''
      const res = await fetch(`/api/spotify/play${params}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      return res.ok
    } catch { return false }
  }, [])

  const transferPlayback = useCallback(async (deviceId) => {
    try {
      const res = await fetch('/api/spotify/transfer', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device_id: deviceId }),
      })
      if (res.ok) {
        setActiveDevice(devices.find(d => d.id === deviceId) || null)
        return true
      }
    } catch {}
    return false
  }, [devices])

  const fetchPlaylistTracks = useCallback(async (playlistId) => {
    try {
      const res = await fetch(`/api/spotify/playlists/${playlistId}/tracks`)
      if (res.ok) return await res.json()
    } catch {}
    return null
  }, [])

  const fetchAlbumTracks = useCallback(async (albumId) => {
    try {
      const res = await fetch(`/api/spotify/albums/${albumId}`)
      if (res.ok) return await res.json()
    } catch {}
    return null
  }, [])

  const fetchArtist = useCallback(async (artistId) => {
    try {
      const [artistRes, topRes, albumsRes] = await Promise.all([
        fetch(`/api/spotify/artists/${artistId}`),
        fetch(`/api/spotify/artists/${artistId}/top-tracks`),
        fetch(`/api/spotify/artists/${artistId}/albums`),
      ])
      const artist = artistRes.ok ? await artistRes.json() : null
      const topTracks = topRes.ok ? await topRes.json() : null
      const albums = albumsRes.ok ? await albumsRes.json() : null
      return { artist, topTracks, albums }
    } catch {}
    return null
  }, [])

  return {
    authenticated, user, loading, devices, activeDevice,
    searchResults, searching, playlists, recentlyPlayed,
    currentView, setCurrentView, viewData, setViewData,
    login, logout, checkAuth, fetchDevices, search, play,
    transferPlayback, fetchPlaylistTracks, fetchAlbumTracks, fetchArtist,
  }
}
