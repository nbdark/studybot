const { daysLeft, totals } = require('../util');

module.exports = {
  name: 'studymenu', alias: ['smenu', 'studyhelp'], category: 'settings', desc: 'Study tools menu',
  async run(c) {
    const p = c.prefix;
    const tools = c.cmds().filter(x => x.category === 'study');
    const t = totals(c.user);
    let s = '╭─「 📚 *STUDY MENU* 」\n│\n';
    if (c.user.exam) {
      const d = daysLeft(c.user.exam.date);
      if (d >= 0) s += `│ 🎯 ${c.user.exam.name}: *${d}* days left\n`;
    }
    s += `│ ⏱ Today: ${t.today.toFixed(1)}h  •  ⭐ Stars: ${Math.floor(t.total)}\n│\n`;
    for (const x of tools) s += `│ ${p}${x.name} — ${x.desc}\n`;
    s += `│\n│ ⏰ Daily 6:00 AM exam countdown\n│ 📈 Sunday 8:00 PM weekly growth report\n│\n│ ↩️ Back: ${p}menu\n╰──────────────`;
    await c.reply(s);
  }
};
