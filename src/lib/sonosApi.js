export function sonosUrl(room, ...parts) {
  return `/api/sonos/${encodeURIComponent(room)}/${parts.join('/')}`
}
