// Generic helpers: find downloadable URLs inside any API response and send them.
const axios = require('axios')

const EXT = {
  audio: /\.(mp3|m4a|aac|opus|ogg|wav|flac)(\?|#|$)/i,
  video: /\.(mp4|webm|mov|mkv|m4v)(\?|#|$)/i,
  image: /\.(jpe?g|png|webp|gif)(\?|#|$)/i
}
const KEY = {
  audio: /audio|mp3|m4a|music|track|song/i,
  video: /video|mp4|nowm|hd|sd|play|watermark/i,
  image: /image|img|photo|pic|thumb|cover|avatar|poster|preview/i
}

function classify(url, key) {
  for (const k of ['audio', 'video', 'image']) if (EXT[k].test(url)) return k
  for (const k of ['audio', 'video', 'image']) if (KEY[k].test(key)) return k
  return 'other'
}

// findMedia(obj, prefer) -> { video:[], audio:[], image:[], other:[], prefer }
function findMedia(obj, prefer = 'video') {
  const found = { video: [], audio: [], image: [], other: [], prefer }
  const seen = new Set()
  const walk = (x, key = '', depth = 0) => {
    if (x == null || depth > 8) return
    if (typeof x === 'string') {
      if (!/^https?:\/\/\S+$/i.test(x) || seen.has(x)) return
      seen.add(x)
      const isThumb = /thumb|cover|poster|avatar|preview/i.test(key)
      const kind = classify(x, key)
      if (kind === 'other' && !/url|link|download|src|file|dl/i.test(key)) return // random page links
      found[isThumb && kind !== 'audio' && kind !== 'video' ? 'image' : kind].push(x)
      return
    }
    if (Array.isArray(x)) return x.forEach((v) => walk(v, key, depth + 1))
    if (typeof x === 'object') for (const [k, v] of Object.entries(x)) walk(v, k, depth + 1)
  }
  walk(obj)
  return found
}

async function toBuffer(url) {
  const r = await axios.get(url, { responseType: 'arraybuffer', timeout: 120000, maxContentLength: 200 * 1024 * 1024, headers: { 'User-Agent': 'Mozilla/5.0' } })
  const ct = String(r.headers?.['content-type'] || '').toLowerCase()
  if (ct.includes('json') || ct.includes('html')) throw new Error('Not a media file (' + ct + ')')
  return Buffer.from(r.data)
}

// kind: video | audio | image | document
async function sendOne(sock, from, msg, kind, url, caption = '') {
  const q = { quoted: msg }
  const build = (src) => {
    if (kind === 'video') return { video: src, caption, mimetype: 'video/mp4' }
    if (kind === 'audio') return { audio: src, mimetype: 'audio/mpeg', ptt: false }
    if (kind === 'image') return { image: src, caption }
    return { document: src, mimetype: 'application/octet-stream', fileName: 'file', caption }
  }
  try {
    return await sock.sendMessage(from, build({ url }), q)
  } catch (e) {
    const buf = await toBuffer(url) // some CDNs need us to fetch it first
    return sock.sendMessage(from, build(buf), q)
  }
}

// send best thing found. returns true if something was sent
async function sendFound(sock, from, msg, found) {
  const tries = []
  if (found.video[0]) tries.push(['video', found.video[0]])
  if (found.audio[0]) tries.push(['audio', found.audio[0]])
  if (!tries.length && found.image.length) {
    for (const u of found.image.slice(0, 10)) {
      try { await sendOne(sock, from, msg, 'image', u) } catch {}
    }
    return true
  }
  if (found.other[0]) tries.push([found.prefer === 'audio' ? 'audio' : 'video', found.other[0]])
  for (const [kind, url] of tries) {
    try { await sendOne(sock, from, msg, kind, url); return true } catch (e) { console.warn('[media] send failed:', e.message) }
  }
  return false
}

module.exports = { findMedia, sendFound, sendOne }
