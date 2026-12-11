module.exports = {
  name: 'setting', category: 'settings', alias: ['settings'], desc: 'Settings (.setting online on/off)',
  run: async c => {
    const [k, v] = c.args;
    if (k === 'online' && ['on', 'off'].includes(v)) {
      c.user.settings.online = v === 'on';
      c.save();
      if (v === 'off') c.sock.sendPresenceUpdate('unavailable').catch(() => {});
      return c.reply(`✅ Always online: *${v.toUpperCase()}*`);
    }
    await c.reply(`⚙️ *Settings*\n\n🟢 Always online: *${c.user.settings.online ? 'ON' : 'OFF'}*\n\n.setting online on\n.setting online off`);
  }
};