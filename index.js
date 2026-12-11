const express = require('express'), cron = require('node-cron'), path = require('path');
const store = require('./store'), bot = require('./bot');
const { daysLeft, weeklyReport } = require('./util');

const PASS = process.env.ADMIN_PASS || 'admin123';
const PORT = process.env.PORT || 3000;
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// "🔥 ❤️👍" -> ['🔥','❤️','👍']  (spaces optional)
function parseEmojis(v) {
  const s = Array.isArray(v) ? v.join(' ') : String(v || '');
  const seg = typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment)
    : [...s];
  return seg.filter(g => /\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\u{1F1E6}-\u{1F1FF}]/u.test(g)).slice(0, 30);
}
const getCfg = () => ({ react: true, emojis: [], mode: 'random', delayMin: 1, delayMax: 5, ...store.load('config', {}) });
const setCfg = patch => store.save('config', { ...getCfg(), ...patch });

/* ---------- public ---------- */
app.get('/api/stats', (req, res) => res.json({
  total: bot.list().length, online: bot.onlineBots().length,
  channels: store.load('channels', []).length
}));

const lastTry = new Map();
const limited = (req, ms = 8000) => {
  const k = req.ip + req.path;
  if (Date.now() - (lastTry.get(k) || 0) < ms) return true;
  lastTry.set(k, Date.now());
  return false;
};

app.post('/api/pair', async (req, res) => {
  if (limited(req)) return res.status(429).json({ error: 'Poddak inna, aye try karanna' });
  const num = String(req.body.number || '').replace(/\D/g, '');
  if (num.length < 9 || num.length > 15) return res.status(400).json({ error: 'Number eka waradi (94771234567 wage)' });
  try { res.json({ code: await bot.pair(num) }); }
  catch (e) { res.status(400).json({ error: e.message || 'Error' }); }
});

// is this number connected yet? (page polls this after showing the code)
app.get('/api/status/:num', (req, res) => res.json({ status: bot.status(String(req.params.num).replace(/\D/g, '')) }));

app.post('/api/qr', async (req, res) => {
  if (limited(req, 5000)) return res.status(429).json({ error: 'Poddak inna, aye try karanna' });
  try { res.json({ id: await bot.pairQR() }); }
  catch (e) { res.status(400).json({ error: e.message || 'Error' }); }
});
app.get('/api/qr/:id', (req, res) => res.json(bot.qrStatus(req.params.id)));

/* ---------- admin ---------- */
const auth = (req, res, next) => req.headers['x-admin'] === PASS ? next() : res.status(401).json({ error: 'Wrong password' });

app.get('/api/admin/overview', auth, (req, res) => {
  const cfg = getCfg();
  res.json({
    users: bot.list(),
    online: bot.onlineBots().length,
    channels: store.load('channels', []),
    react: cfg.react !== false,
    mode: cfg.mode, delayMin: cfg.delayMin, delayMax: cfg.delayMax,
    defaultEmojis: cfg.emojis.length ? cfg.emojis : bot.DEFAULT_EMOJIS,
    customDefault: cfg.emojis.length > 0,
    stats: store.load('stats', { reacts: 0, ch: {} })
  });
});

app.post('/api/admin/channel', auth, async (req, res) => {
  const m = String(req.body.link || '').match(/channel\/([\w-]+)/);
  if (!m) return res.status(400).json({ error: 'Link eka waradi' });
  try {
    const info = await bot.channelInfo(m[1]);
    const list = store.load('channels', []);
    if (list.some(c => c.jid === info.jid)) return res.status(400).json({ error: 'Already add karala' });
    const emojis = parseEmojis(req.body.emojis);
    list.push({ ...info, code: m[1], emojis });
    store.save('channels', list);
    bot.onlineBots().forEach(x => bot.subscribeAll(x));
    res.json({ ok: true, name: info.name });
  } catch (e) { res.status(400).json({ error: e.message.startsWith('Online') ? e.message : 'Channel eka hoyaganna beri una: ' + e.message }); }
});

// re-read names / subscriber counts from WhatsApp
app.post('/api/admin/channels/refresh', auth, async (req, res) => {
  try { res.json({ channels: await bot.refreshChannels() }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

app.put('/api/admin/channel/:jid/emojis', auth, (req, res) => {
  const list = store.load('channels', []);
  const c = list.find(x => x.jid === req.params.jid);
  if (!c) return res.status(404).json({ error: 'Channel nෑ' });
  c.emojis = parseEmojis(req.body.emojis);
  store.save('channels', list);
  res.json({ ok: true, emojis: c.emojis });
});

app.delete('/api/admin/channel/:jid', auth, (req, res) => {
  store.save('channels', store.load('channels', []).filter(c => c.jid !== req.params.jid));
  res.json({ ok: true });
});

app.post('/api/admin/default-emojis', auth, (req, res) => {
  setCfg({ emojis: parseEmojis(req.body.emojis) }); // empty -> built-in list
  res.json({ ok: true });
});

app.post('/api/admin/react', auth, (req, res) => { setCfg({ react: !!req.body.enabled }); res.json({ ok: true }); });

// reaction style: random | cycle | first  + delay range (seconds)
app.post('/api/admin/react-settings', auth, (req, res) => {
  const mode = ['random', 'cycle', 'first'].includes(req.body.mode) ? req.body.mode : 'random';
  const num = (v, d) => Math.min(120, Math.max(0, Number.isFinite(Number(v)) ? Number(v) : d));
  const delayMin = num(req.body.delayMin, 1), delayMax = Math.max(delayMin, num(req.body.delayMax, 5));
  setCfg({ mode, delayMin, delayMax });
  res.json({ ok: true });
});

app.delete('/api/admin/user/:num', auth, async (req, res) => {
  await bot.remove(String(req.params.num).replace(/\D/g, ''), true); res.json({ ok: true });
});

/* ---------- schedulers (Sri Lanka time) ---------- */
const TZ = { timezone: 'Asia/Colombo' };

cron.schedule('0 6 * * *', () => {
  for (const b of bot.onlineBots()) {
    const u = store.user(b.num);
    if (!u.exam) continue;
    const d = daysLeft(u.exam.date);
    if (d < 0) continue;
    const t = d === 0 ? `🔥 Ada *${u.exam.name}* dawasai! All the best!`
      : `📚 *${u.exam.name}* ta thawa *${d}* dawasai!\nUda 6:00 – Study time start karanna 💪`;
    b.sock.sendMessage(b.jid, { text: t }).catch(() => {});
  }
}, TZ);

cron.schedule('0 20 * * 0', () => {
  for (const b of bot.onlineBots()) {
    const u = store.user(b.num);
    if (!u.study.length) continue;
    b.sock.sendMessage(b.jid, { text: weeklyReport(u) }).catch(() => {});
  }
}, TZ);

// channel names / subscriber counts stay fresh (every 6 h)
cron.schedule('0 */6 * * *', () => bot.refreshChannels().catch(() => {}));

app.listen(PORT, () => console.log('Server running on port ' + PORT));
bot.boot();
