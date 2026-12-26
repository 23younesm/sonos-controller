/**
 * Production server for Sonos Controller.
 * Serves the built React app from dist/ and provides API endpoints
 * for Sonos proxy, state persistence, property config, and zone discovery.
 *
 * Usage:
 *   PORT=3000 SONOS_DEVICES=192.168.1.20,192.168.1.21 node server.js
 */

import http  from 'http'
import https from 'https'
import fs    from 'fs'
import path  from 'path'
import { fileURLToPath } from 'url'

// Load .env file (no dependency needed)
const __dirname = path.dirname(fileURLToPath(import.meta.url))
try {
  const envPath = path.resolve(__dirname, '.env')
  const envContent = fs.readFileSync(envPath, 'utf8')
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq === -1) continue
    const key = trimmed.slice(0, eq).trim()
    const val = trimmed.slice(eq + 1).trim()
    if (!process.env[key]) process.env[key] = val
  }
} catch {}

const PORT          = parseInt(process.env.PORT || '3000')
const SONOS_DEVICES = (process.env.SONOS_DEVICES || '').split(',').map(s => s.trim()).filter(Boolean)
const DATA_FILE     = path.resolve(process.env.DATA_DIR || __dirname, 'sonos-data.json')
const CONFIG_FILE   = path.resolve(process.env.CONFIG_DIR || __dirname, 'property-config.json')
const DIST_DIR      = path.resolve(__dirname, 'dist')

const SPOTIFY_CLIENT_ID     = process.env.SPOTIFY_CLIENT_ID || ''
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET || ''
const SPOTIFY_REDIRECT_URI  = process.env.SPOTIFY_REDIRECT_URI || 'http://127.0.0.1:3000/api/spotify/callback'
const SPOTIFY_TOKEN_FILE    = path.resolve(process.env.DATA_DIR || __dirname, 'spotify-tokens.json')

const MIME = {
  '.html':  'text/html; charset=utf-8',
  '.js':    'application/javascript',
  '.css':   'text/css',
  '.json':  'application/json',
  '.png':   'image/png',
  '.jpg':   'image/jpeg',
  '.jpeg':  'image/jpeg',
  '.svg':   'image/svg+xml',
  '.ico':   'image/x-icon',
  '.woff':  'font/woff',
  '.woff2': 'font/woff2',
  '.ttf':   'font/ttf',
  '.webp':  'image/webp',
}

// ── Static file server with SPA fallback ──────────────────────────────────────

async function serveStatic(req, res) {
  const urlPath  = req.url.split('?')[0]
  const filePath = path.join(DIST_DIR, urlPath)

  if (!filePath.startsWith(DIST_DIR)) {
    res.statusCode = 403
    res.end('Forbidden')
    return
  }

  const tryFile = async (fp) => {
    const data = await fs.promises.readFile(fp)
    const ext  = path.extname(fp)
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream')
    res.statusCode = 200
    res.end(data)
  }

  try {
    await tryFile(filePath)
  } catch {
    try {
      await tryFile(path.join(DIST_DIR, 'index.html'))
    } catch {
      res.statusCode = 404
      res.end('Not found')
    }
  }
}

// ── /sonos-store — persists app state to sonos-data.json ──────────────────────

function handleStore(req, res) {
  res.setHeader('Access-Control-Allow-Origin',  '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.end()
    return
  }

  if (req.method === 'GET') {
    fs.promises.readFile(DATA_FILE, 'utf8')
      .then(raw  => JSON.parse(raw))
      .catch(()  => ({}))
      .then(data => {
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(data))
      })
    return
  }

  if (req.method === 'POST') {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', async () => {
      try {
        const updates  = JSON.parse(body)
        const existing = await fs.promises.readFile(DATA_FILE, 'utf8')
          .then(raw => JSON.parse(raw))
          .catch(()  => ({}))
        await fs.promises.writeFile(
          DATA_FILE,
          JSON.stringify({ ...existing, ...updates }, null, 2),
        )
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ ok: true }))
      } catch (e) {
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ error: e.message }))
      }
    })
    return
  }

  res.statusCode = 405
  res.end('Method not allowed')
}

// ── /sonos-proxy — forwards requests to Sonos API, bypassing CORS ─────────────

function handleProxy(req, res) {
  const qs        = req.url.includes('?') ? req.url.slice(req.url.indexOf('?') + 1) : ''
  const targetUrl = new URLSearchParams(qs).get('url')

  if (!targetUrl) {
    res.statusCode = 400
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: 'Missing url param' }))
    return
  }

  try { new URL(targetUrl) } catch {
    res.statusCode = 400
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ error: `Invalid URL: ${targetUrl}` }))
    return
  }

  res.setHeader('Access-Control-Allow-Origin', '*')

  const transport = targetUrl.startsWith('https:') ? https : http
  const proxyReq  = transport.request(targetUrl, { method: 'GET', timeout: 8000 }, proxyRes => {
    res.statusCode = proxyRes.statusCode
    const ct = proxyRes.headers['content-type']
    if (ct) res.setHeader('Content-Type', ct)
    const chunks = []
    proxyRes.on('data', chunk => chunks.push(chunk))
    proxyRes.on('end',  ()    => res.end(Buffer.concat(chunks)))
  })

  proxyReq.on('timeout', () => {
    proxyReq.destroy()
    res.statusCode = 504
    res.end(JSON.stringify({ error: 'Gateway timeout' }))
  })

  proxyReq.on('error', err => {
    res.statusCode = 502
    res.end(JSON.stringify({ error: err.code || err.message || 'ECONNREFUSED' }))
  })

  proxyReq.end()
}

// ── /api/property-config — serves the property branding config ────────────────

function handlePropertyConfig(req, res) {
  res.setHeader('Content-Type', 'application/json')
  fs.promises.readFile(CONFIG_FILE, 'utf8')
    .then(raw => {
      res.statusCode = 200
      res.end(raw)
    })
    .catch(() => {
      res.statusCode = 200
      res.end(JSON.stringify({ name: 'Sonos Controller', subtitle: 'Sound System', theme: {} }))
    })
}

// ── Direct Sonos device query (port 1400) ─────────────────────────────────────

function fetchXml(ip, urlPath, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const req = http.request(`http://${ip}:1400${urlPath}`, { method: 'GET', timeout }, res => {
      const chunks = []
      res.on('data', c => chunks.push(c))
      res.on('end', () => resolve(Buffer.concat(chunks).toString()))
    })
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')) })
    req.on('error', reject)
    req.end()
  })
}

function extractTag(xml, tag) {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`))
  return m ? m[1] : ''
}

async function queryDevice(ip) {
  try {
    const xml = await fetchXml(ip, '/xml/device_description.xml')
    const roomName = extractTag(xml, 'roomName')
    const modelName = extractTag(xml, 'modelName')
    const udn = extractTag(xml, 'UDN')
    if (!roomName) return null
    return { ip, roomName, modelName, uuid: udn.replace('uuid:', '') }
  } catch { return null }
}

async function queryDeviceState(ip) {
  try {
    const xml = await fetchXml(ip, '/status/topology')
    return xml
  } catch { return null }
}

// ── UPnP SOAP Control Layer ──────────────────────────────────────────────────

const AVT = 'urn:schemas-upnp-org:service:AVTransport:1'
const RC  = 'urn:schemas-upnp-org:service:RenderingControl:1'
const GRC = 'urn:schemas-upnp-org:service:GroupRenderingControl:1'

function soapRequest(ip, endpoint, serviceType, action, bodyXml = '') {
  return new Promise((resolve, reject) => {
    const xml = `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${serviceType}">${bodyXml}</u:${action}></s:Body></s:Envelope>`
    const req = http.request(`http://${ip}:1400${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        'SOAPAction': `"${serviceType}#${action}"`,
        'Content-Length': Buffer.byteLength(xml),
      },
      timeout: 5000,
    }, res => {
      const chunks = []
      res.on('data', c => chunks.push(c))
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString()
        if (res.statusCode >= 400) {
          const code = extractTag(body, 'errorCode')
          reject(new Error(`${action} failed (HTTP ${res.statusCode}${code ? `, UPnP ${code}` : ''})`))
        } else resolve(body)
      })
    })
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')) })
    req.on('error', reject)
    req.write(xml)
    req.end()
  })
}

function xmlDecode(str) {
  return str.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
}

function timeToSeconds(hms) {
  if (!hms || hms === 'NOT_IMPLEMENTED') return 0
  const p = hms.split(':').map(Number)
  return (p[0] || 0) * 3600 + (p[1] || 0) * 60 + (p[2] || 0)
}

function parseDIDL(raw) {
  if (!raw || raw === 'NOT_IMPLEMENTED') return {}
  const xml = xmlDecode(raw)
  return {
    title: extractTag(xml, 'dc:title'),
    artist: extractTag(xml, 'dc:creator') || extractTag(xml, 'upnp:artist'),
    album: extractTag(xml, 'upnp:album'),
    albumArtUri: extractTag(xml, 'upnp:albumArtURI'),
  }
}

const deviceMap = new Map()

async function refreshDeviceMap() {
  const results = await Promise.all(SONOS_DEVICES.map(queryDevice))
  for (const d of results) {
    if (d) deviceMap.set(d.roomName, { ip: d.ip, uuid: d.uuid })
  }
}

function findDeviceIp(room) {
  return deviceMap.get(room)?.ip || null
}

async function getFullState(ip) {
  const [transport, position, volumeXml, ...eqs] = await Promise.allSettled([
    soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'GetTransportInfo', '<InstanceID>0</InstanceID>'),
    soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'GetPositionInfo', '<InstanceID>0</InstanceID>'),
    soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'GetVolume', '<InstanceID>0</InstanceID><Channel>Master</Channel>'),
    soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'GetEQ', '<InstanceID>0</InstanceID><EQType>Bass</EQType>'),
    soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'GetEQ', '<InstanceID>0</InstanceID><EQType>Treble</EQType>'),
    soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'GetEQ', '<InstanceID>0</InstanceID><EQType>NightMode</EQType>'),
    soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'GetEQ', '<InstanceID>0</InstanceID><EQType>DialogLevel</EQType>'),
    soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'GetEQ', '<InstanceID>0</InstanceID><EQType>SubEnabled</EQType>'),
    soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'GetEQ', '<InstanceID>0</InstanceID><EQType>SubGain</EQType>'),
  ])

  const val = (r) => r.status === 'fulfilled' ? r.value : ''
  const eqVal = (r) => {
    if (r.status !== 'fulfilled') return undefined
    const v = extractTag(r.value, 'CurrentValue')
    return v !== '' ? Number(v) : undefined
  }

  const posXml = val(position)
  const trackMeta = extractTag(posXml, 'TrackMetaData')
  const trackURI = extractTag(posXml, 'TrackURI')
  const duration = extractTag(posXml, 'TrackDuration')
  const relTime = extractTag(posXml, 'RelTime')
  const trackNo = Number(extractTag(posXml, 'Track')) || 1
  const track = parseDIDL(trackMeta)
  const volume = Number(extractTag(val(volumeXml), 'CurrentVolume')) || 0

  return {
    volume,
    mute: false,
    equalizer: {
      bass: eqVal(eqs[0]) ?? 0,
      treble: eqVal(eqs[1]) ?? 0,
      nightMode: (eqVal(eqs[2]) ?? 0) === 1,
      speechEnhancement: (eqVal(eqs[3]) ?? 0) === 1,
    },
    sub: {
      enabled: (eqVal(eqs[4]) ?? 0) === 1,
      gain: eqVal(eqs[5]) ?? 0,
    },
    currentTrack: {
      title: track.title || '',
      artist: track.artist || '',
      album: track.album || '',
      albumArtUri: track.albumArtUri || '',
      duration: timeToSeconds(duration),
      uri: trackURI,
      type: 'track',
    },
    trackNo,
    elapsedTime: timeToSeconds(relTime),
    elapsedTimeFormatted: relTime || '00:00:00',
    playbackState: extractTag(val(transport), 'CurrentTransportState') || 'STOPPED',
    playMode: { repeat: 'none', shuffle: false, crossfade: false },
  }
}

let zonesCache = null
let zonesCacheTime = 0
const ZONES_CACHE_TTL = 2000

async function getEnrichedZones() {
  if (zonesCache && Date.now() - zonesCacheTime < ZONES_CACHE_TTL) return zonesCache
  if (SONOS_DEVICES.length === 0) return []
  if (deviceMap.size === 0) await refreshDeviceMap()

  // Group layout comes from ZoneGroupTopology (the old /status/topology page is empty on current firmware)
  // There can be more than one Sonos system (e.g. S1 + S2): ask until every listed device is covered
  const zgsList = []
  const covered = new Set()
  for (const ip of SONOS_DEVICES) {
    if (covered.has(ip)) continue
    try {
      const resp = await soapRequest(ip, '/ZoneGroupTopology/Control', 'urn:schemas-upnp-org:service:ZoneGroupTopology:1', 'GetZoneGroupState', '')
      const x = xmlDecode(extractTag(resp, 'ZoneGroupState') || '')
      if (!x.includes('<ZoneGroup ')) continue
      zgsList.push(x)
      for (const m of x.matchAll(/Location="http:\/\/([^:/"]+)/g)) covered.add(m[1])
    } catch {}
  }
  const zgs = zgsList.join('')

  const groups = new Map()
  if (zgs && zgs.includes('<ZoneGroup ')) {
    const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1]
    const groupRe = /<ZoneGroup\b([^>]*)>([\s\S]*?)<\/ZoneGroup>/g
    let gm
    while ((gm = groupRe.exec(zgs)) !== null) {
      const coordUuid = attr(gm[1], 'Coordinator')
      const g = { coordinator: null, members: [] }
      const memberRe = /<ZoneGroupMember\b([^>]*?)\/?>/g
      let mm
      while ((mm = memberRe.exec(gm[2])) !== null) {
        const a = mm[1]
        if (attr(a, 'Invisible') === '1') continue // bonded subs / surrounds
        const uuid = attr(a, 'UUID')
        const ip = (attr(a, 'Location') || '').match(/http:\/\/([^:/]+)/)?.[1]
        const roomName = xmlDecode(attr(a, 'ZoneName') || '')
        if (!uuid || !ip || !roomName) continue
        const player = { roomName, ip, uuid }
        if (uuid === coordUuid) g.coordinator = player
        g.members.push(player)
        deviceMap.set(roomName, { ip, uuid })
      }
      if (g.members.length) groups.set(coordUuid, g)
    }
  } else {
    for (const [room, { ip, uuid }] of deviceMap) {
      groups.set(uuid, { coordinator: { roomName: room, ip, uuid }, members: [{ roomName: room, ip, uuid }] })
    }
  }

  const entries = Array.from(groups.values()).filter(g => g.coordinator)
  const states = await Promise.allSettled(entries.map(g => getFullState(g.coordinator.ip)))

  const memberVolPromises = []
  const memberVolKeys = []
  for (let i = 0; i < entries.length; i++) {
    for (const m of entries[i].members) {
      if (m.uuid !== entries[i].coordinator.uuid) {
        memberVolKeys.push({ i, uuid: m.uuid })
        memberVolPromises.push(
          soapRequest(m.ip, '/MediaRenderer/RenderingControl/Control', RC, 'GetVolume', '<InstanceID>0</InstanceID><Channel>Master</Channel>').catch(() => '')
        )
      }
    }
  }
  const memberVols = await Promise.all(memberVolPromises)
  const volMap = new Map()
  memberVolKeys.forEach((k, j) => {
    volMap.set(k.uuid, Number(extractTag(typeof memberVols[j] === 'string' ? memberVols[j] : '', 'CurrentVolume')) || 0)
  })

  const zones = entries.map((g, i) => {
    const st = states[i].status === 'fulfilled' ? states[i].value : {
      volume: 0, playbackState: 'STOPPED', currentTrack: {}, equalizer: {}, sub: {}, mute: false,
    }
    return {
      uuid: g.coordinator.uuid,
      coordinator: {
        uuid: g.coordinator.uuid,
        roomName: g.coordinator.roomName,
        state: st,
        coordinator: g.coordinator.uuid,
        groupState: { volume: st.volume, mute: false },
      },
      members: g.members.map(m => ({
        uuid: m.uuid,
        roomName: m.roomName,
        state: m.uuid === g.coordinator.uuid ? st : { volume: volMap.get(m.uuid) || 0 },
        coordinator: g.coordinator.uuid,
        groupState: { volume: st.volume, mute: false },
      })),
    }
  })

  zonesCache = zones
  zonesCacheTime = Date.now()
  return zones
}

// ── Spotify on Sonos (played by the speaker itself, no Spotify Connect needed) ──
const CD = 'urn:schemas-upnp-org:service:ContentDirectory:1'
const xmlEncode = (str) => String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const spotifyAccounts = new Map() // per speaker: each Sonos system has its own account details
async function getSpotifyAccount(ip) {
  if (spotifyAccounts.has(ip)) return spotifyAccounts.get(ip)
  let sn = process.env.SONOS_SPOTIFY_SN || ''
  let region = process.env.SONOS_SPOTIFY_REGION || ''
  if (!sn || !region) {
    // Read it off a Spotify item in Sonos Favorites
    try {
      const resp = await soapRequest(ip, '/MediaServer/ContentDirectory/Control', CD, 'Browse',
        '<ObjectID>FV:2</ObjectID><BrowseFlag>BrowseDirectChildren</BrowseFlag><Filter>*</Filter><StartingIndex>0</StartingIndex><RequestedCount>100</RequestedCount><SortCriteria></SortCriteria>')
      const xml = xmlDecode(xmlDecode(extractTag(resp, 'Result') || ''))
      for (const item of xml.split('<item').slice(1)) {
        const snMatch = item.match(/sid=12&flags=\d+&sn=(\d+)/)
        if (!snMatch) continue
        const regMatch = item.match(/SA_RINCON(\d+)_X_#Svc\1-0-Token/)
        if (!sn) sn = snMatch[1]
        if (!region && regMatch) region = regMatch[1]
        if (sn && region) break
      }
    } catch {}
  }
  const account = { sn: sn || '1', region: region || '3079' }
  spotifyAccounts.set(ip, account)
  return account
}

function spotifyQueueItem(spotifyUri, { sn, region }) {
  const [, type, id] = spotifyUri.split(':')
  const enc = encodeURIComponent(spotifyUri).replace(/%3A/g, '%3a')
  const kinds = {
    track:    { prefix: '00032020', cls: 'object.item.audioItem.musicTrack', item: true },
    album:    { prefix: '1004206c', cls: 'object.container.album.musicAlbum' },
    playlist: { prefix: '1006206c', cls: 'object.container.playlistContainer' },
    artist:   { prefix: '000e206c', cls: 'object.container.playlistContainer', path: `spotify%3aartistTopTracks%3a${id}` },
  }
  const k = kinds[type]
  if (!k || !id) return null
  const path = k.path || enc
  const itemId = `${k.prefix}${path}`
  const uri = k.item
    ? `x-sonos-spotify:${path}?sid=12&flags=8224&sn=${sn}`
    : `x-rincon-cpcontainer:${itemId}?sid=12&flags=8300&sn=${sn}`
  const tag = k.item ? 'item' : 'container'
  const meta = `<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:r="urn:schemas-rinconnetworks-com:metadata-1-0/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"><${tag} id="${itemId}" parentID="" restricted="true"><dc:title></dc:title><upnp:class>${k.cls}</upnp:class><desc id="cdudn" nameSpace="urn:schemas-rinconnetworks-com:metadata-1-0/">SA_RINCON${region}_X_#Svc${region}-0-Token</desc></${tag}></DIDL-Lite>`
  return { uri, meta }
}

// Replace the group's queue with a Spotify track/album/playlist/artist and play it.
// startAt: optional spotify:track:ID inside the album/playlist to start from.
async function playSpotifyOnSonos(room, spotifyUri, startAt) {
  const zones = await getEnrichedZones()
  const zone = zones.find(z => z.members.some(m => m.roomName === room))
  const coordName = zone?.coordinator?.roomName || room
  const coord = deviceMap.get(coordName)
  if (!coord) return { error: `Room "${room}" not found`, status: 404 }
  const { ip, uuid } = coord

  const account = await getSpotifyAccount(ip)
  const q = spotifyQueueItem(spotifyUri, account)
  if (!q) return { error: `Unsupported Spotify URI: ${spotifyUri}`, status: 400 }

  await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'RemoveAllTracksFromQueue', '<InstanceID>0</InstanceID>')
  await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'AddURIToQueue',
    `<InstanceID>0</InstanceID><EnqueuedURI>${xmlEncode(q.uri)}</EnqueuedURI><EnqueuedURIMetaData>${xmlEncode(q.meta)}</EnqueuedURIMetaData><DesiredFirstTrackNumberEnqueued>0</DesiredFirstTrackNumberEnqueued><EnqueueAsNext>0</EnqueueAsNext>`)
  await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'SetAVTransportURI',
    `<InstanceID>0</InstanceID><CurrentURI>x-rincon-queue:${uuid}#0</CurrentURI><CurrentURIMetaData></CurrentURIMetaData>`)

  if (startAt && startAt.startsWith('spotify:track:')) {
    const trackId = startAt.split(':')[2]
    const tracks = await executeCommand(coordName, 'queue', '1000')
    const idx = Array.isArray(tracks) ? tracks.findIndex(t => (t.uri || '').includes(trackId)) : -1
    if (idx >= 0) {
      await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'Seek',
        `<InstanceID>0</InstanceID><Unit>TRACK_NR</Unit><Target>${idx + 1}</Target>`)
    }
  }
  await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'Play', '<InstanceID>0</InstanceID><Speed>1</Speed>')
  return { status: 'ok', room: coordName }
}

async function executeCommand(room, action, value) {
  let ip = findDeviceIp(room)
  if (!ip) {
    await refreshDeviceMap()
    ip = findDeviceIp(room)
    if (!ip) return { error: `Room "${room}" not found`, status: 404 }
  }
  try {
    switch (action) {
      case 'play':
        await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'Play', '<InstanceID>0</InstanceID><Speed>1</Speed>')
        return { status: 'ok' }
      case 'pause':
        await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'Pause', '<InstanceID>0</InstanceID>')
        return { status: 'ok' }
      case 'playpause': {
        const info = await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'GetTransportInfo', '<InstanceID>0</InstanceID>')
        const st = extractTag(info, 'CurrentTransportState')
        if (st === 'PLAYING') await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'Pause', '<InstanceID>0</InstanceID>')
        else await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'Play', '<InstanceID>0</InstanceID><Speed>1</Speed>')
        return { status: 'ok' }
      }
      case 'next':
        await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'Next', '<InstanceID>0</InstanceID>')
        return { status: 'ok' }
      case 'previous':
        await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'Previous', '<InstanceID>0</InstanceID>')
        return { status: 'ok' }
      case 'volume':
        await soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'SetVolume', `<InstanceID>0</InstanceID><Channel>Master</Channel><DesiredVolume>${value}</DesiredVolume>`)
        return { status: 'ok' }
      case 'groupvolume':
        await soapRequest(ip, '/MediaRenderer/GroupRenderingControl/Control', GRC, 'SetGroupVolume', `<InstanceID>0</InstanceID><DesiredVolume>${value}</DesiredVolume>`)
        return { status: 'ok' }
      case 'bass':
        await soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'SetEQ', `<InstanceID>0</InstanceID><EQType>Bass</EQType><DesiredValue>${value}</DesiredValue>`)
        return { status: 'ok' }
      case 'treble':
        await soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'SetEQ', `<InstanceID>0</InstanceID><EQType>Treble</EQType><DesiredValue>${value}</DesiredValue>`)
        return { status: 'ok' }
      case 'nightmode':
        await soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'SetEQ', `<InstanceID>0</InstanceID><EQType>NightMode</EQType><DesiredValue>${value === 'on' ? 1 : 0}</DesiredValue>`)
        return { status: 'ok' }
      case 'speechenhancement':
        await soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'SetEQ', `<InstanceID>0</InstanceID><EQType>DialogLevel</EQType><DesiredValue>${value === 'on' ? 1 : 0}</DesiredValue>`)
        return { status: 'ok' }
      case 'sub':
        if (value === 'on' || value === 'off') {
          await soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'SetEQ', `<InstanceID>0</InstanceID><EQType>SubEnabled</EQType><DesiredValue>${value === 'on' ? 1 : 0}</DesiredValue>`)
          return { status: 'ok' }
        }
        if (typeof value === 'string' && value.startsWith('gain/')) {
          await soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'SetEQ', `<InstanceID>0</InstanceID><EQType>SubGain</EQType><DesiredValue>${value.split('/')[1]}</DesiredValue>`)
          return { status: 'ok' }
        }
        return { error: 'Invalid sub command', status: 400 }
      case 'subwoofer':
        await soapRequest(ip, '/MediaRenderer/RenderingControl/Control', RC, 'SetEQ', `<InstanceID>0</InstanceID><EQType>SubGain</EQType><DesiredValue>${value}</DesiredValue>`)
        return { status: 'ok' }
      case 'state':
        return await getFullState(ip)
      case 'spotify': {
        // value: "spotify:album:ID" or "spotify:album:ID/spotify:track:ID"
        const [uri, startAt] = String(value || '').split('/')
        return await playSpotifyOnSonos(room, uri, startAt)
      }
      case 'leave':
        await soapRequest(ip, '/MediaRenderer/AVTransport/Control', AVT, 'BecomeCoordinatorOfStandaloneGroup', '<InstanceID>0</InstanceID>')
        zonesCache = null
        return { status: 'ok' }
      case 'add': {
        const targetIp = findDeviceIp(value)
        if (!targetIp) return { error: `Room "${value}" not found`, status: 404 }
        const coordUuid = deviceMap.get(room)?.uuid
        if (!coordUuid) return { error: `Room "${room}" UUID not found`, status: 404 }
        await soapRequest(targetIp, '/MediaRenderer/AVTransport/Control', AVT, 'SetAVTransportURI', `<InstanceID>0</InstanceID><CurrentURI>x-rincon:${coordUuid}</CurrentURI><CurrentURIMetaData></CurrentURIMetaData>`)
        zonesCache = null
        return { status: 'ok' }
      }
      case 'queue': {
        const limit = value || '200'
        const queueXml = await soapRequest(ip, '/MediaServer/ContentDirectory/Control', 'urn:schemas-upnp-org:service:ContentDirectory:1', 'Browse',
          `<ObjectID>Q:0</ObjectID><BrowseFlag>BrowseDirectChildren</BrowseFlag><Filter>dc:title,res,dc:creator,upnp:artist,upnp:album,upnp:albumArtURI</Filter><StartingIndex>0</StartingIndex><RequestedCount>${limit}</RequestedCount><SortCriteria></SortCriteria>`)
        const result = extractTag(queueXml, 'Result')
        if (!result) return []
        const decoded = xmlDecode(result)
        const tracks = []
        const itemRe = /<item[^>]*>([\s\S]*?)<\/item>/g
        let im
        while ((im = itemRe.exec(decoded)) !== null) {
          tracks.push({
            uri: extractTag(im[1], 'res'),
            title: extractTag(im[1], 'dc:title'),
            artist: extractTag(im[1], 'dc:creator') || extractTag(im[1], 'upnp:artist'),
            album: extractTag(im[1], 'upnp:album'),
            albumArtUri: extractTag(im[1], 'upnp:albumArtURI'),
          })
        }
        return tracks
      }
      default:
        return { error: `Unknown action: ${action}`, status: 400 }
    }
  } catch (err) {
    return { error: err.message, status: 500 }
  }
}

async function handleSonosControl(req, res) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Access-Control-Allow-Origin', '*')

  const urlPath = decodeURIComponent(req.url.split('?')[0].replace('/api/sonos/', ''))
  const parts = urlPath.split('/')
  const room = parts[0]
  const action = parts[1]
  const value = parts.slice(2).join('/') || undefined

  if (!room || !action) {
    res.statusCode = 400
    res.end(JSON.stringify({ error: 'Missing room or action' }))
    return
  }

  try {
    const result = await executeCommand(room, action, value)
    res.statusCode = typeof result?.status === 'number' ? result.status : 200
    res.end(JSON.stringify(result))
  } catch (err) {
    res.statusCode = 500
    res.end(JSON.stringify({ error: err.message }))
  }
}

// ── /api/zones — auto-discover Sonos zones ────────────────────────────────────

async function handleZones(req, res) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Access-Control-Allow-Origin', '*')

  if (SONOS_DEVICES.length > 0) {
    try {
      const zones = await getEnrichedZones()
      res.statusCode = 200
      res.end(JSON.stringify(zones))
      return
    } catch {}
  }

  res.statusCode = 200
  res.end(JSON.stringify([]))
}

// ── Spotify OAuth & API ─────────────────────────────────────────────────────

let spotifyTokens = { access_token: null, refresh_token: null, expires_at: 0 }
try {
  const raw = fs.readFileSync(SPOTIFY_TOKEN_FILE, 'utf8')
  spotifyTokens = JSON.parse(raw)
} catch {}

function saveSpotifyTokens() {
  fs.promises.writeFile(SPOTIFY_TOKEN_FILE, JSON.stringify(spotifyTokens, null, 2)).catch(() => {})
}

function spotifyApiRequest(urlPath, { method = 'GET', body, token } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath.startsWith('http') ? urlPath : `https://api.spotify.com/v1${urlPath}`)
    const options = {
      method,
      hostname: url.hostname,
      path: url.pathname + url.search,
      headers: {
        'Authorization': `Bearer ${token || spotifyTokens.access_token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      timeout: 10000,
    }
    const req = https.request(options, res => {
      const chunks = []
      res.on('data', c => chunks.push(c))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString()
        if (res.statusCode === 204) return resolve({})
        try { resolve(JSON.parse(text)) } catch { resolve({ _raw: text, _status: res.statusCode }) }
      })
    })
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')) })
    req.on('error', reject)
    if (body) req.write(JSON.stringify(body))
    req.end()
  })
}

async function spotifyTokenExchange(params) {
  return new Promise((resolve, reject) => {
    const body = new URLSearchParams(params).toString()
    const req = https.request({
      method: 'POST',
      hostname: 'accounts.spotify.com',
      path: '/api/token',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
        'Authorization': 'Basic ' + Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString('base64'),
      },
      timeout: 10000,
    }, res => {
      const chunks = []
      res.on('data', c => chunks.push(c))
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString())) } catch (e) { reject(e) }
      })
    })
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

async function ensureSpotifyToken() {
  if (!spotifyTokens.refresh_token) return false
  if (Date.now() < spotifyTokens.expires_at - 60000) return true
  try {
    const data = await spotifyTokenExchange({
      grant_type: 'refresh_token',
      refresh_token: spotifyTokens.refresh_token,
    })
    if (data.access_token) {
      spotifyTokens.access_token = data.access_token
      spotifyTokens.expires_at = Date.now() + (data.expires_in || 3600) * 1000
      if (data.refresh_token) spotifyTokens.refresh_token = data.refresh_token
      saveSpotifyTokens()
      return true
    }
  } catch {}
  return false
}

function handleSpotifyLogin(req, res) {
  if (!SPOTIFY_CLIENT_ID) {
    res.statusCode = 500
    res.end('SPOTIFY_CLIENT_ID not configured')
    return
  }
  const scopes = [
    'user-read-private', 'user-read-email',
    'user-read-playback-state', 'user-modify-playback-state', 'user-read-currently-playing',
    'playlist-read-private', 'playlist-read-collaborative',
    'user-library-read', 'user-read-recently-played',
    'streaming',
  ].join(' ')
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: SPOTIFY_CLIENT_ID,
    scope: scopes,
    redirect_uri: SPOTIFY_REDIRECT_URI,
    show_dialog: 'true',
  })
  res.writeHead(302, { Location: `https://accounts.spotify.com/authorize?${params}` })
  res.end()
}

async function handleSpotifyCallback(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`)
  const code = url.searchParams.get('code')
  const error = url.searchParams.get('error')
  if (error || !code) {
    res.writeHead(302, { Location: '/?spotify=error' })
    res.end()
    return
  }
  try {
    const data = await spotifyTokenExchange({
      grant_type: 'authorization_code',
      code,
      redirect_uri: SPOTIFY_REDIRECT_URI,
    })
    if (data.access_token) {
      spotifyTokens.access_token = data.access_token
      spotifyTokens.refresh_token = data.refresh_token
      spotifyTokens.expires_at = Date.now() + (data.expires_in || 3600) * 1000
      saveSpotifyTokens()
      res.writeHead(302, { Location: '/?spotify=ok' })
    } else {
      res.writeHead(302, { Location: '/?spotify=error' })
    }
  } catch {
    res.writeHead(302, { Location: '/?spotify=error' })
  }
  res.end()
}

async function handleSpotifyApi(req, res) {
  res.setHeader('Content-Type', 'application/json')

  const url = req.url.split('?')[0].replace('/api/spotify/', '')
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''

  if (url === 'login') return handleSpotifyLogin(req, res)
  if (url === 'callback') return handleSpotifyCallback(req, res)
  if (url === 'status') {
    res.end(JSON.stringify({ authenticated: !!spotifyTokens.refresh_token, hasCredentials: !!SPOTIFY_CLIENT_ID }))
    return
  }
  if (url === 'logout') {
    spotifyTokens = { access_token: null, refresh_token: null, expires_at: 0 }
    saveSpotifyTokens()
    res.end(JSON.stringify({ ok: true }))
    return
  }

  const valid = await ensureSpotifyToken()
  if (!valid) {
    res.statusCode = 401
    res.end(JSON.stringify({ error: 'Not authenticated with Spotify' }))
    return
  }

  try {
    let data
    switch (url) {
      case 'me':
        data = await spotifyApiRequest('/me')
        break
      case 'devices':
        data = await spotifyApiRequest('/me/player/devices')
        break
      case 'playlists':
        data = await spotifyApiRequest('/me/playlists?limit=50')
        break
      case 'recently-played':
        data = await spotifyApiRequest('/me/player/recently-played?limit=20')
        break
      case 'search': {
        const q = new URLSearchParams(qs).get('q')
        if (!q) { res.end(JSON.stringify({})); return }
        data = await spotifyApiRequest(`/search?q=${encodeURIComponent(q)}&type=track,album,artist,playlist&limit=10`)
        break
      }
      case 'play': {
        let body = null
        if (req.method === 'PUT') {
          const raw = await new Promise(r => { let b = ''; req.on('data', c => b += c); req.on('end', () => r(b)) })
          if (raw) body = JSON.parse(raw)
        }
        const deviceParam = new URLSearchParams(qs).get('device_id')
        const playUrl = `/me/player/play${deviceParam ? `?device_id=${deviceParam}` : ''}`
        data = await spotifyApiRequest(playUrl, { method: 'PUT', body })
        break
      }
      case 'pause':
        data = await spotifyApiRequest('/me/player/pause', { method: 'PUT' })
        break
      case 'next':
        data = await spotifyApiRequest('/me/player/next', { method: 'POST' })
        break
      case 'previous':
        data = await spotifyApiRequest('/me/player/previous', { method: 'POST' })
        break
      case 'transfer': {
        const raw = await new Promise(r => { let b = ''; req.on('data', c => b += c); req.on('end', () => r(b)) })
        const { device_id } = JSON.parse(raw)
        data = await spotifyApiRequest('/me/player', { method: 'PUT', body: { device_ids: [device_id], play: true } })
        break
      }
      case 'player':
        data = await spotifyApiRequest('/me/player')
        break
      default: {
        const m = url.match(/^playlists\/([^/]+)\/tracks$/)
        if (m) {
          data = await spotifyApiRequest(`/playlists/${m[1]}/tracks?limit=50`)
          break
        }
        const albumMatch = url.match(/^albums\/([^/]+)$/)
        if (albumMatch) {
          data = await spotifyApiRequest(`/albums/${albumMatch[1]}`)
          break
        }
        const artistMatch = url.match(/^artists\/([^/]+)$/)
        if (artistMatch) {
          data = await spotifyApiRequest(`/artists/${artistMatch[1]}`)
          break
        }
        const artistTopMatch = url.match(/^artists\/([^/]+)\/top-tracks$/)
        if (artistTopMatch) {
          data = await spotifyApiRequest(`/artists/${artistTopMatch[1]}/top-tracks?market=US`)
          break
        }
        const artistAlbumsMatch = url.match(/^artists\/([^/]+)\/albums$/)
        if (artistAlbumsMatch) {
          data = await spotifyApiRequest(`/artists/${artistAlbumsMatch[1]}/albums?limit=20&include_groups=album,single`)
          break
        }
        res.statusCode = 404
        res.end(JSON.stringify({ error: 'Unknown Spotify endpoint' }))
        return
      }
    }
    res.end(JSON.stringify(data ?? {}))
  } catch (err) {
    res.statusCode = 500
    res.end(JSON.stringify({ error: err.message }))
  }
}

// ── /health — Docker health check ────────────────────────────────────────────

function handleHealth(req, res) {
  res.setHeader('Content-Type', 'application/json')
  res.statusCode = 200
  res.end(JSON.stringify({ status: 'ok', uptime: process.uptime() }))
}

// ── Router ────────────────────────────────────────────────────────────────────

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0]
  if (url === '/health')                   return handleHealth(req, res)
  if (url === '/api/property-config')      return handlePropertyConfig(req, res)
  if (url === '/api/zones')                return handleZones(req, res)
  if (url.startsWith('/api/sonos/'))       return handleSonosControl(req, res)
  if (url.startsWith('/api/spotify/'))     return handleSpotifyApi(req, res)
  if (url === '/sonos-store')              return handleStore(req, res)
  if (url.startsWith('/sonos-proxy'))      return handleProxy(req, res)
  serveStatic(req, res)
})

server.listen(PORT, () => {
  console.log(`Sonos Controller running at http://localhost:${PORT}`)
  if (SONOS_DEVICES.length === 0) console.log('Warning: SONOS_DEVICES is empty, so no speakers will be found')
})
