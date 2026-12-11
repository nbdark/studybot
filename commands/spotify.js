/*
 * Spotify downloader (.spotify / .sp)
 * Main API: musicfab.io (Melvin) - lib/musicfab.js ; fallback: aio (nezumi)
 */
const { musicFab } = require('../lib/musicfab')
const { aio } = require('../lib/aio')
const { findMedia, sendFound } = require('../lib/media')

module.exports = {
  name: 'spotify',
  command: ['spotify', 'sp', 'spdl'],
  category: 'download',
  desc: 'Download Spotify track from link',
  async run({ sock, msg, from, text, prefix, command, reply, react }) {
    const url = (text.match(/https?:\/\/open\.spotify\.com\/\S+/) || [''])[0]
    if (!url) return reply(`Send a Spotify track link:\n${prefix}${command} https://open.spotify.com/track/xxxx`)
    react('⏳')

    let found = null
    const main = await musicFab(url)
    if (main && main.status !== false) {
      const f = findMedia(main, 'audio')
      if (f.audio.length || f.video.length) found = f
    }
    if (!found) { // fallback
      const r = await aio(url)
      if (r.status) {
        const f = findMedia(r.result, 'audio')
        if (f.audio.length || f.video.length || f.other.length) found = f
      } else {
        console.warn('[spotify] fallback failed:', r.error || r.http_status)
      }
    }
    if (!found) {
      react('❌')
      return reply('Could not download this track. Try another link.')
    }
    if (await sendFound(sock, from, msg, found)) return react('✅')
    react('⚠️')
    console.warn('[spotify] unknown response shape')
    return reply('Could not find a downloadable file in the response.')
  }
}
