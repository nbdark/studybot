// YouTube downloader via savenow / oceansaver style API.
//   SAVENOW_API  (default https://p.savenow.to)   SAVENOW_KEY
const axios = require('axios')
const BASE = (process.env.SAVENOW_API || 'https://p.savenow.to').replace(/\/$/, '')
const KEY = process.env.SAVENOW_KEY || 'dfcb6d76f2f6a9894gjkege8a4ab232222'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const http = (path, params) => axios.get(BASE + path, { params, timeout: 30000, headers: { 'User-Agent': 'Mozilla/5.0' } }).then((r) => r.data)

// format: 'mp3' | '144'..'1080' | '4k' ...
async function getDownload(url, format = '360') {
  const start = await http('/ajax/download.php', { format, url, api: KEY, copyright: 0 })
  if (!start?.success || !start.id) throw new Error(start?.message || start?.error || 'Could not start download')
  for (let i = 0; i < 60; i++) { // ~2 min
    await sleep(2000)
    const p = await http('/ajax/progress.php', { id: start.id })
    if (p?.download_url) return { result: { url: p.download_url, title: start.title || 'YouTube', thumbnail: start.info?.image || '' } }
    if (p?.success === false && /fail|error/i.test(String(p.text || ''))) throw new Error('Download failed on server')
  }
  throw new Error('Timed out waiting for the file')
}

module.exports = { getDownload }
