import { useState, useCallback, useEffect, useRef } from 'react'
import { Search, Play, ChevronLeft, Disc3, Mic2, ListMusic, Clock, Smartphone, LogOut, Music2, Loader } from 'lucide-react'

function ArtImg({ src, size = 48, className = '' }) {
  return src
    ? <img src={src} alt="" width={size} height={size} className={`sp-art ${className}`} loading="lazy" />
    : <div className={`sp-art sp-art-empty ${className}`} style={{ width: size, height: size }}><Music2 size={size * 0.4} /></div>
}

function formatMs(ms) {
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}

function TrackRow({ track, index, onPlay, context }) {
  if (!track) return null
  const t = track.track || track
  const [busy, setBusy] = useState(false)
  const handleClick = async () => {
    if (busy) return
    setBusy(true)
    try { await onPlay(t.uri, context) } finally { setBusy(false) }
  }
  return (
    <button className={`sp-track-row${busy ? ' sp-track-row--busy' : ''}`} onClick={handleClick}>
      <span className="sp-track-num">{index + 1}</span>
      <ArtImg src={t.album?.images?.[2]?.url || t.album?.images?.[0]?.url} size={40} />
      <div className="sp-track-info">
        <div className="sp-track-title">{t.name}</div>
        <div className="sp-track-artist">{t.artists?.map(a => a.name).join(', ')}</div>
      </div>
      <span className="sp-track-dur">{formatMs(t.duration_ms)}</span>
      {busy
        ? <Loader size={14} className="sp-track-play sp-spinner" />
        : <Play size={14} className="sp-track-play" />}
    </button>
  )
}

function DevicePicker({ devices, activeDevice, onSelect, onRefresh }) {
  return (
    <div className="sp-devices">
      <div className="sp-section-header">
        <Smartphone size={16} />
        <span>Play on device</span>
        <button className="sp-link-btn" onClick={onRefresh}>Refresh</button>
      </div>
      {devices.length === 0 ? (
        <div className="sp-empty">No Spotify Connect devices found. Open Spotify on a device or check that your Sonos is linked.</div>
      ) : (
        <div className="sp-device-list">
          {devices.map(d => (
            <button
              key={d.id}
              className={`sp-device ${d.is_active ? 'active' : ''}`}
              onClick={() => onSelect(d.id)}
            >
              <Smartphone size={16} />
              <div>
                <div className="sp-device-name">{d.name}</div>
                <div className="sp-device-type">{d.type}{d.is_active ? ' · Active' : ''}</div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function SearchView({ results, searching, onPlay, onViewAlbum, onViewArtist, onViewPlaylist }) {
  if (searching) return <div className="sp-loading"><Loader size={24} className="sp-spinner" /> Searching...</div>
  if (!results) return null

  return (
    <div className="sp-search-results">
      {results.tracks?.items?.length > 0 && (
        <div className="sp-section">
          <div className="sp-section-header"><Music2 size={16} /><span>Songs</span></div>
          {results.tracks.items.filter(Boolean).map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} onPlay={onPlay} />
          ))}
        </div>
      )}
      {results.albums?.items?.length > 0 && (
        <div className="sp-section">
          <div className="sp-section-header"><Disc3 size={16} /><span>Albums</span></div>
          <div className="sp-grid">
            {results.albums.items.filter(Boolean).map(a => (
              <button key={a.id} className="sp-card" onClick={() => onViewAlbum(a)}>
                <ArtImg src={a.images?.[1]?.url || a.images?.[0]?.url} size={120} className="sp-card-art" />
                <div className="sp-card-title">{a.name}</div>
                <div className="sp-card-sub">{a.artists?.map(x => x.name).join(', ')}</div>
              </button>
            ))}
          </div>
        </div>
      )}
      {results.artists?.items?.length > 0 && (
        <div className="sp-section">
          <div className="sp-section-header"><Mic2 size={16} /><span>Artists</span></div>
          <div className="sp-grid">
            {results.artists.items.filter(Boolean).map(a => (
              <button key={a.id} className="sp-card" onClick={() => onViewArtist(a)}>
                <ArtImg src={a.images?.[1]?.url || a.images?.[0]?.url} size={120} className="sp-card-art round" />
                <div className="sp-card-title">{a.name}</div>
                <div className="sp-card-sub">{(a.genres || []).slice(0, 2).join(', ')}</div>
              </button>
            ))}
          </div>
        </div>
      )}
      {results.playlists?.items?.length > 0 && (
        <div className="sp-section">
          <div className="sp-section-header"><ListMusic size={16} /><span>Playlists</span></div>
          <div className="sp-grid">
            {results.playlists.items.filter(Boolean).map(p => (
              <button key={p.id} className="sp-card" onClick={() => onViewPlaylist(p)}>
                <ArtImg src={p.images?.[0]?.url} size={120} className="sp-card-art" />
                <div className="sp-card-title">{p.name}</div>
                <div className="sp-card-sub">{p.owner?.display_name}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function PlaylistView({ playlist, tracks, loading, onPlay, onBack }) {
  return (
    <div className="sp-detail-view">
      <button className="sp-back-btn" onClick={onBack}><ChevronLeft size={20} /> Back</button>
      <div className="sp-detail-header">
        <ArtImg src={playlist.images?.[0]?.url} size={140} className="sp-detail-art" />
        <div>
          <div className="sp-detail-type">Playlist</div>
          <div className="sp-detail-title">{playlist.name}</div>
          <div className="sp-detail-sub">{playlist.owner?.display_name} · {playlist.tracks?.total || '?'} songs</div>
          <button className="sp-play-btn" onClick={() => onPlay(null, null, playlist.uri)}>
            <Play size={16} /> Play All
          </button>
        </div>
      </div>
      {loading ? (
        <div className="sp-loading"><Loader size={20} className="sp-spinner" /> Loading tracks...</div>
      ) : (
        <div className="sp-track-list">
          {(tracks?.items || []).filter(t => t?.track).map((t, i) => (
            <TrackRow key={t.track?.id || i} track={t} index={i} onPlay={onPlay} context={playlist.uri} />
          ))}
        </div>
      )}
    </div>
  )
}

function AlbumView({ album, tracks, loading, onPlay, onBack, onViewArtist }) {
  return (
    <div className="sp-detail-view">
      <button className="sp-back-btn" onClick={onBack}><ChevronLeft size={20} /> Back</button>
      <div className="sp-detail-header">
        <ArtImg src={album.images?.[0]?.url} size={140} className="sp-detail-art" />
        <div>
          <div className="sp-detail-type">Album</div>
          <div className="sp-detail-title">{album.name}</div>
          <div className="sp-detail-sub">
            {album.artists?.map((a, i) => (
              <span key={a.id}>
                {i > 0 && ', '}
                <button className="sp-link-btn" onClick={() => onViewArtist(a)}>{a.name}</button>
              </span>
            ))}
            {album.release_date && ` · ${album.release_date.slice(0, 4)}`}
          </div>
          <button className="sp-play-btn" onClick={() => onPlay(null, null, album.uri)}>
            <Play size={16} /> Play All
          </button>
        </div>
      </div>
      {loading ? (
        <div className="sp-loading"><Loader size={20} className="sp-spinner" /> Loading...</div>
      ) : (
        <div className="sp-track-list">
          {(tracks?.tracks?.items || []).map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} onPlay={onPlay} context={album.uri} />
          ))}
        </div>
      )}
    </div>
  )
}

function ArtistView({ artistData, loading, onPlay, onBack, onViewAlbum }) {
  if (loading || !artistData?.artist) return <div className="sp-loading"><Loader size={20} className="sp-spinner" /> Loading artist...</div>
  const { artist, topTracks, albums } = artistData
  return (
    <div className="sp-detail-view">
      <button className="sp-back-btn" onClick={onBack}><ChevronLeft size={20} /> Back</button>
      <div className="sp-detail-header">
        <ArtImg src={artist.images?.[1]?.url || artist.images?.[0]?.url} size={140} className="sp-detail-art round" />
        <div>
          <div className="sp-detail-type">Artist</div>
          <div className="sp-detail-title">{artist.name}</div>
          <div className="sp-detail-sub">{(artist.genres || []).slice(0, 3).join(', ')}</div>
          <button className="sp-play-btn" onClick={() => onPlay(null, null, artist.uri)}>
            <Play size={16} /> Play
          </button>
        </div>
      </div>
      {topTracks?.tracks?.length > 0 && (
        <div className="sp-section">
          <div className="sp-section-header"><Music2 size={16} /><span>Top Tracks</span></div>
          {topTracks.tracks.slice(0, 5).map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} onPlay={onPlay} context={artist.uri} />
          ))}
        </div>
      )}
      {albums?.items?.length > 0 && (
        <div className="sp-section">
          <div className="sp-section-header"><Disc3 size={16} /><span>Albums</span></div>
          <div className="sp-grid">
            {albums.items.map(a => (
              <button key={a.id} className="sp-card" onClick={() => onViewAlbum(a)}>
                <ArtImg src={a.images?.[1]?.url || a.images?.[0]?.url} size={120} className="sp-card-art" />
                <div className="sp-card-title">{a.name}</div>
                <div className="sp-card-sub">{a.release_date?.slice(0, 4)}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function HomeView({ playlists, recentlyPlayed, onPlay, onViewPlaylist, onViewAlbum, onViewArtist }) {
  const uniqueRecent = []
  const seen = new Set()
  for (const item of recentlyPlayed) {
    const t = item.track
    if (t && !seen.has(t.id)) {
      seen.add(t.id)
      uniqueRecent.push(t)
    }
  }

  return (
    <div className="sp-home">
      {playlists.length > 0 && (
        <div className="sp-section">
          <div className="sp-section-header"><ListMusic size={16} /><span>Your Playlists</span></div>
          <div className="sp-grid">
            {playlists.slice(0, 12).filter(Boolean).map(p => (
              <button key={p.id} className="sp-card" onClick={() => onViewPlaylist(p)}>
                <ArtImg src={p.images?.[0]?.url} size={120} className="sp-card-art" />
                <div className="sp-card-title">{p.name}</div>
                <div className="sp-card-sub">{p.tracks?.total} songs</div>
              </button>
            ))}
          </div>
        </div>
      )}
      {uniqueRecent.length > 0 && (
        <div className="sp-section">
          <div className="sp-section-header"><Clock size={16} /><span>Recently Played</span></div>
          {uniqueRecent.slice(0, 10).map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} onPlay={onPlay} />
          ))}
        </div>
      )}
    </div>
  )
}

export default function SpotifyBrowser({ spotify, room, onNotify }) {
  const {
    authenticated, user, loading, devices, activeDevice,
    searchResults, searching, playlists, recentlyPlayed,
    currentView, setCurrentView, viewData, setViewData,
    login, logout, fetchDevices, search, play,
    transferPlayback, fetchPlaylistTracks, fetchAlbumTracks, fetchArtist,
  } = spotify

  const [query, setQuery] = useState('')
  const [detailData, setDetailData] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [showDevices, setShowDevices] = useState(false)
  const [pickedDeviceId, setPickedDeviceId] = useState(null) // set only when a Spotify Connect device is chosen
  const searchRef = useRef(null)
  const viewStack = useRef([])

  const handleSearch = useCallback((e) => {
    const v = e.target.value
    setQuery(v)
    search(v)
    if (v.length >= 2) setCurrentView('search')
    else if (currentView === 'search') setCurrentView('home')
  }, [search, currentView, setCurrentView])

  const handlePlay = useCallback(async (uri, context, explicitContext) => {
    const contextUri = explicitContext || context || null
    if (pickedDeviceId) {
      // A Spotify Connect device was chosen in the picker
      const ok = contextUri ? await play(uri, pickedDeviceId, contextUri) : await play(uri, pickedDeviceId)
      if (!ok) onNotify?.('Spotify could not start playback on that device', 'error')
      return
    }
    // Default: hand it straight to the selected Sonos room
    if (!room) { onNotify?.('Select a speaker first', 'error'); return }
    const target = contextUri || uri
    if (!target) return
    const path = contextUri && uri ? `${contextUri}/${uri}` : target
    try {
      const res = await fetch(`/api/sonos/${encodeURIComponent(room)}/spotify/${path}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) onNotify?.(`Couldn't play: ${data.error || res.status}`, 'error')
    } catch {
      onNotify?.("Couldn't reach the server", 'error')
    }
  }, [pickedDeviceId, play, room, onNotify])

  const pushView = useCallback((view, data) => {
    viewStack.current.push({ view: currentView, data: viewData, detail: detailData })
    setCurrentView(view)
    setViewData(data)
  }, [currentView, viewData, detailData, setCurrentView, setViewData])

  const goBack = useCallback(() => {
    const prev = viewStack.current.pop()
    if (prev) {
      setCurrentView(prev.view)
      setViewData(prev.data)
      setDetailData(prev.detail)
    } else {
      setCurrentView('home')
      setViewData(null)
      setDetailData(null)
    }
  }, [setCurrentView, setViewData])

  const viewPlaylist = useCallback(async (playlist) => {
    pushView('playlist', playlist)
    setDetailLoading(true)
    const tracks = await fetchPlaylistTracks(playlist.id)
    setDetailData(tracks)
    setDetailLoading(false)
  }, [pushView, fetchPlaylistTracks])

  const viewAlbum = useCallback(async (album) => {
    pushView('album', album)
    setDetailLoading(true)
    const data = await fetchAlbumTracks(album.id)
    setDetailData(data)
    setDetailLoading(false)
  }, [pushView, fetchAlbumTracks])

  const viewArtist = useCallback(async (artist) => {
    pushView('artist', artist)
    setDetailLoading(true)
    const data = await fetchArtist(artist.id)
    setDetailData(data)
    setDetailLoading(false)
  }, [pushView, fetchArtist])

  if (loading) {
    return <div className="sp-loading"><Loader size={24} className="sp-spinner" /> Connecting to Spotify...</div>
  }

  if (!authenticated) {
    return (
      <div className="sp-login">
        <div className="sp-login-icon">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="#1DB954">
            <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/>
          </svg>
        </div>
        <h3 className="sp-login-title">Connect Spotify</h3>
        <p className="sp-login-desc">Browse and play music from your Spotify library directly on your Sonos speakers.</p>
        <button className="sp-login-btn" onClick={login}>
          Log in with Spotify
        </button>
        <p className="sp-login-note">Requires Spotify Premium for playback</p>
      </div>
    )
  }

  return (
    <div className="sp-browser">
      <div className="sp-top-bar">
        <div className="sp-search-wrap">
          <Search size={16} className="sp-search-icon" />
          <input
            ref={searchRef}
            className="sp-search-input"
            type="text"
            placeholder="Search songs, albums, artists..."
            value={query}
            onChange={handleSearch}
          />
        </div>
        <button
          className={`sp-device-btn ${showDevices ? 'active' : ''}`}
          onClick={() => { setShowDevices(v => !v); fetchDevices() }}
          title="Select playback device"
        >
          <Smartphone size={18} />
        </button>
        <button className="sp-logout-btn" onClick={logout} title={`Logged in as ${user?.display_name}`}>
          <LogOut size={16} />
        </button>
      </div>

      {showDevices && (
        <DevicePicker
          devices={devices}
          activeDevice={activeDevice}
          onSelect={(id) => { setPickedDeviceId(id); transferPlayback(id); setShowDevices(false) }}
          onRefresh={fetchDevices}
        />
      )}

      {currentView === 'search' && (
        <SearchView
          results={searchResults}
          searching={searching}
          onPlay={handlePlay}
          onViewAlbum={viewAlbum}
          onViewArtist={viewArtist}
          onViewPlaylist={viewPlaylist}
        />
      )}
      {currentView === 'home' && (
        <HomeView
          playlists={playlists}
          recentlyPlayed={recentlyPlayed}
          onPlay={handlePlay}
          onViewPlaylist={viewPlaylist}
          onViewAlbum={viewAlbum}
          onViewArtist={viewArtist}
        />
      )}
      {currentView === 'playlist' && viewData && (
        <PlaylistView
          playlist={viewData}
          tracks={detailData}
          loading={detailLoading}
          onPlay={handlePlay}
          onBack={goBack}
        />
      )}
      {currentView === 'album' && viewData && (
        <AlbumView
          album={viewData}
          tracks={detailData}
          loading={detailLoading}
          onPlay={handlePlay}
          onBack={goBack}
          onViewArtist={viewArtist}
        />
      )}
      {currentView === 'artist' && viewData && (
        <ArtistView
          artistData={detailData}
          loading={detailLoading}
          onPlay={handlePlay}
          onBack={goBack}
          onViewAlbum={viewAlbum}
        />
      )}
    </div>
  )
}
