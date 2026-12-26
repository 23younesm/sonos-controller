# Sonos Controller

A self-hosted web app for running a property's Sonos system from any browser on the network. It covers speakers, groups, volume, Spotify, TV audio and saved sound profiles in one page, branded for your property.

It talks to the speakers directly over your local network. There's no Sonos cloud account to connect and no separate Sonos API service to run.

---

## Contents

- [What it does](#what-it-does)
- [Quick start (Docker)](#quick-start-docker)
- [Setting up Spotify](#setting-up-spotify)
- [Configuration](#configuration)
- [Running without Docker](#running-without-docker)
- [Branding your property](#branding-your-property)
- [Moving to a new location](#moving-to-a-new-location)
- [Troubleshooting](#troubleshooting)
- [How it works](#how-it-works)
- [License](#license)

---

## What it does

### Speakers and groups
- Every speaker on the network shows up as a card. Tap one to control it.
- **Create Group** (or **Edit Group** once a group exists) turns on checkboxes. Tick the speakers you want together and press **Done**. There's one group at a time, and any speaker you leave unticked is taken out of it.
- Grouped speakers sit inside an outlined **Group** box, and the rest are listed under **Not grouped**.
- Works with more than one Sonos system on the same network, for example older S1 speakers alongside newer S2 ones. Speakers on different systems can't be grouped together; that's a Sonos limit.

### Volume
- **Master slider:** controls the selected speaker or, when grouped, the whole group. It always shows the group's average volume.
  - At **0** every speaker in the group is at 0, and at **100** every speaker is at 100.
  - In between, each speaker keeps its place relative to the others, so the louder speaker stays louder.
- **Individual sliders:** appear for each speaker in the selected group. Moving one changes only that speaker, and the master updates to the new average.
- **Phone volume buttons:** on a phone, the hardware volume buttons move the master slider while the page is open.

### Spotify
- Search songs, albums, artists and playlists, and browse your playlists and recently played songs.
- Tap anywhere on a song to play it on the selected speaker or group. Tapping a song inside an album or playlist starts there and carries on through the rest of the list.
- Playback goes straight to the Sonos speakers, so nothing needs to be playing on a phone first. You can still send playback to a Spotify Connect device from the phone-icon menu.

### Now Playing
- Shows the track, artist and album art, with play/pause, skip and previous.
- Has a queue view and an expanded full-screen view with colours taken from the album art.

### TV audio
- When a soundbar switches to its TV input, Now Playing shows a TV view instead of "Nothing playing".
- That view lets you turn Speech Enhancement and Night Mode on or off, and shows the subwoofer's settings.

### Profiles
- Save sound settings as named profiles, such as "Movie Night" or "Late Night". A profile stores volume, bass, treble, night mode, speech enhancement and subwoofer settings.
- Apply a profile in one tap, or capture the speaker's current settings as a new profile.

### Settings
- **Session watcher:** sets a starting volume automatically when playback begins.
- **Activity log:** records every change made through the app.

---

## Quick start (Docker)

**You'll need:**
- Docker (Docker Desktop on Windows or macOS).
- The computer running it on the same network as the speakers.
- Each speaker's IP address. The Sonos app lists every speaker with its IP on the **About My System** screen, under Settings.

**1. Get the code**

```bash
git clone https://github.com/23younesm/sonos-controller.git
cd sonos-controller
```

**2. Create a `.env` file** in the project folder:

```ini
# Every speaker's IP, comma-separated
SONOS_DEVICES=192.168.1.20,192.168.1.21,192.168.1.22

# Optional: Spotify (see "Setting up Spotify")
SPOTIFY_CLIENT_ID=
SPOTIFY_CLIENT_SECRET=
SPOTIFY_REDIRECT_URI=http://127.0.0.1:3000/api/spotify/callback
```

**3. Start it**

```bash
docker compose up -d --build
```

Open **http://localhost:3000**. Other devices on the network can use `http://<this-computer's-IP>:3000`.

**Updating** after pulling new code:

```bash
git pull
docker compose up -d --build
```

Saved profiles, settings and your Spotify login live in a Docker volume (`sonos-data`), so they survive rebuilds.

---

## Setting up Spotify

Spotify is optional. You need Spotify Premium, and Spotify must be added to the Sonos system in the Sonos app.

1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create an app.
2. Add this redirect URI to the app, exactly as shown:
   ```
   http://127.0.0.1:3000/api/spotify/callback
   ```
   If you open the controller at a different address, use that address instead, followed by `/api/spotify/callback`, and set the same value as `SPOTIFY_REDIRECT_URI`.
3. Copy the app's **Client ID** and **Client Secret** into `.env`.
4. Restart with `docker compose up -d --build`, then press **Log in with Spotify** in the app.

The controller needs your Sonos system's Spotify account details. It reads them automatically from any Spotify item in your **Sonos Favorites**. If songs won't play, add one Spotify song or playlist to Sonos Favorites in the Sonos app, or set `SONOS_SPOTIFY_SN` and `SONOS_SPOTIFY_REGION` yourself (see [Configuration](#configuration)).

---

## Configuration

All settings go in `.env`. Docker reads it through `env_file` in `docker-compose.yml`, and `npm start` reads it directly.

| Variable | Required | Description |
|---|---|---|
| `SONOS_DEVICES` | **Yes** | Comma-separated IPs of every speaker. Listing all of them is safest. |
| `SPOTIFY_CLIENT_ID` | For Spotify | From your Spotify developer app. |
| `SPOTIFY_CLIENT_SECRET` | For Spotify | From your Spotify developer app. |
| `SPOTIFY_REDIRECT_URI` | For Spotify | Must match the app's redirect URI. Default: `http://127.0.0.1:3000/api/spotify/callback`. |
| `SONOS_SPOTIFY_SN` | No | Spotify account number on the Sonos system. Normally detected automatically. |
| `SONOS_SPOTIFY_REGION` | No | Sonos Spotify service ID (`3079` in the US, `2311` in Europe). Normally detected automatically. |
| `PORT` | No | Port the server listens on. Default: `3000`. |
| `DATA_DIR` | No | Folder for saved settings and the Spotify login. Docker uses `/data`. |
| `CONFIG_DIR` | No | Folder holding `property-config.json`. Docker uses `/config`. |

`.env` and `spotify-tokens.json` hold secrets. Both are listed in `.gitignore` and `.dockerignore`, so they stay out of git and the Docker build.

---

## Running without Docker

You need Node.js 20 or newer.

```bash
npm install
npm run build
npm start
```

This serves the app on http://localhost:3000, using the same `.env`.

**For UI work**, `npm run dev` starts a hot-reloading dev server on http://localhost:5173. It serves the page, branding and zone list, but speaker controls and Spotify only work through `npm start` or Docker.

---

## Branding your property

Edit `property-config.json` to set the name, logo and colours. Docker mounts it read-only, so restart the container after changing it.

```json
{
  "name": "Hemlock Hollow Farms",
  "subtitle": "Sound System",
  "established": "2022",
  "logo": "/logo.png",
  "favicon": "",
  "theme": {
    "accentPrimary": "#c4714a",
    "accentSecondary": "#e8956b",
    "bgPrimary": "#0a0908",
    "bgSecondary": "#12100e",
    "bgCard": "#1a1714",
    "bgElevated": "#221f1b",
    "headerBg": "rgba(10, 9, 8, 0.9)",
    "navBg": "rgba(10, 9, 8, 0.92)"
  }
}
```

| Field | Description |
|---|---|
| `name` | Shown in the header and the browser tab. |
| `subtitle` | Small text under the name. |
| `established` | Year shown in the About section. |
| `logo` | Path or URL of the header logo. Files in `public/` are served from `/`, for example `/logo.png`. |
| `favicon` | Path or URL of the browser tab icon. |
| `theme` | Accent and background colours. |

There are ready-made examples in [examples/](examples/).

---

## Moving to a new location

Speaker IPs change when the system moves to a new network.

1. Get the new IPs from the **About My System** screen in the Sonos app.
2. Replace `SONOS_DEVICES` in `.env` with the new IPs.
3. Run `docker compose up -d --build`.

If the room saved in the app no longer exists, the app picks a room automatically, preferring one that's playing. Saved Spotify account details are looked up again for each speaker.

---

## Troubleshooting

| Problem | What to check |
|---|---|
| **Speakers are missing** | Check that `SONOS_DEVICES` lists every speaker's current IP. The IPs may have changed. |
| **The page won't load, and the container shows "Created" instead of "Up"** | Something else is using port 3000, often an old `node server.js`. Stop it, then run `docker compose up -d`. |
| **Spotify says there's no client ID** | Check the three `SPOTIFY_` lines in `.env`, then rebuild with `docker compose up -d --build`. A plain `restart` doesn't pick up `.env` changes. |
| **A song won't play** | A red message in the corner explains why. The usual fixes are adding a Spotify item to Sonos Favorites, or setting `SONOS_SPOTIFY_SN` and `SONOS_SPOTIFY_REGION`. |
| **A playlist shows no songs** | Spotify's developer API blocks the track lists of many of Spotify's own playlists, such as "2010s Pop Hits". Your own playlists work. |
| **Grouping doesn't work** | Speakers on different Sonos systems (S1 vs S2) can't be grouped together. |
| **Volume changes on its own** | The Sonos app, other controllers and TV remotes can all change volume. Check the Activity Log to see whether a change came from this app. |

---

## How it works

```
Browser ──► server.js (Node, port 3000) ──► Sonos speakers (UPnP on port 1400)
                    │
                    └──► Spotify Web API (search, library, login)
```

- **No extra service:** `server.js` serves the built app and sends UPnP commands straight to each speaker. You don't need node-sonos-http-api or the Sonos cloud.
- **Groups:** read from each speaker's zone-group state, so newer firmware and more than one Sonos system both work.
- **Spotify playback:** the server loads the Spotify item into the Sonos queue and starts it, the same way the Sonos app does. The Spotify API is used only for browsing.
- **Volume:** worked out in the browser, then written to each speaker individually.

### API

| Endpoint | Purpose |
|---|---|
| `GET /api/zones` | Speakers, groups, playback state and volumes. |
| `GET /api/sonos/{room}/{action}/{value}` | Speaker commands: `play`, `pause`, `next`, `previous`, `volume`, `groupvolume`, `bass`, `treble`, `nightmode`, `speechenhancement`, `sub`, `leave`, `add`, `queue`, `state`, `spotify`. |
| `GET /api/sonos/{room}/spotify/{uri}[/{trackUri}]` | Play a Spotify track, album, playlist or artist on the room's group, optionally starting at a given track. |
| `/api/spotify/*` | Spotify login, search, library and Spotify Connect. |
| `GET /api/property-config` | Branding. |
| `GET /health` | Health check, used by Docker. |

---

## License

[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Free for personal and non-commercial use; commercial use needs written permission.
