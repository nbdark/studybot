const { daysLeft } = require('../util');
module.exports = {
  name: 'exam', category: 'study', desc: 'Exam date set (.exam 2026-12-01 A/L)',
  run: async c => {
    if (c.args[0] === 'off') { c.user.exam = null; c.save(); return c.reply('🗑 Exam countdown ain kala'); }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.args[0] || '')) {
      if (c.user.exam) return c.reply(`📚 ${c.user.exam.name}: *${daysLeft(c.user.exam.date)}* days left\n(Date: ${c.user.exam.date})`);
      return c.reply('Use: .exam 2026-12-01 A/L Exam\nAin karanna: .exam off');
    }
    c.user.exam = { date: c.args[0], name: c.args.slice(1).join(' ') || 'Exam' };
    c.save();
    await c.reply(`✅ ${c.user.exam.name} – *${daysLeft(c.user.exam.date)}* days left\nDaily uda 6:00 (SL time) ta remind karanawa.`);
  }
};