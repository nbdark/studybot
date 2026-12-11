const { normalizeMessageContent } = require('@whiskeysockets/baileys')
const { extractViewOnce, sendViewOnce } = require('../lib/util')

function normalizeJid(input, current) {
  const v = String(input || '').trim().toLowerCase()
  if (!v) return null
  if (v === 'here') return current
  if (v.includes('@')) return /^[\w.-]+@(s\.whatsapp\.net|g\.us|lid)$/.test(v) ? v : null
  const d = v.replace(/\D/g, '')
  return d.length >= 7 ? `${d}@s.whatsapp.net` : null
}

module.exports = [
  {
    name: 'vv',
    command: ['vv', 'rvo'],
    owner: true,
    desc: 'Re-send a view-once as normal media',
    async run({ sock, msg, from, text, reply, react }) {
      const content = normalizeMessageContent(msg.message)
      const q = content?.extendedTextMessage?.contextInfo?.quotedMessage
      if (!q) return reply('Reply to a view-once message with *.vv*')

      const vo = extractViewOnce(q) || extractViewOnce(normalizeMessageContent(q))
      if (!vo) return reply('That is not a view-once message.')

      const target = text.trim() ? normalizeJid(text, from) : from
      if (!target) return reply('Invalid chat. Use a number or a full JID.')

      react('⏳')
      try {
        await sendViewOnce(sock, target, vo)
        react('✅')
      } catch (e) {
        react('❌')
        const m = String(e.message || e)
        if (/empty media key|media key/i.test(m)) {
          reply('This view-once never reached the bot with its media (empty media key).\nView-once media is only delivered to Android-registered devices. Start the bot with WA_BROWSER=android and pair this number again (it may not work on every account). Only view-once messages received while the bot is online work.')
        } else reply('Could not fetch the media (it may have expired).\n' + m)
      }
    }
  },
  {
    name: 'autovv',
    command: ['autovv'],
    owner: true,
    desc: 'Auto-forward every incoming view-once to a chat',
    async run({ from, text, reply, prefix, sess, saveSess }) {
      const cfg = sess
      const arg = text.trim()
      if (!arg || arg.toLowerCase() === 'status') {
        return reply(
          `*Auto view once*\nStatus: ${cfg.autovv ? 'ON ✅ → ' + cfg.autovv : 'OFF ❌'}\n\n` +
          `${prefix}autovv here\n${prefix}autovv <number/jid>\n${prefix}autovv off`
        )
      }
      if (arg.toLowerCase() === 'off') {
        cfg.autovv = null
        saveSess()
        return reply('Auto view once deactivated ❌')
      }
      const target = normalizeJid(arg, from)
      if (!target) return reply('Invalid chat! Use *here*, a number, or a JID.')
      cfg.autovv = target
      saveSess()
      return reply(`Auto view once activated ✅\nSaving to: ${target}`)
    }
  }
]
