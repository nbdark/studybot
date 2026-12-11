/*
 * YouTube MP3  (.ytmp3 / .song / .yta / .mp3)
 * Main API : supunofc.site (Mr.Supun Fernando) - code adapted from the original plugin
 * Fallback : savenow (Melvin) when the main API fails
 */
const https = require('https')
const axios = require('axios')
const savenow = require('../lib/savenow')
const { sendOne } = require('../lib/media')

const API_URL = 'https://supunofc.site/api/download/ytmp3/dl'
const API_KEY = process.env.YTMP3_API_KEY || 'supun_af057c1703e2bf77380d2ead430094fa'
const DEFAULT_QUALITY = '128'
const VALID = new Set(['128', '256', '320', 'm4a'])
const RETRYABLE = new Set([502, 503, 504, 520, 521, 522, 523, 524])
const agent = new https.Agent({ family: 4, keepAlive: false })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function get(url, options = {}, tries = 3) {
  let last
  for (let i = 1; i <= tries; i++) {
    try {
      return await axios.get(url, { httpsAgent: agent, headers: { 'User-Agent': 'Mozilla/5.0' }, ...options })
    } catch (err) {
      last = err
      const st = err?.response?.status
      if ((st && !RETRYABLE.has(st)) || i === tries) throw err
      await sleep(1500 * i)
    }
  }
  throw last
}

const isYT = (t = '') => /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\/.+/i.test(t.trim())
const normUrl = (u = '') => (/^https?:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`)
const normQ = (t = '') => { const c = t.trim().toLowerCase().replace(/^mp3_/, '').replace(/kbps$/, ''); return VALID.has(c) ? c : null }
const safe = (n = 'youtube_audio') => n.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 80) || 'youtube_audio'

function parse(input = '') {
  const t = input.trim(), p = t.split(/\s+/)
  if (p.length === 1 && normQ(p[0])) return { quality: normQ(p[0]), query: '' }
  if (p.length >= 2) {
    if (normQ(p[0])) return { quality: normQ(p[0]), query: t.slice(p[0].length).trim() }
    const tq = normQ(p[p.length - 1]), pre = p.slice(0, -1).join(' ')
    if (tq && isYT(pre)) return { quality: tq, query: pre }
  }
  return { quality: DEFAULT_QUALITY, query: t }
}

async function search(query) {
  const yts = require('yt-search')
  return (await yts(query))?.videos?.[0]
}

module.exports = {
  name: 'ytmp3',
  command: ['ytmp3', 'song', 'yta', 'mp3'],
  category: 'download',
  desc: 'Download YouTube audio',
  async run({ sock, msg, from, text, prefix, reply, react }) {
    if (!text.trim()) {
      return reply(`Send a YouTube link or song name.\n${prefix}ytmp3 https://youtu.be/xxxx\n${prefix}ytmp3 320 <link or name>  (128 | 256 | 320 | m4a)`)
    }
    const { quality, query } = parse(text)
    if (!query) return reply('Send a YouTube link or song name after the quality.')

    let url = query, title = 'YouTube Audio', channel = '', duration = '', thumb = ''
    if (isYT(query)) url = normUrl(query)
    else {
      react('🔎')
      const v = await search(query)
      if (!v?.url) return reply('No YouTube results found.')
      url = v.url; title = v.title || title; channel = v.author?.name || ''; duration = v.timestamp || ''; thumb = v.thumbnail || ''
    }
    react('⏳')

    let dlUrl = null, ext = quality === 'm4a' ? 'm4a' : 'mp3', info = []
    try {
      const { data } = await get(API_URL, { params: { url, quality, apikey: API_KEY }, timeout: 35000 })
      const r = data?.result
      if (data?.success && r?.downloadUrl) {
        dlUrl = r.downloadUrl
        title = r.title || title; channel = r.channel || channel; duration = r.duration || duration; thumb = r.thumbnail || thumb
        ext = String(r.ext || ext).toLowerCase()
        info = [r.label || r.quality || quality.toUpperCase(), r.sizeFormatted]
      }
    } catch (e) {
      console.warn('[ytmp3] main api failed:', e?.response?.status || e.message)
    }

    if (!dlUrl) { // fallback
      try {
        const r = (await savenow.getDownload(url, 'mp3')).result
        dlUrl = r.url; ext = 'mp3'; title = r.title || title; thumb = r.thumbnail || thumb
      } catch (e) {
        react('❌')
        return reply('Download failed: ' + (e.message || e))
      }
    }

    const caption = [`🎵 *${title}*`, channel && `👤 ${channel}`, info.filter(Boolean).length && `🎧 ${info.filter(Boolean).join(' · ')}`, duration && `⏱️ ${duration}`, `🔗 ${url}`].filter(Boolean).join('\n')
    if (thumb) { try { await sock.sendMessage(from, { image: { url: thumb }, caption }, { quoted: msg }) } catch { await reply(caption) } } else await reply(caption)

    try {
      const res = await get(dlUrl, { responseType: 'arraybuffer', timeout: 90000 })
      const ct = String(res.headers?.['content-type'] || '').toLowerCase()
      if (ct.includes('json') || ct.includes('html')) throw new Error('Unexpected response: ' + ct)
      const buf = Buffer.from(res.data)
      if (!buf.length) throw new Error('Empty audio')
      await sock.sendMessage(from, { audio: buf, mimetype: ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg', ptt: false, fileName: `${safe(title)}.${ext}` }, { quoted: msg })
      react('✅')
    } catch (e) {
      react('❌')
      reply('Could not send the audio: ' + (e.message || e))
    }
  }
}
