import { useState } from 'react'
import { CheckCircle, XCircle, Wifi } from 'lucide-react'

export default function ConnectionConfig({ config, onSave, onTest, testing }) {
  const [form, setForm] = useState({ room: config.room || '' })
  const [testResult, setTestResult] = useState(null)
  const [saved, setSaved] = useState(false)

  const handleTest = async () => {
    setTestResult(null)
    const result = await onTest({ ...config, room: form.room })
    setTestResult(result)
  }

  const handleSave = () => {
    onSave({ ...config, room: form.room })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="settings-card">
      <div className="form-group">
        <label className="form-label">Room Name</label>
        <input
          className="form-input"
          type="text"
          placeholder="Den"
          value={form.room}
          onChange={(e) => { setForm({ room: e.target.value }); setTestResult(null); setSaved(false) }}
        />
        <span style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
          Select a room from the zone picker above, or type a name manually
        </span>
      </div>

      {testResult && (
        <div className={`test-result ${testResult.ok ? 'success' : 'error'}`}>
          {testResult.ok ? <CheckCircle size={15} /> : <XCircle size={15} />}
          <span>{testResult.message}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <button
          className="btn btn-secondary"
          onClick={handleTest}
          disabled={testing || !form.room}
          style={{ flex: 1 }}
        >
          {testing ? (
            <>
              <span className="spinner" style={{ width: 14, height: 14 }} />
              Testing…
            </>
          ) : (
            <>
              <Wifi size={15} />
              Test Connection
            </>
          )}
        </button>

        <button
          className="btn btn-primary"
          onClick={handleSave}
          style={{ flex: 1 }}
        >
          {saved ? '✓ Saved' : 'Save'}
        </button>
      </div>

      <div
        style={{
          padding: '10px 12px',
          background: 'var(--bg-elevated)',
          borderRadius: 8,
          fontSize: 11,
          color: 'var(--text-muted)',
          lineHeight: 1.6,
          borderLeft: '2px solid var(--border)',
        }}
      >
        <strong style={{ color: 'var(--text-secondary)' }}>Direct UPnP:</strong> This
        controller talks directly to your Sonos speakers over port 1400. No external
        API server is needed. Speaker IPs are configured via the{' '}
        <code
          style={{
            background: 'var(--bg-card)',
            padding: '1px 5px',
            borderRadius: 3,
            fontFamily: 'monospace',
          }}
        >
          SONOS_DEVICES
        </code>{' '}
        environment variable.
      </div>
    </div>
  )
}
