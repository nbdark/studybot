// All-in-one downloader client. Endpoint is configurable:
//   AIO_API=https://download.nezumi.eu.cc/api/aio   (GET ?url=...)
const axios = require('axios')
const API = process.env.AIO_API || 'https://download.nezumi.eu.cc/api/aio'

const PLATFORMS = {
  tiktok: /(tiktok\.com|vt\.tiktok|vm\.tiktok)/i,
  instagram: /(instagram\.com|instagr\.am)/i,
  youtube: /(youtube\.com|youtu\.be)/i,
  facebook: /(facebook\.com|fb\.watch|fb\.com)/i,
  pinterest: /(pinterest\.|pin\.it)/i,
  spotify: /(open\.spotify\.com|spotify\.link)/i
}
const detectPlatform = (url = '') => Object.keys(PLATFORMS).find((k) => PLATFORMS[k].test(url)) || null

async function aio(url) {
  const platform = detectPlatform(url)
  try {
    const r = await axios.get(API, { params: { url }, timeout: 60000, validateStatus: () => true, headers: { 'User-Agent': 'Mozilla/5.0' } })
    const d = r.data
    const ok = r.status < 400 && d && d.status !== false && d.success !== false
    return { status: !!ok, platform, result: d?.result ?? d, http_status: r.status, error: ok ? null : (d?.error || d?.message || null) }
  } catch (e) {
    return { status: false, platform, result: null, error: e.message }
  }
}

module.exports = { aio, detectPlatform }
