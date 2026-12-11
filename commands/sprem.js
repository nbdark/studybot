/*
 * .sprem - re-send a (webp) sticker with extra sticker flags
 * (avatar / AI sticker / premium style metadata in EXIF + stickerMessage flags).
 * Adapted from the "sprem" plugin. Reply to a normal sticker.
 */
const { generateWAMessageFromContent, prepareWAMessageMedia, downloadContentFromMessage, normalizeMessageContent } = require('@whiskeysockets/baileys')

function buildStickerExif(metadata) {
  const json = Buffer.from(JSON.stringify(metadata), 'utf-8')
  const exif = Buffer.concat([
    Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00]),
    Buffer.alloc(4),
    Buffer.from([0x16, 0x00, 0x00, 0x00]),
    json
  ])
  exif.writeUInt32LE(json.length, 14)
  return exif
}

function makeChunk(type, data) {
  const size = Buffer.alloc(4)
  size.writeUInt32LE(data.length, 0)
  const pad = data.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0)
  return Buffer.concat([Buffer.from(type), size, data, pad])
}

function setWebpExif(webp, metadata) {
  if (webp.slice(0, 4).toString() !== 'RIFF' || webp.slice(8, 12).toString() !== 'WEBP') throw new Error('Not a valid WEBP file.')
  const chunks = []
  let off = 12
  while (off + 8 <= webp.length) {
    const type = webp.slice(off, off + 4).toString()
    const size = webp.readUInt32LE(off + 4)
    const end = off + 8 + size + (size % 2)
    if (end > webp.length) break
    if (type !== 'EXIF') chunks.push(webp.slice(off, end))
    off = end
  }
  const body = Buffer.concat([...chunks, makeChunk('EXIF', buildStickerExif(metadata))])
  const header = Buffer.alloc(12)
  header.write('RIFF', 0)
  header.writeUInt32LE(body.length + 4, 4)
  header.write('WEBP', 8)
  return Buffer.concat([header, body])
}

async function downloadSticker(st) {
  const chunks = []
  for await (const c of await downloadContentFromMessage(st, 'sticker')) chunks.push(c)
  return Buffer.concat(chunks)
}

module.exports = {
  name: 'sprem',
  command: ['sprem', 'stickerprem', 'spremium'],
  category: 'fun',
  desc: 'Re-send a sticker with avatar / AI / premium flags',
  async run({ sock, msg, from, reply, react }) {
    const content = normalizeMessageContent(msg.message) || {}
    const info = Object.values(content).map((v) => v?.contextInfo).find((c) => c?.quotedMessage)
    const quoted = info && normalizeMessageContent(info.quotedMessage)
    const st = quoted?.stickerMessage
    if (!st) return reply('Reply to a normal (webp) sticker first.')
    if (st.mimetype !== 'image/webp') return reply('That is not a normal webp sticker.')

    react('⏳')
    const buf = await downloadSticker(st)
    const metadata = {
      'sticker-pack-id': '2be7e369-b5ce-4706-a3d4-f78805a20328',
      'sticker-pack-name': global.stickpack || 'WA Bot',
      'sticker-pack-publisher': global.stickauth || 'Sticker',
      'accessibility-text': 'sticker',
      'android-app-store-link': 'https://whatsapp.com',
      'ios-app-store-link': 'https://whatsapp.com/ios',
      emojis: ['🦸', '😴', '😌'],
      'is-from-sticker-maker': 0,
      'is-avatar-sticker': 1,
      'avatar-sticker-template-id': 'whatsapp',
      'is-ai-sticker': 1,
      'is-avatar-country-sticker': 1,
      'is-avatar-instant-sticker': 1,
      'sticker-maker-source-type': 4,
      'is-avatar-social-sticker': 1,
      'avatar-sticker-style': 'whatsapp',
      'avatar-sticker-revision-id': '2026',
      'is-from-user-created-pack': 1,
      'origin-pack-id': 'whatsapp',
      'is-text-sticker': 1,
      premium: 1
    }
    const media = await prepareWAMessageMedia({ sticker: setWebpExif(buf, metadata) }, { upload: sock.waUploadToServer })
    const content2 = {
      messageContextInfo: {
        limitSharingV2: { sharingLimited: true, trigger: 'CHAT_SETTING', limitSharingSettingTimestamp: Date.now().toString(), initiatedByMe: true }
      },
      stickerMessage: { ...media.stickerMessage, isAnimated: !!st.isAnimated, isAvatar: true, isAiSticker: true, isLottie: false }
    }
    const out = await generateWAMessageFromContent(from, content2, { quoted: msg, userJid: sock.user.id })
    await sock.relayMessage(from, out.message, { messageId: out.key.id })
    react('✅')
  }
}
