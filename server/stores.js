// Persistence is deliberately smaller than the protocol: the complete two-person
// room is one compare-and-swap record. No schema is created while serving a request.
const copy = value => value == null ? null : structuredClone(value);

export class MemoryStore {
  constructor() { this.rooms = new Map(); }
  async read(id) { return copy(this.rooms.get(id)); }
  async create(room) {
    if (this.rooms.has(room.roomId)) return false;
    this.rooms.set(room.roomId, copy(room)); return true;
  }
  async compareAndSwap(id, revision, next) {
    if (this.rooms.get(id)?.revision !== revision) return false;
    this.rooms.set(id, copy(next)); return true;
  }
}

export class D1Store {
  constructor(db) {
    if (!db?.prepare) throw new TypeError('D1Store requires a D1 database binding.');
    this.db = db;
  }
  async read(id) {
    const row = await this.db.prepare('SELECT revision, state, expires_at FROM coop_rooms WHERE id = ?').bind(id).first();
    if (!row) return null;
    const room = JSON.parse(row.state);
    room.revision = row.revision; room.expiresAt = row.expires_at;
    return room;
  }
  async create(room) {
    const result = await this.db.prepare('INSERT OR IGNORE INTO coop_rooms (id, revision, state, expires_at) VALUES (?, ?, ?, ?)')
      .bind(room.roomId, room.revision, JSON.stringify(room), room.expiresAt).run();
    if (result.success === false) throw new Error('Room insert failed.');
    return result.meta?.changes === 1;
  }
  async compareAndSwap(id, revision, next) {
    const result = await this.db.prepare('UPDATE coop_rooms SET revision = ?, state = ?, expires_at = ? WHERE id = ? AND revision = ?')
      .bind(next.revision, JSON.stringify(next), next.expiresAt, id, revision).run();
    if (result.success === false) throw new Error('Room update failed.');
    return result.meta?.changes === 1;
  }
}

export const createD1Store = db => new D1Store(db);
