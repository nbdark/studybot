/*
 * YouTube video / any format  (.ytmp4 / .ytv / .video)
 * API: savenow (Melvin) - lib/savenow.js
 */
const savenow = require('../lib/savenow')
const { sendOne } = require('../lib/media')

const RES = ['144', '240', '360', '480', '720', '1080', '1440', '4k']
const isYT = (t = '') => /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\/.+/i.test(t.trim())

module.exports = [
  {
    name: 'ytmp4',
    command: ['ytmp4', 'ytv', 'video'],
    category: 'download',
    desc: 'Download YouTube video',
    async run({ sock, msg, from, text, prefix, reply, react }) {
      const parts = text.trim().split(/\s+/).filter(Boolean)
      if (!parts.length) return reply(`Send a YouTube link or name.\n${prefix}ytmp4 <link or name>\n${prefix}ytmp4 720 <link or name>\nQualities: ${RES.join(', ')} (default 360)`)

      let res = '360'
      if (RES.includes(parts[0].toLowerCase())) res = parts.shift().toLowerCase()
      else if (parts.length > 1 && RES.includes(parts[parts.length - 1].toLowerCase())) res = parts.pop().toLowerCase()
      const query = parts.join(' ')
      if (!query) return reply('Send a YouTube link or name.')

      let url = query
      if (!isYT(query)) {
        react('🔎')
        const v = (await require('yt-search')(query))?.videos?.[0]
        if (!v?.url) return reply('No YouTube results found.')
        url = v.url
      } else if (!/^https?:\/\//i.test(url)) url = 'https://' + url

      react('⏳')
      try {
        const r = (await savenow.getDownload(url, res)).result
        await sendOne(sock, from, msg, 'video', r.url, `🎬 *${r.title}*\n📀 ${res}${/^\d+$/.test(res) ? 'p' : ''}`)
        react('✅')
      } catch (e) {
        react('❌')
        reply('Download failed: ' + (e.message || e))
      }
    }
  }
]
