const { daysLeft } = require('../util');

// commands that are written out by hand below; anything else is listed automatically under "Other"
const KNOWN = new Set(['movie', 'mdl', 'saudio', 'ytmp3', 'ytmp4', 'spotify', 'dl', 'sprem', 'rstc', 'vv', 'autovv', 'menu', 'studymenu']);

module.exports = {
  name: 'menu', alias: ['help'], category: 'settings', desc: 'Main menu',
  async run(c) {
    const p = c.prefix;
    if ((c.args[0] || '').toLowerCase() === 'study') return require('./studymenu').run(c);

    let t = '╭─「 🤖 *BOT MENU* 」\n│\n';
    if (c.user.exam) {
      const d = daysLeft(c.user.exam.date);
      if (d >= 0) t += `│ 📚 ${c.user.exam.name}: *${d}* days left\n│\n`;
    }
    t += `│ 📚 *Study Menu*\n│   ${p}studymenu — study tools (exam, study hours, stats)\n│\n`;
    t += `│ 🎬 *Movie*\n│   ${p}movie <name> — search\n│   ${p}movie <number> — info + qualities\n│   ${p}mdl <number> — download that quality\n│\n`;
    t += `│ ⬇️ *Downloaders*\n│   ${p}ytmp3 <link/name> [128|256|320|m4a]\n│   ${p}ytmp4 [144-4k] <link/name>\n│   ${p}spotify <link>\n│   ${p}dl <link> — TikTok / IG / FB / Pinterest / YT\n│\n`;
    t += `│ 🎨 *Stickers*\n│   ${p}saudio — video → audio sticker\n│   ${p}sprem — reply a sticker (avatar/AI/premium)\n│   ${p}rstc add|set|list|del|reset|auto — sticker reacts\n│   ${p}rstc 5 — reply a message, 5 sticker reacts\n│   ${p}unrstc — remove reacts (reply) / ${p}unrstc all\n│\n`;
    t += `│ 👁️ *View once*\n│   ${p}vv — reply to a view-once (${p}vv <jid> → other chat)\n│   ${p}autovv here | <number/jid> | off\n│\n`;

    const other = c.cmds().filter(x => x.category !== 'study' && !KNOWN.has(x.name));
    if (other.length) {
      t += '│ 📋 *Other*\n';
      for (const x of other) t += `│   ${p}${x.name}${x.desc ? ' — ' + x.desc : ''}\n`;
      t += '│\n';
    }
    t += '╰──────────────';
    await c.reply(t);
  }
};
