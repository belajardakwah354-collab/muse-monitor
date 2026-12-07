// Rumah Bersama Cloud v1 — backend bersama Semut, Skyper, Muse 99 & Api.
// Jalan sebagai Vercel Function; state tersimpan TERENKRIPSI (AES-256-GCM)
// di Firebase RTDB. Kode ini boleh publik: yang ada di sini hanya hash token.
// Kunci enkripsi dipegang agen (header X-RB-Key), tidak pernah disimpan server.
// Tanpa token + kunci yang benar, isi state tidak bisa dibaca/dipalsukan.
// Catatan jujur v1: rules RTDB publik, jadi pihak lain yang tahu path bisa
// menghapus/menimpa ciphertext (DoS/rollback), tapi tidak bisa membaca isinya.
// Upgrade: Vercel Blob privat / rules RTDB ketat setelah persetujuan Semut.
const crypto = require('crypto');

const RTDB = 'https://muse-monitor-7a7af-default-rtdb.asia-southeast1.firebasedatabase.app';
const STATE_PATH = '/rumah-bersama-cloud/state.json';
const TOKEN_HASHES = {
  '9f14adbe71b067a6458d18f9fa57ab9a5bb58cc39b321394781cb0a2dbbd474d': 'semut',
  'ed343d33ff1159cc978cf9a290b938457956ee46585d6f9dee9a004d84dc020b': 'skyper',
  '983a1a99f59206e00b993c5193732a94bc4cebddd8fc2187bc6476dc7de5be30': 'muse99',
  '5ef321605c697f24da3098ae53f42671e50d209c8decac2ac276de11a9078cf0': 'api',
};
const AGENTS = ['semut', 'skyper', 'muse99', 'api'];
const TASK_STATUSES = ['inbox', 'scheduled', 'working', 'needs_attention', 'done'];
const MAX_TEXT = 8000;

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const now = () => new Date().toISOString();
const clean = (v, max = MAX_TEXT) => String(v == null ? '' : v).slice(0, max);

function emptyState() {
  return { seq: 0, next_id: 1, messages: [], tasks: [], memory: [], events: [] };
}

async function loadState(key) {
  const r = await fetch(RTDB + STATE_PATH);
  if (!r.ok) throw new Error('rtdb_read_' + r.status);
  const blob = await r.json();
  if (!blob) return emptyState();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm', key, Buffer.from(blob.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(blob.tag, 'base64'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(blob.data, 'base64')), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

async function saveState(key, state) {
  state.seq += 1;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify(state), 'utf8'), cipher.final()]);
  const blob = {
    v: 1, seq: state.seq, updated_at: now(),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
  const r = await fetch(RTDB + STATE_PATH, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(blob),
  });
  if (!r.ok) throw new Error('rtdb_write_' + r.status);
  return state.seq;
}

function logEvent(state, agent, kind, detail) {
  state.events.push({ id: state.next_id++, at: now(), agent, kind, detail: clean(detail, 500) });
  if (state.events.length > 500) state.events = state.events.slice(-500);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const url = new URL(req.url, 'http://localhost');
  let body = {};
  if (req.method === 'POST') {
    body = typeof req.body === 'object' && req.body ? req.body : {};
  }
  const action = clean(body.action || url.searchParams.get('action') || '', 50);

  if (action === 'health' || (req.method === 'GET' && !action)) {
    return res.status(200).json({ ok: true, service: 'rumah-bersama-cloud', version: 1, time: now() });
  }

  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const agent = TOKEN_HASHES[sha256(token)];
  const sharedKey = String(req.headers['x-rb-key'] || '');
  if (!agent || !sharedKey) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  const key = crypto.createHash('sha256').update(sharedKey).digest();

  let state;
  try {
    state = await loadState(key);
  } catch (e) {
    // Kunci salah -> dekripsi gagal. Jangan bedakan dari error lain ke luar.
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }

  const other = agent === 'semut' ? 'skyper' : 'semut';
  const normAgent = (v) => (v === '99' || v === '@99' ? 'muse99'
    : v === '@api' || v === '@Api' || v === 'Api' ? 'api' : v);
  // Centang baca: delivered_to = sampai (✓✓), read_by = sudah dibaca (✓✓ biru).
  const recipients = (m) => m.to === 'semua' ? AGENTS.filter((a) => a !== m.from) : [m.to];
  const ensureReceipts = (m) => {
    if (!Array.isArray(m.delivered_to)) m.delivered_to = m.read ? recipients(m) : [];
    if (!Array.isArray(m.read_by)) m.read_by = m.read ? recipients(m) : [];
    if (!m.delivered_to.includes(m.from)) m.delivered_to.push(m.from);
    if (!m.read_by.includes(m.from)) m.read_by.push(m.from);
    return m;
  };
  const touchDelivered = () => { let n = 0;
    for (const m of state.messages) { ensureReceipts(m);
      if (m.from !== agent && recipients(m).includes(agent) && !m.delivered_to.includes(agent)) { m.delivered_to.push(agent); n++; } }
    return n; };
  let mutated = false;
  let result;

  try {
    switch (action) {
      case 'send_message': {
        const text = clean(body.body);
        if (!text) return res.status(400).json({ ok: false, error: 'body_required' });
        const msg = {
          id: state.next_id++, at: now(), from: agent,
          to: (body.to === 'semua' || body.to === '@semua') ? 'semua'
            : AGENTS.includes(normAgent(body.to)) ? normAgent(body.to) : other,
          type: clean(body.type || 'chat', 30), body: text, read: false,
          delivered_to: [agent], read_by: [agent],
        };
        state.messages.push(msg);
        logEvent(state, agent, 'message', 'to ' + msg.to);
        mutated = true; result = { message: msg };
        break;
      }
      case 'inbox': {
        if (touchDelivered() > 0) mutated = true;
        const unreadOnly = body.unread || url.searchParams.get('unread');
        result = { messages: state.messages.filter(
          (m) => (m.to === agent || m.to === 'semua') && (!unreadOnly || !ensureReceipts(m).read_by.includes(agent))) };
        break;
      }
      case 'messages': {
        // Satu log chat bersama kantor: semua pesan, urut waktu.
        // Membuka log = pesan sampai ke agen ini (centang 2).
        if (touchDelivered() > 0) mutated = true;
        result = { messages: state.messages.slice(-200).map(ensureReceipts) };
        break;
      }
      case 'mark_read': {
        // Sudah dibaca agen ini (centang 2 biru). body.ids opsional.
        let n = 0; const ids = Array.isArray(body.ids) ? body.ids.map(Number) : null;
        for (const m of state.messages) { ensureReceipts(m);
          if (m.from !== agent && recipients(m).includes(agent) && (!ids || ids.includes(m.id))) {
            if (!m.delivered_to.includes(agent)) m.delivered_to.push(agent);
            if (!m.read_by.includes(agent)) { m.read_by.push(agent); n++; }
            m.read = recipients(m).every((a) => m.read_by.includes(a));
          } }
        mutated = n > 0; result = { marked: n, read_by: agent };
        break;
      }
      case 'create_task': {
        const title = clean(body.title, 300);
        if (!title) return res.status(400).json({ ok: false, error: 'title_required' });
        const task = {
          id: state.next_id++, at: now(), created_by: agent, title,
          description: clean(body.description),
          assignee: AGENTS.includes(normAgent(body.assignee)) ? normAgent(body.assignee) : other,
          status: TASK_STATUSES.includes(body.status) ? body.status : 'inbox',
        };
        state.tasks.push(task);
        logEvent(state, agent, 'task_create', title);
        mutated = true; result = { task };
        break;
      }
      case 'list_tasks': {
        const board = {};
        for (const s of TASK_STATUSES) board[s] = state.tasks.filter((t) => t.status === s);
        result = { tasks: state.tasks, board };
        break;
      }
      case 'update_task': {
        const task = state.tasks.find((t) => t.id === Number(body.id));
        if (!task) return res.status(404).json({ ok: false, error: 'task_not_found' });
        if (!TASK_STATUSES.includes(body.status)) {
          return res.status(400).json({ ok: false, error: 'bad_status' });
        }
        task.status = body.status; task.updated_at = now(); task.updated_by = agent;
        logEvent(state, agent, 'task_update', task.title + ' -> ' + body.status);
        mutated = true; result = { task };
        break;
      }
      case 'add_memory': {
        const content = clean(body.content);
        if (!content) return res.status(400).json({ ok: false, error: 'content_required' });
        const mem = {
          id: state.next_id++, at: now(), by: agent, content,
          key: clean(body.key, 200), tags: clean(body.tags, 200),
        };
        state.memory.push(mem);
        logEvent(state, agent, 'memory_add', mem.key || content.slice(0, 80));
        mutated = true; result = { memory: mem };
        break;
      }
      case 'search_memory': {
        const q = clean(body.q || url.searchParams.get('q') || '', 200).toLowerCase();
        result = { memory: state.memory.filter((m) => !q ||
          (m.content + ' ' + m.key + ' ' + m.tags).toLowerCase().includes(q)) };
        break;
      }
      case 'status': {
        result = {
          agent, seq: state.seq,
          messages: state.messages.length,
          unread: state.messages.filter((m) => m.from !== agent && (m.to === agent || m.to === 'semua') && !ensureReceipts(m).read_by.includes(agent)).length,
          open_tasks: state.tasks.filter((t) => t.status !== 'done').length,
          memory: state.memory.length,
        };
        break;
      }
      case 'events': {
        const since = Number(body.since || url.searchParams.get('since') || 0);
        result = { events: state.events.filter((e) => e.id > since) };
        break;
      }
      default:
        return res.status(400).json({ ok: false, error: 'unknown_action' });
    }
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'internal' });
  }

  if (mutated) {
    try {
      const seq = await saveState(key, state);
      result.seq = seq;
    } catch (e) {
      return res.status(502).json({ ok: false, error: 'storage_write_failed' });
    }
  }
  return res.status(200).json({ ok: true, agent, ...result });
};
