import { useState } from 'react'
import { ChevronDown, Speaker, Music2, Pause, Volume2 } from 'lucide-react'

export default function ZoneSelector({ zones, loading, currentRoom, onSelectRoom }) {
  const [open, setOpen] = useState(false)

  if (loading && zones.length === 0) {
    return (
      <div className="zone-selector">
        <div className="zone-trigger zone-trigger--loading">
          <span className="spinner" style={{ width: 12, height: 12 }} />
          <span>Discovering zones...</span>
        </div>
      </div>
    )
  }

  if (zones.length === 0) {
    return (
      <div className="zone-selector">
        <div className="zone-trigger zone-trigger--empty">
          <Speaker size={14} />
          <span>{currentRoom || 'No zones found'}</span>
        </div>
      </div>
    )
  }

  const currentZone = zones.find(z =>
    z.name === currentRoom || z.members?.some(m => m.roomName === currentRoom)
  )

  return (
    <div className="zone-selector">
      <button
        className="zone-trigger"
        onClick={() => setOpen(v => !v)}
      >
        <Speaker size={14} />
        <span className="zone-trigger-name">{currentRoom || 'Select Zone'}</span>
        <span className="zone-trigger-count">{zones.length} zone{zones.length !== 1 ? 's' : ''}</span>
        <ChevronDown size={14} className={`zone-chevron ${open ? 'open' : ''}`} />
      </button>

      {open && (
        <>
          <div className="zone-backdrop" onClick={() => setOpen(false)} />
          <div className="zone-dropdown">
            <div className="zone-dropdown-header">Zones</div>
            {zones.map(zone => {
              const isActive = zone.name === currentRoom ||
                zone.members?.some(m => m.roomName === currentRoom)
              const isPlaying = zone.state?.playbackState === 'PLAYING'
              const isPaused = zone.state?.playbackState === 'PAUSED_PLAYBACK'
              const track = zone.state?.currentTrack

              return (
                <button
                  key={zone.uuid}
                  className={`zone-item ${isActive ? 'zone-item--active' : ''}`}
                  onClick={() => {
                    onSelectRoom(zone.name)
                    setOpen(false)
                  }}
                >
                  <div className="zone-item-main">
                    <div className="zone-item-name">
                      {isPlaying && <span className="zone-playing-dot" />}
                      {zone.name}
                    </div>
                    {zone.members?.length > 1 && (
                      <div className="zone-item-members">
                        {zone.members.map(m => m.roomName).join(' + ')}
                      </div>
                    )}
                  </div>
                  <div className="zone-item-status">
                    {isPlaying && track?.title && (
                      <span className="zone-item-track">
                        <Music2 size={10} />
                        {track.title}
                      </span>
                    )}
                    {isPaused && (
                      <span className="zone-item-track zone-item-track--paused">
                        <Pause size={10} />
                        Paused
                      </span>
                    )}
                    {zone.state?.volume !== undefined && (
                      <span className="zone-item-vol">
                        <Volume2 size={10} />
                        {zone.state.volume}
                      </span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
