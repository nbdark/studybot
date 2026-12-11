/*
 * All-in-one downloader: TikTok, Instagram, YouTube, Facebook, Pinterest, Spotify
 * API: download.nezumi.eu.cc (Melvin) - lib/aio.js
 */
const { aio, detectPlatform } = require('../lib/aio')
const { findMedia, sendFound } = require('../lib/media')

module.exports = {
  name: 'dl',
  command: ['dl', 'aio', 'download', 'tiktok', 'tt', 'instagram', 'ig', 'facebook', 'fb', 'pinterest', 'pin'],
  category: 'download',
  desc: 'Download from TikTok / Instagram / YouTube / Facebook / Pinterest / Spotify links',
  async run({ sock, msg, from, text, prefix, command, reply, react }) {
    // allow replying to a message that contains the link
    let url = text.trim().split(/\s+/)[0]
    if (!url) {
      const q = Object.values(msg.message || {}).map((v) => v?.contextInfo?.quotedMessage).find(Boolean)
      const qt = q?.conversation || q?.extendedTextMessage?.text || ''
      url = (qt.match(/https?:\/\/\S+/) || [''])[0]
    }
    if (!url) return reply(`Send a link:\n${prefix}${command} <TikTok / Instagram / YouTube / Facebook / Pinterest / Spotify link>`)
    if (!detectPlatform(url)) return reply('Unsupported link. Supported: TikTok, Instagram, YouTube, Facebook, Pinterest, Spotify.')

    react('⏳')
    const r = await aio(url)
    if (!r.status) {
      react('❌')
      return reply('Download failed: ' + (r.error || (typeof r.result === 'string' ? r.result : r.result?.message || r.result?.error) || `HTTP ${r.http_status}`))
    }
    const found = findMedia(r.result, r.platform === 'spotify' ? 'audio' : 'video')
    if (await sendFound(sock, from, msg, found)) return react('✅')

    react('⚠️')
    console.warn('[dl] no media found in response:', JSON.stringify(r.result).slice(0, 500))
    return reply('Could not find a downloadable file in the response.')
  }
}
