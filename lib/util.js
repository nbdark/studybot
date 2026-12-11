// View-once helpers used by .vv / .autovv
const { normalizeMessageContent, downloadContentFromMessage } = require('@whiskeysockets/baileys')

const KINDS = { imageMessage: 'image', videoMessage: 'video', audioMessage: 'audio' }

// message (wrapped or not) -> { kind, media } | null
function extractViewOnce(message) {
  if (!message) return null
  const wrapped = !!(message.viewOnceMessage || message.viewOnceMessageV2 || message.viewOnceMessageV2Extension)
  const c = normalizeMessageContent(message)
  if (!c) return null
  for (const [key, kind] of Object.entries(KINDS)) {
    const media = c[key]
    if (media && (wrapped || media.viewOnce)) return { kind, media }
  }
  return null
}

async function download(vo) {
  const chunks = []
  for await (const c of await downloadContentFromMessage(vo.media, vo.kind)) chunks.push(c)
  const buf = Buffer.concat(chunks)
  if (!buf.length) throw new Error('empty media')
  return buf
}

// re-send a view-once as normal media
async function sendViewOnce(sock, to, vo, note = '') {
  const buf = await download(vo)
  const caption = [vo.media.caption, note].filter(Boolean).join('\n') || undefined
  if (vo.kind === 'image') return sock.sendMessage(to, { image: buf, caption })
  if (vo.kind === 'video') return sock.sendMessage(to, { video: buf, caption, mimetype: vo.media.mimetype || 'video/mp4' })
  return sock.sendMessage(to, { audio: buf, mimetype: vo.media.mimetype || 'audio/ogg; codecs=opus', ptt: !!vo.media.ptt })
}

module.exports = { extractViewOnce, sendViewOnce }
