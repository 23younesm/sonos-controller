import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import http from 'http'
import https from 'https'
import fs from 'fs'
import path from 'path'

const DATA_FILE = path.resolve(__dirname, 'sonos-data.json')
const CONFIG_FILE = path.resolve(__dirname, 'property-config.json')

function sonosStorePlugin() {
  return {
    name: 'sonos-store',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url.split('?')[0]
        if (url !== '/sonos-store') return next()

        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          res.end()
          return
        }

        if (req.method === 'GET') {
          fs.promises.readFile(DATA_FILE, 'utf8')
            .then(raw => JSON.parse(raw))
            .catch(() => ({}))
            .then(data => {
              res.statusCode = 200
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify(data))
            })
          return
        }

        if (req.method === 'POST') {
          let body = ''
          req.on('data', (chunk) => { body += chunk })
          req.on('end', async () => {
            try {
              const updates = JSON.parse(body)
              const existing = await fs.promises.readFile(DATA_FILE, 'utf8')
                .then(raw => JSON.parse(raw))
                .catch(() => ({}))
              await fs.promises.writeFile(DATA_FILE, JSON.stringify({ ...existing, ...updates }, null, 2))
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

        next()
      })
    },
  }
}

function sonosProxyPlugin() {
  return {
    name: 'sonos-proxy',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url.startsWith('/sonos-proxy')) return next()

        const queryStart = req.url.indexOf('?')
        const qs = queryStart !== -1 ? req.url.slice(queryStart + 1) : ''
        const params = new URLSearchParams(qs)
        const targetUrl = params.get('url')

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
        const proxyReq = transport.request(targetUrl, { method: 'GET', timeout: 8000 }, (proxyRes) => {
          res.statusCode = proxyRes.statusCode
          const contentType = proxyRes.headers['content-type']
          if (contentType) res.setHeader('Content-Type', contentType)
          const chunks = []
          proxyRes.on('data', (chunk) => { chunks.push(chunk) })
          proxyRes.on('end', () => res.end(Buffer.concat(chunks)))
        })

        proxyReq.on('timeout', () => {
          proxyReq.destroy()
          res.statusCode = 504
          res.end(JSON.stringify({ error: 'Gateway timeout' }))
        })

        proxyReq.on('error', (err) => {
          res.statusCode = 502
          res.end(JSON.stringify({ error: err.code || err.message || 'ECONNREFUSED' }))
        })

        proxyReq.end()
      })
    },
  }
}

function propertyConfigPlugin() {
  return {
    name: 'property-config',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url.split('?')[0] !== '/api/property-config') return next()
        res.setHeader('Content-Type', 'application/json')
        fs.promises.readFile(CONFIG_FILE, 'utf8')
          .then(raw => { res.statusCode = 200; res.end(raw) })
          .catch(() => {
            res.statusCode = 200
            res.end(JSON.stringify({ name: 'Sonos Controller', subtitle: 'Sound System', theme: {} }))
          })
      })
    },
  }
}

function apiZonesPlugin() {
  return {
    name: 'api-zones',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url.split('?')[0] !== '/api/zones') return next()
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.statusCode = 200
        res.end(JSON.stringify({ useProxy: true }))
      })
    },
  }
}

function apiSonosPlugin() {
  return {
    name: 'api-sonos',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url.startsWith('/api/sonos/')) return next()
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.statusCode = 501
        res.end(JSON.stringify({ error: 'Direct UPnP control requires the production server (npm start). Run: npm run build && node server.js' }))
      })
    },
  }
}

function apiSpotifyPlugin() {
  return {
    name: 'api-spotify',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url.startsWith('/api/spotify/')) return next()
        res.setHeader('Content-Type', 'application/json')
        res.statusCode = 501
        res.end(JSON.stringify({ error: 'Spotify integration requires the production server (npm start). Run: npm run build && node server.js' }))
      })
    },
  }
}

function healthPlugin() {
  return {
    name: 'health',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url.split('?')[0] !== '/health') return next()
        res.setHeader('Content-Type', 'application/json')
        res.statusCode = 200
        res.end(JSON.stringify({ status: 'ok' }))
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), sonosStorePlugin(), sonosProxyPlugin(), propertyConfigPlugin(), apiZonesPlugin(), apiSonosPlugin(), apiSpotifyPlugin(), healthPlugin()],
  server: {
    host: true,
    port: process.env.PORT ? parseInt(process.env.PORT) : 5173,
  },
})
