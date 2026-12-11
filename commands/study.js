const { totals } = require('../util');
module.exports = {
  name: 'study', category: 'study', desc: 'Study hours add (.study 2 / .study 1.5 / .study undo)',
  run: async c => {
    if (c.args[0] === 'undo') {
      const e = c.user.study.pop(); c.save();
      return c.reply(e ? `↩️ ${e.h}h ain kala` : 'Ain karanna deyak nෑ');
    }
    const h = parseFloat(c.args[0]);
    if (!h || h <= 0 || h > 24) {
      const t = totals(c.user);
      return c.reply(`⏱ Ada: ${t.today.toFixed(1)}h\n📆 Me sathiye: ${t.cur.toFixed(1)}h\n⭐ Stars: ${Math.floor(t.total)}\n\nAdd karanna: .study 2`);
    }
    const before = Math.floor(totals(c.user).total);
    c.user.study.push({ ts: Date.now(), h });
    c.save();
    const t = totals(c.user);
    const got = Math.floor(t.total) - before;
    await c.reply(`✅ ${h}h add una!\n⏱ Ada: ${t.today.toFixed(1)}h\n⭐ ${got > 0 ? `+${got} star(s) 🎉` : 'Star ekak labenna thawa podi welawak oni'}\n🏆 Total stars: ${Math.floor(t.total)}`);
  }
};