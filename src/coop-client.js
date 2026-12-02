// Room tokens stay in this tab's session storage, never in an invitation URL.
export const ONLINE_ORIGIN = 'https://christmas-gift-together.lunarpelican33.chatgpt.site';
export class CoopClient {
  constructor({ getPose, onSnapshot, onStatus, fetchImpl = globalThis.fetch.bind(globalThis), origin = '' }) {
    Object.assign(this, { getPose, onSnapshot, onStatus, fetchImpl, origin });
    this.session = null; this.snapshot = null; this.pending = []; this.nextId = 1;
    this.online = false; this.busy = false; this.timer = null; this.generation = 0;
  }
  get active() { return !!this.session; }
  status(kind, detail = '') { this.onStatus?.(kind, detail); }
  async request(path, body) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 7000);
    try {
      const r = await this.fetchImpl(this.origin + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal, cache: 'no-store' });
      const data = await r.json();
      if (!r.ok) { const e = new Error(data.error?.message || '連線暫時無法完成'); e.code = data.error?.code; e.status = r.status; throw e; }
      return data;
    } finally { clearTimeout(timer); }
  }
  remember() {
    try { sessionStorage.setItem('christmas-room:' + this.session.roomId, JSON.stringify({ ...this.session, nextId: this.nextId })); } catch { /* optional storage */ }
  }
  async connect({ roomId, name, style, resume = false }) {
    if (this.active) throw new Error('請先離開目前房間');
    const generation=++this.generation;
    let saved = null;
    if (resume && roomId) { try { saved = JSON.parse(sessionStorage.getItem('christmas-room:' + roomId)); } catch { /* no stored session */ } }
    this.status('connecting');
    const data = await this.request(roomId ? `/api/rooms/${encodeURIComponent(roomId)}/join` : '/api/rooms', { name, style, ...(saved?.token ? { token: saved.token } : {}) });
    if(generation!==this.generation)throw new Error('已取消連線');
    this.session = { roomId: data.roomId, token: data.token || saved?.token, selfId: data.selfId };
    this.nextId = (data.lastCommandId || 0)+1; this.online = true; this.remember();
    this.accept(data); this.status('connected'); this.schedule(0); return data;
  }
  accept(data) {
    this.snapshot = data; this.onSnapshot?.(data);
    for (const ack of data.acks || []) {
      const i = this.pending.findIndex(p => p.command.id === ack.id);
      if (i >= 0) { const [p] = this.pending.splice(i, 1); p.resolve(ack); }
    }
  }
  command(type, fields = {}) {
    if (!this.active || !this.online) return Promise.resolve({ ok: false, error: 'disconnected' });
    if (this.pending.length >= 16) return Promise.resolve({ ok: false, error: 'busy' });
    const command = { ...fields, type, id: this.nextId++ }; this.remember();
    const promise = new Promise(resolve => this.pending.push({ command, resolve }));
    if (!this.busy) this.schedule(0);
    return promise;
  }
  schedule(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this.tick(), ms); }
  async tick() {
    if (!this.active || this.busy) return;
    const generation = this.generation, session = this.session;
    this.busy = true;
    try {
      const data = await this.request(`/api/rooms/${session.roomId}/tick`, { token: session.token, pose: this.getPose(), commands: this.pending.map(p => p.command) });
      if (generation !== this.generation) return;
      this.online = true; this.accept(data); this.status('connected');
    } catch (e) {
      if (generation !== this.generation) return;
      this.online = false;
      if ([401, 403, 404, 410].includes(e.status)) { this.clear(); this.status('expired', e.message); return; }
      this.status('reconnecting');
    } finally {
      if (generation === this.generation) this.busy = false;
      if (this.active && generation === this.generation) this.schedule(this.online ? (globalThis.document?.hidden ? 2500 : 200) : 1800);
    }
  }
  clear() {
    clearTimeout(this.timer); this.generation++; this.busy = false; this.session = null; this.online = false; this.snapshot = null;
    for (const p of this.pending.splice(0)) p.resolve({ ok: false, error: 'left' });
  }
  async leave() {
    const session = this.session; this.clear(); this.status('solo');
    if (session) {
      // Keep the tab-scoped resume token: an intentional leave releases items
      // but the same traveller can re-open their invitation during the room lifetime.
      try { await this.request(`/api/rooms/${session.roomId}/leave`, { token: session.token }); } catch { /* presence expiry releases ownership */ }
    }
  }
}
