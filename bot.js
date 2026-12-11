const {
  default: makeWASocket, useMultiFileAuthState, DisconnectReason,
  fetchLatestBaileysVersion, Browsers, jidNormalizedUser, normalizeMessageContent
} = require('@whiskeysockets/baileys');
const pino = require('pino'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const QRCode = require('qrcode');
const store = require('./store');
const { extractViewOnce, sendViewOnce } = require('./lib/util');

const SESS = path.join(__dirname, 'sessions');
const CMD_DIR = path.join(__dirname, 'commands');
const PREFIX = '.';
const DEFAULT_EMOJIS = ['❤️', '😂', '🔥', '👍', '😍', '🎉', '😮', '🙏', '💯'];
const CMD_MAX_AGE = 30;        // seconds - older commands are ignored
const CHANNEL_MAX_AGE = 600;   // seconds - older channel posts are ignored
const PENDING_TTL = 3 * 60e3;  // unfinished pairing is wiped after 3 min
const RECONNECT_GUARD = 2 * 60e3; // re-pair is refused while a real session is reconnecting
fs.mkdirSync(SESS, { recursive: true });
fs.mkdirSync(CMD_DIR, { recursive: true });

// WA_BROWSER=android -> some accounts only get view-once media on android-type companions
const BROWSER = process.env.WA_BROWSER === 'android'
  ? ['Android', 'android_phone', '14.0.0']
  : Browsers.ubuntu('Chrome');

const bots = new Map();        // folder name -> rec
const qrs = new Map();         // qr session id -> { name, status, qr, number, at }
const commands = new Map();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tsOf = m => Number(m.messageTimestamp?.low ?? m.messageTimestamp ?? 0);
const dirOf = name => path.join(SESS, name);

/* ---------- command loader (hot reload) ---------- */
// supports: { name, alias:[], command:[] } objects, or arrays of them
function loadCmds() {
  commands.clear();
  for (const f of fs.readdirSync(CMD_DIR).filter(f => f.endsWith('.js'))) {
    const p = path.join(CMD_DIR, f);
    try {
      delete require.cache[require.resolve(p)];
      const mod = require(p);
      for (const c of (Array.isArray(mod) ? mod : [mod])) {
        const names = [c.name, ...(c.alias || []), ...(c.command || [])].filter(Boolean).map(s => String(s).toLowerCase());
        if (!c.name && names[0]) c.name = names[0];
        names.forEach(n => commands.set(n, c));
      }
    } catch (e) { console.log('CMD ERROR', f, e.message); }
  }
  console.log('Commands loaded:', uniqueCmds().map(c => c.name).join(', '));
}
const uniqueCmds = () => [...new Set(commands.values())];
loadCmds();
let tm; fs.watch(CMD_DIR, () => { clearTimeout(tm); tm = setTimeout(loadCmds, 500); });

// plugins may export init(sock, number) (e.g. rstc auto-react hook)
function initPlugins(rec) {
  for (const c of uniqueCmds()) {
    if (typeof c.init !== 'function') continue;
    try { c.init(rec.sock, rec.num); } catch (e) { console.log('INIT ERROR', c.name, e.message); }
  }
}

/* ---------- presence (always offline unless user turned ON) ---------- */
function applyPresence(rec) {
  try {
    const on = store.user(rec.num).settings.online;
    rec.sock.sendPresenceUpdate(on ? 'available' : 'unavailable').catch(() => {});
  } catch {}
}

/* ---------- channels (NO FOLLOW) ---------- */
async function subscribeAll(rec) {
  for (const c of store.load('channels', [])) {
    try { await rec.sock.subscribeNewsletterUpdates(c.jid); } catch (e) {}
    await sleep(500);
  }
}

const cycle = {}; // per channel counter for "cycle" mode
function pickEmoji(ch) {
  const cfg = store.load('config', {});
  const list = ch.emojis && ch.emojis.length ? ch.emojis
    : (cfg.emojis && cfg.emojis.length ? cfg.emojis : DEFAULT_EMOJIS);
  if (cfg.mode === 'cycle') { cycle[ch.jid] = ((cycle[ch.jid] ?? -1) + 1) % list.length; return list[cycle[ch.jid]]; }
  if (cfg.mode === 'first') return list[0];
  return list[Math.floor(Math.random() * list.length)];
}

// react once per post per bot
function reactTo(rec, ch, serverId) {
  const cfg = store.load('config', { react: true });
  if (cfg.react === false) return;
  const key = ch.jid + ':' + serverId;
  if (rec.seen.has(key)) return;
  rec.seen.add(key);
  if (rec.seen.size > 5000) rec.seen = new Set([...rec.seen].slice(-2500));

  const min = Math.max(0, Number(cfg.delayMin ?? 1)), max = Math.max(min, Number(cfg.delayMax ?? 5));
  setTimeout(async () => {
    try {
      await rec.sock.newsletterReactMessage(ch.jid, String(serverId), pickEmoji(ch));
      const st = store.load('stats', { reacts: 0, ch: {} });
      st.reacts++; st.ch[ch.jid] = (st.ch[ch.jid] || 0) + 1;
      store.save('stats', st);
      applyPresence(rec);
    } catch (e) {
      console.log('REACT FAIL', rec.num, ch.name, e.message);
    }
  }, (min + Math.random() * (max - min)) * 1000);
}

function handleChannel(rec, m) {
  const jid = m.key.remoteJid;
  const ch = store.load('channels', []).find(c => c.jid === jid);
  if (!ch) return;
  const serverId = m.key.server_id;
  if (!serverId) return;
  const ts = tsOf(m);
  if (ts && Date.now() / 1000 - ts > CHANNEL_MAX_AGE) return;
  rec.primed.add(jid);
  reactTo(rec, ch, serverId);
}

function extractIds(res) {
  const out = [];
  const walk = x => {
    if (!x) return;
    if (Array.isArray(x)) return x.forEach(walk);
    if (typeof x !== 'object') return;
    const id = x.server_id || x.attrs?.server_id || x.key?.server_id;
    if (id) out.push(String(id));
    if (x.messages) walk(x.messages);
    if (x.content) walk(x.content);
  };
  walk(res);
  return out;
}

async function fetchPosts(rec, ch) {
  try {
    const ids = extractIds(await rec.sock.newsletterFetchMessages('jid', ch.jid, 5));
    if (ids.length) return ids;
  } catch (e) {}
  if (ch.code) {
    try { return extractIds(await rec.sock.newsletterFetchMessages('invite', ch.code, 5)); }
    catch (e) { console.log('FETCH FAIL', rec.num, ch.name, e.message); }
  }
  return [];
}

async function pollChannels(rec) {
  if (rec.polling) return;
  rec.polling = true;
  try {
    for (const ch of store.load('channels', [])) {
      const ids = await fetchPosts(rec, ch);
      if (!rec.primed.has(ch.jid)) {
        ids.forEach(id => rec.seen.add(ch.jid + ':' + id)); // old posts: no react
        rec.primed.add(ch.jid);
      } else ids.forEach(id => reactTo(rec, ch, id));
      await sleep(700);
    }
  } finally { rec.polling = false; }
}

/* ---------- channel names ---------- */
// fetch real channel name / subscribers using any online bot
async function channelInfo(code) {
  const b = onlineBots()[0];
  if (!b) throw new Error('Online bot kenek nෑ. Kenek connect karanna');
  const meta = await b.sock.newsletterMetadata('invite', code);
  return {
    jid: meta.id,
    name: meta.name || meta.thread_metadata?.name?.text || code,
    subscribers: Number(meta.subscribers ?? meta.thread_metadata?.subscribers_count ?? 0) || 0,
    verified: /verified/i.test(String(meta.verification || meta.thread_metadata?.verification || ''))
  };
}
async function refreshChannels() {
  const list = store.load('channels', []);
  let changed = false;
  for (const c of list) {
    if (!c.code) continue;
    try {
      const i = await channelInfo(c.code);
      if (i.name !== c.name || i.subscribers !== c.subscribers) { c.name = i.name; c.subscribers = i.subscribers; c.verified = i.verified; changed = true; }
    } catch { break; }
    await sleep(400);
  }
  if (changed) store.save('channels', list);
  return list;
}

/* ---------- view once auto forward ---------- */
async function autoVV(rec, m) {
  const user = store.user(rec.num);
  const target = user.sess?.autovv;
  if (!target || !m.message) return;
  const vo = extractViewOnce(m.message);
  if (!vo) return;
  try {
    const who = (m.key.participant || m.key.remoteJid || '').split('@')[0];
    await sendViewOnce(rec.sock, target, vo, `👁️ from ${who}`);
  } catch (e) { console.log('AUTOVV FAIL', rec.num, e.message); }
}

/* ---------- commands ---------- */
function bodyOf(m) {
  const c = normalizeMessageContent(m.message) || {};
  return c.conversation || c.extendedTextMessage?.text || c.imageMessage?.caption || c.videoMessage?.caption || c.documentMessage?.caption || '';
}

async function handleCmd(rec, m) {
  const id = m.key.id;
  if (rec.done.has(id)) return;
  rec.done.add(id);
  if (rec.done.size > 2000) rec.done = new Set([...rec.done].slice(-1000));

  const ts = tsOf(m);
  if (ts && Date.now() / 1000 - ts > CMD_MAX_AGE) return;

  const body = bodyOf(m);
  if (!body.startsWith(PREFIX)) return;
  const raw = body.slice(PREFIX.length).trim();
  const sp = raw.search(/\s/);
  const name = (sp < 0 ? raw : raw.slice(0, sp)).toLowerCase();
  const text = sp < 0 ? '' : raw.slice(sp).trim();
  const cmd = commands.get(name);
  if (!cmd) return;

  const user = store.user(rec.num);
  user.sess = user.sess || {};
  const jid = m.key.remoteJid;
  const reply = async t => {
    const r = await rec.sock.sendMessage(jid, { text: t }, { quoted: m });
    if (r?.key?.id) rec.done.add(r.key.id);
    setTimeout(() => applyPresence(rec), 1500);
    return r;
  };
  const ctx = {
    // study-bot style
    sock: rec.sock, m, jid, args: text.split(/\s+/).filter(Boolean), text, user, prefix: PREFIX, num: rec.num,
    save: () => store.saveUser(rec.num, user),
    reply, cmds: uniqueCmds,
    // plugin style
    msg: m, from: jid, sender: m.key.participant || rec.jid, command: name,
    react: e => rec.sock.sendMessage(jid, { react: { text: e, key: m.key } }).catch(() => {}),
    bot: { number: rec.num },
    sess: user.sess, saveSess: () => store.saveUser(rec.num, user),
    config: { get: () => { const c = store.load('config', {}); return { ...c, autoReact: c.react !== false, channels: store.load('channels', []) }; } }
  };
  try { await cmd.run(ctx); }
  catch (e) {
    console.log('cmd err', name, e.stack || e.message);
    reply('⚠️ ' + name + ' error: ' + (e.message || e)).catch(() => {});
  }
  setTimeout(() => applyPresence(rec), 1500);
}

/* ---------- session folders ---------- */
function stopRec(rec) {
  rec.stopped = true;
  clearInterval(rec.iv); clearTimeout(rec.expire);
  try { rec.sock.end(); } catch {}
}

// delete one session folder completely (logout / failed pairing). Study data is kept.
function wipe(name, reason) {
  const rec = bots.get(name);
  if (rec) { stopRec(rec); bots.delete(name); }
  fs.rmSync(dirOf(name), { recursive: true, force: true });
  for (const q of qrs.values()) if (q.name === name && q.status !== 'connected') { q.status = 'failed'; q.qr = null; q.error = reason || 'Pairing failed'; }
  if (reason) console.log('SESSION WIPED', name, '-', reason);
}

const isRegistered = name => {
  try { return !!JSON.parse(fs.readFileSync(path.join(dirOf(name), 'creds.json'), 'utf8')).registered; } catch { return false; }
};

// session folder name must equal the real WhatsApp number
async function adopt(rec, real) {
  console.log('SESSION RENAME', rec.name, '->', real);
  const qid = rec.qrId;
  stopRec(rec);
  bots.delete(rec.name);
  const old = bots.get(real);
  if (old) { stopRec(old); bots.delete(real); }
  await sleep(600); // let creds finish writing
  fs.rmSync(dirOf(real), { recursive: true, force: true });
  try { fs.renameSync(dirOf(rec.name), dirOf(real)); }
  catch { fs.cpSync(dirOf(rec.name), dirOf(real), { recursive: true }); fs.rmSync(dirOf(rec.name), { recursive: true, force: true }); }
  if (qid && qrs.has(qid)) Object.assign(qrs.get(qid), { name: real, status: 'connected', number: real, qr: null });
  start(real).catch(e => console.log('start err', real, e.message));
}

/* ---------- bot lifecycle ---------- */
// opts: { pairNum } -> returns pairing code ; { qrId } -> QR mode
async function start(name, opts = {}) {
  const { state, saveCreds } = await useMultiFileAuthState(dirOf(name));
  let version; try { ({ version } = await fetchLatestBaileysVersion()); } catch {}
  const sock = makeWASocket({
    ...(version ? { version } : {}), auth: state, logger: pino({ level: 'silent' }),
    browser: BROWSER, markOnlineOnConnect: false, syncFullHistory: false
  });
  const rec = {
    sock, name, num: /^\d+$/.test(name) ? name : null, qrId: opts.qrId,
    online: false, stopped: false, tick: 0, lastSeen: Date.now(),
    pending: !state.creds.registered,
    seen: new Set(), primed: new Set(), done: new Set(), polling: false
  };
  bots.set(name, rec);
  if (rec.pending) rec.expire = setTimeout(() => { if (!rec.online && bots.get(name) === rec) wipe(name, 'pairing timed out'); }, PENDING_TTL);

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && rec.qrId && qrs.has(rec.qrId)) {
      try { Object.assign(qrs.get(rec.qrId), { status: 'qr', qr: await QRCode.toDataURL(qr, { margin: 1, width: 320 }) }); } catch {}
    }
    if (connection === 'open') {
      const real = jidNormalizedUser(sock.user.id).split('@')[0];
      if (real !== name) return adopt(rec, real);       // folder = real number, always
      clearTimeout(rec.expire);
      rec.online = true; rec.pending = false; rec.num = real; rec.lastSeen = Date.now();
      rec.jid = jidNormalizedUser(sock.user.id);
      if (rec.qrId && qrs.has(rec.qrId)) Object.assign(qrs.get(rec.qrId), { status: 'connected', number: real, qr: null });
      console.log('ONLINE', real);
      initPlugins(rec);
      applyPresence(rec);
      subscribeAll(rec).then(() => pollChannels(rec));
      clearInterval(rec.iv);
      rec.iv = setInterval(() => {
        rec.tick++; rec.lastSeen = Date.now();
        applyPresence(rec);
        if (rec.tick % 24 === 0) subscribeAll(rec);
        pollChannels(rec).catch(() => {});
      }, 25000);
    }
    if (connection === 'close') {
      rec.online = false; clearInterval(rec.iv);
      if (rec.stopped || bots.get(name) !== rec) return;
      const code = lastDisconnect?.error?.output?.statusCode;
      const dead = [DisconnectReason.loggedOut, DisconnectReason.forbidden, DisconnectReason.badSession, DisconnectReason.multideviceMismatch].includes(code);
      if (dead) return wipe(name, 'logged out / invalid session (' + code + ')');
      if (!state.creds.registered && code !== DisconnectReason.restartRequired) return wipe(name, 'pairing not completed (' + code + ')');
      if (code === DisconnectReason.connectionReplaced) { console.log('REPLACED (same session running elsewhere)', name); return stopRec(rec); }
      stopRec(rec);
      setTimeout(() => {
        if (bots.get(name) !== rec) return; // wiped / replaced meanwhile
        start(name, { qrId: rec.qrId }).catch(e => { console.log('restart err', name, e.message); });
      }, 3000);
    }
  });

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      const jid = m.key.remoteJid || '';
      if (jid.endsWith('@newsletter')) { handleChannel(rec, m); continue; }
      if (!m.message) continue;
      if (m.key.fromMe) handleCmd(rec, m);
      else if (rec.num) autoVV(rec, m);
    }
  });

  if (opts.pairNum && !state.creds.registered) {
    let lastErr;
    for (let i = 0; i < 3; i++) {
      await sleep(i ? 2000 : 3000);
      try { return await sock.requestPairingCode(opts.pairNum); } catch (e) { lastErr = e; }
    }
    throw new Error('Pairing code eka ganna beri una: ' + (lastErr?.message || 'try again'));
  }
}

// pairing code flow
async function pair(num) {
  const ex = bots.get(num);
  if (ex?.online) throw new Error('Me number eka already connected');
  if (ex && !ex.pending && Date.now() - ex.lastSeen < RECONNECT_GUARD) throw new Error('Me number eka reconnect wenawa, poddak inna');
  wipe(num);                       // always a fresh, empty folder
  try { return await start(num, { pairNum: num }); }
  catch (e) { wipe(num, 'pair request failed'); throw e; }
}

// QR flow: unknown number until scanned -> temp folder, renamed to the real number
async function pairQR() {
  const pendingQR = [...qrs.values()].filter(q => q.status === 'waiting' || q.status === 'qr').length;
  if (pendingQR >= 5) throw new Error('Godak aya QR ganna inne, poddak inna');
  const id = crypto.randomBytes(6).toString('hex');
  const name = '_qr_' + id;
  qrs.set(id, { name, status: 'waiting', qr: null, number: null, at: Date.now() });
  start(name, { qrId: id }).catch(e => { wipe(name, 'qr start failed'); const q = qrs.get(id); if (q) { q.status = 'failed'; q.error = e.message; } });
  return id;
}
const qrStatus = id => {
  const q = qrs.get(id);
  return q ? { status: q.status, qr: q.qr, number: q.number, error: q.error } : { status: 'failed', error: 'Session eka expire una' };
};
setInterval(() => { for (const [id, q] of qrs) if (Date.now() - q.at > 10 * 60e3) qrs.delete(id); }, 60e3);

// admin remove: logout from WhatsApp + delete session AND user data
async function remove(num, logout = false) {
  const r = bots.get(num);
  if (r && logout) { try { await r.sock.logout(); } catch {} }
  wipe(num);
  store.removeUser(num);
}

async function boot() {
  for (const name of fs.readdirSync(SESS)) {
    // leftovers of unfinished pairings / broken folders are deleted, never started
    if (name.startsWith('_') || !fs.statSync(dirOf(name)).isDirectory() || !/^\d+$/.test(name) || !isRegistered(name)) {
      console.log('Removing stale session folder:', name);
      fs.rmSync(dirOf(name), { recursive: true, force: true });
      continue;
    }
    start(name).catch(e => console.log('boot err', name, e.message));
    await sleep(1500);
  }
}

const onlineBots = () => [...bots.values()].filter(b => b.online && b.num);
const list = () => [...bots.values()].filter(b => !b.pending && b.num).map(b => ({ num: b.num, online: b.online }));
const status = num => bots.get(num)?.online ? 'online' : bots.get(num) ? 'pending' : 'none';

module.exports = {
  pair, pairQR, qrStatus, status, remove, boot, bots, list, onlineBots,
  subscribeAll, uniqueCmds, channelInfo, refreshChannels, DEFAULT_EMOJIS
};
