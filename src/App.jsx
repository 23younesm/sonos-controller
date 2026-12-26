import { useState, useCallback, useEffect, useRef } from 'react'
import { LayoutGrid, Settings, Plus, Music2, Download, Home, Volume2, Waves, AudioLines, Speaker, Check, Link2, Unlink2, LogOut, RefreshCw } from 'lucide-react'
import { sonosUrl } from './lib/sonosApi'

import { useProfiles } from './hooks/useProfiles'
import { useSonosApi } from './hooks/useSonosApi'
import { useSessionWatcher } from './hooks/useSessionWatcher'
import { useActivityLog } from './hooks/useActivityLog'
import { useNowPlaying } from './hooks/useNowPlaying'
import { usePropertyConfig } from './hooks/usePropertyConfig'
import { useZones } from './hooks/useZones'
import { useSpotify } from './hooks/useSpotify'
import { useSpeakerControls } from './hooks/useSpeakerControls'
import { isTvAudio } from './lib/tv'

import NowPlaying from './components/NowPlaying'
import Queue from './components/Queue'
import TvPanel from './components/TvPanel'
import ProfileCard from './components/ProfileCard'
import ProfileEditor from './components/ProfileEditor'
import ConnectionConfig from './components/ConnectionConfig'
import ActivityLog from './components/ActivityLog'
import ZoneSelector from './components/ZoneSelector'
import SpotifyBrowser from './components/SpotifyBrowser'

// ===== Toast System =====
let toastIdCounter = 0

function Toast({ toast }) {
  return (
    <div className={`toast ${toast.type}`}>
      <span>{toast.message}</span>
    </div>
  )
}

function ToastContainer({ toasts }) {
  return (
    <div className="toast-container">
      {toasts.map((t) => (
        <Toast key={t.id} toast={t} />
      ))}
    </div>
  )
}

function useToasts() {
  const [toasts, setToasts] = useState([])

  const addToast = useCallback((message, type = 'info', duration = 3000) => {
    const id = ++toastIdCounter
    setToasts((prev) => [...prev, { id, message, type }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, duration)
  }, [])

  return { toasts, addToast }
}

// ===== Live Slider =====
function LiveSlider({ icon: Icon, label, value, min, max, onChange, pending, unit = '' }) {
  const pct = ((value - min) / (max - min)) * 100
  const displayVal = value > 0 && min < 0 ? `+${value}` : `${value}`
  const dragStartRef = useRef(null)
  const [delta, setDelta] = useState(null)

  const handleDragStart = () => {
    dragStartRef.current = value
    setDelta(null)
  }

  const handleChange = (e) => {
    const next = Number(e.target.value)
    if (dragStartRef.current !== null) setDelta(next - dragStartRef.current)
    onChange(next)
  }

  const handleDragEnd = () => {
    dragStartRef.current = null
    setDelta(null)
  }

  const deltaStr = delta !== null && delta !== 0
    ? (delta > 0 ? `+${delta}` : `${delta}`)
    : null

  return (
    <div className="quick-slider-row">
      <div className="quick-slider-label">
        <Icon size={14} strokeWidth={2} />
        <span>{label}</span>
      </div>
      <div className="quick-slider-track">
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={value}
          onMouseDown={handleDragStart}
          onTouchStart={handleDragStart}
          onMouseUp={handleDragEnd}
          onTouchEnd={handleDragEnd}
          onChange={handleChange}
          style={{
            background: `linear-gradient(to right, var(--accent-primary) ${pct}%, var(--border) ${pct}%)`,
          }}
        />
      </div>
      <div className="quick-slider-value">
        {pending && <span className="quick-pending-dot" />}
        <span>{displayVal}{unit}</span>
        {deltaStr && (
          <span className="quick-slider-delta" style={{ color: delta > 0 ? 'var(--accent-secondary)' : 'var(--text-secondary)' }}>
            {deltaStr}
          </span>
        )}
      </div>
    </div>
  )
}

// ===== Loading Skeleton =====
function ProfilesSkeleton() {
  return (
    <div className="profiles-grid" style={{ padding: 16 }}>
      {[1, 2, 3].map((i) => (
        <div key={i} className="skeleton skeleton-card" />
      ))}
    </div>
  )
}

// ===== Main App =====
export default function App() {
  const [tab, setTab] = useState('home')
  const [loading, setLoading] = useState(true)
  const [editorProfile, setEditorProfile] = useState(null)
  const [isEditorOpen, setIsEditorOpen] = useState(false)
  const [appliedAt, setAppliedAt] = useState(null)
  const [appliedProfile, setAppliedProfile] = useState(null)
  const [applyingId, setApplyingId] = useState(null)
  const contentRef = useRef(null)
  const [autoAppliedId, setAutoAppliedId] = useState(null)
  const { toasts, addToast } = useToasts()
  const { entries: logEntries, addEntry, clearLog } = useActivityLog()
  const appliedProfileRef = useRef(null)

  const propertyConfig = usePropertyConfig()
  const spotify = useSpotify()

  const {
    profiles,
    activeProfileId,
    activeProfile,
    config,
    addProfile,
    updateProfile,
    deleteProfile,
    setActiveProfileId,
    setConfig,
  } = useProfiles()

  const { zones, loading: zonesLoading, refresh: refreshZones } = useZones({ config })
  const { applying, testing, fetchingSettings, testConnection, applyProfile, fetchCurrentSettings } = useSonosApi()

  // If the saved room doesn't exist on this network (e.g. after moving), pick a real one
  useEffect(() => {
    if (zonesLoading || zones.length === 0) return
    if (zones.some(z => z.members?.some(m => m.roomName === config.room))) return
    const pick = zones.find(z => z.state?.playbackState === 'PLAYING') || zones[0]
    if (pick?.name) setConfig(prev => ({ ...prev, room: pick.name }))
  }, [zones, zonesLoading, config.room, setConfig])

  const [groupEdit, setGroupEdit] = useState(false)
  const [groupDraft, setGroupDraft] = useState([])

  const handleSelectRoom = useCallback((roomName) => {
    setConfig(prev => ({ ...prev, room: roomName }))
    addToast(`Switched to ${roomName}`, 'info')
  }, [setConfig, addToast])

  const subTimers = useRef({})
  const handleSubwooferChange = useCallback((profile, value) => {
    clearTimeout(subTimers.current[profile.id])
    subTimers.current[profile.id] = setTimeout(() => {
      fetch(sonosUrl(config.room, 'subwoofer', value)).catch(() => {})
    }, 350)
  }, [config.room])

  const volTimers = useRef({})
  const handleVolumeChange = useCallback((profile, value) => {
    clearTimeout(volTimers.current[profile.id])
    volTimers.current[profile.id] = setTimeout(() => {
      fetch(sonosUrl(config.room, 'volume', value)).catch(() => {})
    }, 350)
  }, [config.room])

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 600)
    return () => clearTimeout(t)
  }, [])

  const controls = useSpeakerControls({ config, appliedProfile, onLog: addEntry })

  const startGroupEdit = useCallback(() => {
    setGroupDraft(controls.isGrouped ? controls.groupedSpeakers : [config.room])
    setGroupEdit(true)
  }, [controls.isGrouped, controls.groupedSpeakers, config.room])

  const toggleDraft = useCallback((name) => {
    setGroupDraft(prev => prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name])
  }, [])

  const finishGroupEdit = useCallback(async () => {
    setGroupEdit(false)
    const selected = controls.allSpeakers.filter(n => groupDraft.includes(n))
    const coordinator = await controls.applyGroup(selected)
    if (coordinator && coordinator !== config.room) {
      setConfig(prev => ({ ...prev, room: coordinator }))
    }
    addToast(selected.length > 1 ? `Grouped ${selected.length} speakers` : 'Group removed', 'info')
  }, [controls, groupDraft, config.room, setConfig, addToast])

  const handleApply = useCallback(async (profile) => {
    setApplyingId(profile.id)
    const result = await applyProfile(config, profile)
    setApplyingId(null)

    if (result.ok) {
      addEntry({
        type: 'profile_applied',
        action: 'Profile Applied',
        what: profile.name,
        before: appliedProfileRef.current?.name ?? null,
        after: profile.name,
      })
      setActiveProfileId(profile.id)
      setAppliedAt(Date.now())
      setAppliedProfile(profile)
      addToast(result.message, 'success')
    } else if (result.corsError) {
      addToast(result.message, 'error', 6000)
    } else {
      addToast(result.message, 'error')
    }
  }, [applyProfile, config, setActiveProfileId, addToast, addEntry])

  const handleSessionStart = useCallback((volume) => {
    fetch(sonosUrl(config.room, 'volume', volume)).catch(() => {})
    addToast(`Session started — volume set to ${volume}`, 'info')
  }, [config.room, addToast])

  const { enabled: sessionEnabled, setEnabled: setSessionEnabled, startVolume, setStartVolume } =
    useSessionWatcher({ config, onSessionStart: handleSessionStart })

  const { state: nowPlaying, refresh: refreshNowPlaying, deviceBase, groupMembers } = useNowPlaying({ config, enabled: tab === 'home' || tab === 'profiles' })
  const [queueOpen, setQueueOpen] = useState(false)
  const tvActive = isTvAudio(nowPlaying?.currentTrack) &&
    (nowPlaying?.playbackState === 'PLAYING' || nowPlaying?.playbackState === 'PAUSED_PLAYBACK')

  const handleSessionEnabledChange = useCallback((checked) => {
    addEntry({
      type: 'setting_toggled',
      action: 'Session Watcher',
      what: 'Auto-set volume on session start',
      before: sessionEnabled,
      after: checked,
    })
    setSessionEnabled(checked)
  }, [sessionEnabled, setSessionEnabled, addEntry])

  const volumeLogTimerRef = useRef(null)
  const startVolumeBeforeRef = useRef(startVolume)
  const handleStartVolumeChange = useCallback((value) => {
    setStartVolume(value)
    clearTimeout(volumeLogTimerRef.current)
    volumeLogTimerRef.current = setTimeout(() => {
      addEntry({
        type: 'setting_toggled',
        action: 'Session Volume',
        what: 'Start Volume',
        before: startVolumeBeforeRef.current,
        after: value,
      })
      startVolumeBeforeRef.current = value
    }, 800)
  }, [setStartVolume, addEntry])

  useEffect(() => { appliedProfileRef.current = appliedProfile }, [appliedProfile])

  const handleCaptureFromSonos = useCallback(async () => {
    const result = await fetchCurrentSettings(config)
    if (!result.ok) {
      addToast(`Could not read Sonos settings: ${result.message}`, 'error', 5000)
      return
    }
    setEditorProfile({ ...result.settings, name: 'Current Settings' })
    setIsEditorOpen(true)
  }, [fetchCurrentSettings, config, addToast])

  const openNewEditor = useCallback(() => {
    setEditorProfile(null)
    setIsEditorOpen(true)
  }, [])

  const openEditEditor = useCallback((profile) => {
    setEditorProfile(profile)
    setIsEditorOpen(true)
  }, [])

  const closeEditor = useCallback(() => {
    setIsEditorOpen(false)
    setEditorProfile(null)
  }, [])

  const handleEditorSave = useCallback((formData) => {
    const { id: _ignored, ...fields } = formData
    if (editorProfile?.id) {
      updateProfile(editorProfile.id, fields)
      addToast(`"${fields.name}" updated`, 'success')
    } else {
      addProfile(fields)
      addToast(`"${fields.name}" created`, 'success')
    }
    closeEditor()
  }, [editorProfile, updateProfile, addProfile, closeEditor, addToast])

  const handleDelete = (id) => {
    const profile = profiles.find((p) => p.id === id)
    if (profile && window.confirm(`Delete "${profile.name}"?`)) {
      deleteProfile(id)
      addToast(`"${profile.name}" deleted`, 'info')
    }
  }

  const handleTestConnection = useCallback(
    (configToTest) => testConnection(configToTest),
    [testConnection]
  )

  const handleSaveConfig = useCallback(
    (newConfig) => {
      setConfig(newConfig)
      addToast('Connection settings saved', 'success')
    },
    [setConfig, addToast]
  )

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="app-header">
        <div className="app-header-title">
          {propertyConfig.logo ? (
            <img src={propertyConfig.logo} alt="" className="app-logo-img" />
          ) : (
            <div className="app-logo" />
          )}
          <div className="app-title-block">
            <h1 className="app-title">
              {propertyConfig.name || 'Sonos Controller'}
            </h1>
            {propertyConfig.subtitle && (
              <span className="app-subtitle">{propertyConfig.subtitle}</span>
            )}
          </div>
        </div>
        <ZoneSelector
          zones={zones}
          loading={zonesLoading}
          currentRoom={config.room}
          onSelectRoom={handleSelectRoom}
        />
      </header>

      {/* Toasts */}
      <ToastContainer toasts={toasts} />

      {/* Main Content */}
      <main className="app-content" ref={contentRef}>
        {/* ========== HOME TAB ========== */}
        {tab === 'home' && (
          <div className="home-layout">
            {/* Left Panel: Now Playing + Volume + Speakers */}
            <div className="home-left">
              <NowPlaying
                state={nowPlaying}
                config={config}
                deviceBase={deviceBase}
                onTransportAction={refreshNowPlaying}
                queueOpen={queueOpen}
                onQueueToggle={() => setQueueOpen(v => !v)}
              />
              {tvActive && (
                <TvPanel
                  config={config}
                  state={nowPlaying}
                  groupMembers={groupMembers}
                  onLog={addEntry}
                />
              )}
              {queueOpen && !tvActive && (
                <Queue
                  config={config}
                  deviceBase={deviceBase}
                  currentTrackNo={nowPlaying?.trackNo}
                  playbackState={nowPlaying?.playbackState}
                />
              )}

              {/* Volume Control */}
              <div className="home-volume-section">
                <LiveSlider
                  icon={Volume2}
                  label={controls.isGrouped ? 'Group Vol' : 'Volume'}
                  value={controls.volume}
                  min={0}
                  max={100}
                  onChange={controls.handleVolume}
                  pending={controls.volPending}
                />
                {controls.isGrouped && (
                  <>
                    <div className="member-volumes-divider">
                      <span>Individual Speakers</span>
                    </div>
                    {controls.memberVolumes
                      .filter(m => controls.groupedSpeakers.includes(m.roomName))
                      .map(m => (
                        <LiveSlider
                          key={m.roomName}
                          icon={Volume2}
                          label={m.roomName}
                          value={m.volume}
                          min={0}
                          max={100}
                          onChange={(v) => controls.handleMemberVolume(m.roomName, v)}
                          pending={false}
                        />
                      ))}
                  </>
                )}
              </div>

              {/* Speaker Grid */}
              {controls.allSpeakers.length > 0 && (() => {
                const memberVol = (name) => controls.memberVolumes.find(m => m.roomName === name)
                const renderCard = (name) => {
                  const pending = controls.groupPending.has(name)
                  const checked = groupDraft.includes(name)
                  const inSelectedGroup = controls.isGrouped && controls.groupedSpeakers.includes(name)
                  const isSelected = groupEdit ? checked : (name === config.room || inSelectedGroup)
                  const vol = memberVol(name)
                  return (
                    <button
                      key={name}
                      className={`speaker-card${isSelected ? ' speaker-card--selected' : ''}${groupEdit ? ' speaker-card--editing' : ''}`}
                      onClick={() => groupEdit ? toggleDraft(name) : handleSelectRoom(name)}
                      disabled={pending}
                    >
                      <div className="speaker-card-icon">
                        {pending ? (
                          <span className="spinner" style={{ width: 16, height: 16 }} />
                        ) : (
                          <Speaker size={20} />
                        )}
                      </div>
                      <span className="speaker-card-name">{name}</span>
                      {!groupEdit && name === config.room && <span className="speaker-card-badge">Selected</span>}
                      {groupEdit && (
                        <div className={`speaker-card-checkbox${checked ? ' speaker-card-checkbox--on' : ''}`}>
                          {checked && <Check size={12} />}
                        </div>
                      )}
                      {vol && <span className="speaker-card-vol">Vol {vol.volume}</span>}
                    </button>
                  )
                }
                const grouped = new Set(controls.groups.flat())
                const loose = controls.allSpeakers.filter(n => !grouped.has(n))
                return (
                  <div className="home-speakers-section">
                    <div className="home-speakers-header">
                      <h3 className="home-section-title">
                        <Speaker size={16} />
                        Speakers
                        {groupEdit && (
                          <span className="home-group-count">{groupDraft.length} selected</span>
                        )}
                      </h3>
                      <div className="home-group-actions">
                        {groupEdit && (
                          <>
                            <button
                              className="home-group-btn"
                              onClick={() => setGroupDraft(
                                groupDraft.length === controls.allSpeakers.length ? [] : controls.allSpeakers
                              )}
                            >
                              {groupDraft.length === controls.allSpeakers.length ? 'None' : 'All'}
                            </button>
                            <button className="home-group-btn" onClick={() => setGroupEdit(false)}>
                              Cancel
                            </button>
                          </>
                        )}
                        <button
                          className={`home-group-btn${groupEdit ? ' home-group-btn--on' : ''}`}
                          onClick={groupEdit ? finishGroupEdit : startGroupEdit}
                          disabled={controls.groupPending.size > 0}
                        >
                          {groupEdit
                            ? <><Check size={12} /> Done</>
                            : <><Link2 size={12} /> {controls.groups.length ? 'Edit Group' : 'Create Group'}</>}
                        </button>
                      </div>
                    </div>
                    {groupEdit ? (
                      <div className="speaker-grid">
                        {controls.allSpeakers.map(renderCard)}
                      </div>
                    ) : (
                      <>
                        {controls.groups.map(members => (
                          <div key={members.join('|')} className="speaker-group-box">
                            <div className="speaker-group-label">
                              <Link2 size={12} /> Group · {members.length} speakers
                            </div>
                            <div className="speaker-grid">
                              {controls.allSpeakers.filter(n => members.includes(n)).map(renderCard)}
                            </div>
                          </div>
                        ))}
                        {loose.length > 0 && (
                          <>
                            {controls.groups.length > 0 && (
                              <div className="speaker-group-label speaker-group-label--loose">Not grouped</div>
                            )}
                            <div className="speaker-grid">
                              {loose.map(renderCard)}
                            </div>
                          </>
                        )}
                      </>
                    )}
                  </div>
                )
              })()}
            </div>

            {/* Right Panel: Spotify */}
            <div className="home-right">
              <SpotifyBrowser spotify={spotify} room={config.room} onNotify={addToast} />
            </div>
          </div>
        )}

        {/* ========== PROFILES TAB ========== */}
        {tab === 'profiles' && (
          <div className="profiles-page">
            <div className="profiles-header">
              <h2 className="page-title">Profiles</h2>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="add-btn"
                  onClick={handleCaptureFromSonos}
                  disabled={fetchingSettings}
                  title="Capture current Sonos settings as a new profile"
                  style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
                >
                  {fetchingSettings
                    ? <span className="spinner" style={{ width: 12, height: 12 }} />
                    : <Download size={14} />}
                  Capture
                </button>
                <button className="add-btn" onClick={openNewEditor}>
                  <Plus size={16} />
                  New
                </button>
              </div>
            </div>

            {loading ? (
              <ProfilesSkeleton />
            ) : profiles.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <Music2 size={48} strokeWidth={1} />
                </div>
                <div className="empty-state-title">No profiles yet</div>
                <div className="empty-state-desc">
                  Create your first sound profile to get started.
                </div>
              </div>
            ) : (
              <div className="profiles-grid">
                {profiles.map((profile) => (
                  <ProfileCard
                    key={profile.id}
                    profile={profile}
                    isActive={profile.id === activeProfileId}
                    isAutoApplied={profile.id === autoAppliedId && profile.id === activeProfileId}
                    applying={applyingId === profile.id}
                    onApply={handleApply}
                    onEdit={openEditEditor}
                    onDelete={handleDelete}
                    onSubwooferChange={handleSubwooferChange}
                    onVolumeChange={handleVolumeChange}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ========== SETTINGS TAB ========== */}
        {tab === 'settings' && (
          <div className="settings-page">
            <div className="settings-section">
              <div className="settings-section-title">Connection</div>
              <ConnectionConfig
                config={config}
                onSave={handleSaveConfig}
                onTest={handleTestConnection}
                testing={testing}
              />
            </div>

            {/* EQ Controls */}
            <div className="settings-section">
              <div className="settings-section-title">Equalizer</div>
              <div className="settings-card" style={{ gap: 8 }}>
                <div className="quick-slider-row">
                  <div className="quick-slider-label">
                    <Waves size={14} strokeWidth={2} />
                    <span>Subwoofer</span>
                  </div>
                  <label className="toggle-switch" style={{ marginLeft: 'auto', flexShrink: 0 }}>
                    <input
                      type="checkbox"
                      checked={controls.subEnabled}
                      onChange={(e) => controls.handleSubToggle(e.target.checked)}
                    />
                    <div className="toggle-track" />
                    <div className="toggle-thumb" />
                  </label>
                </div>
                {controls.subEnabled && (
                  <LiveSlider
                    icon={Waves}
                    label="Sub Gain"
                    value={controls.sub}
                    min={-15}
                    max={15}
                    onChange={controls.handleSub}
                    pending={controls.subPending}
                  />
                )}
                <LiveSlider
                  icon={AudioLines}
                  label="Bass"
                  value={controls.bass}
                  min={-10}
                  max={10}
                  onChange={controls.handleBass}
                  pending={controls.bassPending}
                />
                <LiveSlider
                  icon={Music2}
                  label="Treble"
                  value={controls.treble}
                  min={-10}
                  max={10}
                  onChange={controls.handleTreble}
                  pending={controls.treblePending}
                />
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-title">Session Start</div>
              <div className="settings-card" style={{ gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>Auto-set volume on session start</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      Sets volume when playback begins (e.g. TV turns on)
                    </div>
                  </div>
                  <label className="toggle-switch">
                    <input
                      type="checkbox"
                      checked={sessionEnabled}
                      onChange={(e) => handleSessionEnabledChange(e.target.checked)}
                    />
                    <div className="toggle-track" />
                    <div className="toggle-thumb" />
                  </label>
                </div>
                {sessionEnabled && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)', flexShrink: 0 }}>
                      Start volume
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={startVolume}
                      onChange={(e) => handleStartVolumeChange(Number(e.target.value))}
                      style={{
                        flex: 1,
                        background: `linear-gradient(to right, var(--accent-primary) ${startVolume}%, var(--border) ${startVolume}%)`,
                      }}
                    />
                    <span style={{ fontSize: 13, color: 'var(--accent-primary)', width: 28, textAlign: 'right', flexShrink: 0 }}>
                      {startVolume}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Spotify */}
            <div className="settings-section">
              <div className="settings-section-title">Spotify</div>
              <div className="settings-card" style={{ gap: 12 }}>
                {spotify.authenticated ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 600 }}>
                          {spotify.user?.display_name || 'Connected'}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                          {spotify.user?.email || 'Spotify account linked'}
                        </div>
                      </div>
                      <div style={{ width: 32, height: 32, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, background: 'var(--bg-elevated)' }}>
                        {spotify.user?.images?.[0]?.url ? (
                          <img src={spotify.user.images[0].url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                            <Music2 size={14} />
                          </div>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        className="btn btn-secondary"
                        style={{ flex: 1, fontSize: 12, padding: '8px 12px', minHeight: 36 }}
                        onClick={spotify.fetchDevices}
                      >
                        <RefreshCw size={13} /> Refresh Devices
                      </button>
                      <button
                        className="btn btn-secondary"
                        style={{ fontSize: 12, padding: '8px 12px', minHeight: 36, color: 'var(--danger)' }}
                        onClick={() => { spotify.logout(); addToast('Signed out of Spotify', 'info') }}
                      >
                        <LogOut size={13} /> Sign Out
                      </button>
                    </div>
                  </>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Not connected</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        Connect to browse and play music
                      </div>
                    </div>
                    <button
                      className="btn btn-primary"
                      style={{ fontSize: 12, padding: '8px 16px', minHeight: 36 }}
                      onClick={spotify.login}
                    >
                      Connect
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Zones */}
            <div className="settings-section">
              <div className="settings-section-title">Zones</div>
              <div className="settings-card" style={{ gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                    Current zone: <span style={{ fontWeight: 600, color: 'var(--accent-primary)' }}>{config.room || 'None'}</span>
                  </div>
                  <button
                    className="btn btn-secondary"
                    style={{ fontSize: 12, padding: '6px 12px', minHeight: 32 }}
                    onClick={refreshZones}
                  >
                    <RefreshCw size={12} /> Refresh
                  </button>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {zones.length} zone{zones.length !== 1 ? 's' : ''} discovered &nbsp;·&nbsp; {controls.allSpeakers.length} speaker{controls.allSpeakers.length !== 1 ? 's' : ''}
                </div>
              </div>
            </div>

            <div className="settings-section">
              <div className="settings-section-title">Activity Log</div>
              <ActivityLog entries={logEntries} onClear={clearLog} />
            </div>

            <div className="settings-section">
              <div className="settings-section-title">About</div>
              <div
                className="settings-card"
                style={{ gap: 6, fontSize: 13, color: 'var(--text-secondary)' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{propertyConfig.name || 'Sonos Controller'}</span>
                  <span style={{ color: 'var(--text-muted)' }}>v2.0.0</span>
                </div>
                {propertyConfig.established && (
                  <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                    Est. {propertyConfig.established}
                  </div>
                )}
                <div style={{ color: 'var(--text-muted)', fontSize: 11, lineHeight: 1.6 }}>
                  Multi-zone Sonos controller with customizable property branding.
                </div>
                <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                  {profiles.length} profile{profiles.length !== 1 ? 's' : ''} &nbsp;·&nbsp;{' '}
                  {zones.length} zone{zones.length !== 1 ? 's' : ''}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Navigation */}
      <nav className="bottom-nav">
        <button
          className={`nav-tab ${tab === 'home' ? 'active' : ''}`}
          onClick={() => setTab('home')}
        >
          <Home size={22} />
          <span className="nav-tab-label">Home</span>
        </button>
        <button
          className={`nav-tab ${tab === 'profiles' ? 'active' : ''}`}
          onClick={() => setTab('profiles')}
        >
          <LayoutGrid size={22} />
          <span className="nav-tab-label">Profiles</span>
        </button>
        <button
          className={`nav-tab ${tab === 'settings' ? 'active' : ''}`}
          onClick={() => setTab('settings')}
        >
          <Settings size={22} />
          <span className="nav-tab-label">Settings</span>
        </button>
      </nav>

      {/* Profile Editor Modal */}
      {isEditorOpen && (
        <ProfileEditor
          profile={editorProfile}
          onSave={handleEditorSave}
          onCancel={closeEditor}
        />
      )}
    </div>
  )
}
