const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, 'data');
fs.mkdirSync(dir, { recursive: true });
const f = n => path.join(dir, n + '.json');

function load(n, d) { try { return JSON.parse(fs.readFileSync(f(n), 'utf8')); } catch { return d; } }
function save(n, v) { fs.writeFileSync(f(n), JSON.stringify(v, null, 2)); }

module.exports = {
  load, save,
  user: num => load('u_' + num, null) || { settings: { online: false }, exam: null, study: [] },
  saveUser: (num, u) => save('u_' + num, u),
  removeUser: num => fs.rmSync(f('u_' + num), { force: true })
};