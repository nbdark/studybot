const { weeklyReport } = require('../util');
module.exports = {
  name: 'stats', category: 'study', alias: ['growth'], desc: 'Weekly growth report',
  run: async c => c.reply(weeklyReport(c.user))
};