// Persistence & offline mutation replay queue for MongoDB Atlas sync.

const STORAGE_KEY = 'batcomputer_2027_planner_v2';
const QUEUE_KEY = 'batcomputer_2027_sync_queue';

export class SyncClient {
  constructor(onStatusChange) {
    this.apiMode = false;
    this.status = 'local'; // 'atlas' | 'local' | 'pending' | 'offline'
    this.onStatusChange = onStatusChange || (() => {});
    this.queue = this.loadQueue();
    this.flushing = false;
  }

  loadQueue() {
    try {
      const q = JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
      return Array.isArray(q) ? q : [];
    } catch (_) {
      return [];
    }
  }

  saveQueue() {
    try { localStorage.setItem(QUEUE_KEY, JSON.stringify(this.queue)); } catch (_) {}
  }

  saveLocal(state) {
    try {
      state.meta = { ...(state.meta || {}), updatedAt: new Date().toISOString() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  loadLocal() {
    try {
      const p = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (p && Array.isArray(p.todos) && Array.isArray(p.habits) && Array.isArray(p.goals)) return p;
    } catch (_) {}
    return null;
  }

  setStatus(status, label) {
    this.status = status;
    this.onStatusChange({ status, label, pending: this.queue.length });
  }

  async bootstrap(fallbackSeedFn) {
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      try {
        const hRes = await fetch('/api/health', { cache: 'no-store' });
        if (hRes.ok) {
          const health = await hRes.json();
          if (health?.dbConnected) {
            this.apiMode = true;
            if (this.queue.length > 0) await this.flushQueue();
            const sRes = await fetch('/api/state', { cache: 'no-store' });
            if (sRes.ok) {
              const data = await sRes.json();
              this.saveLocal(data);
              this.setStatus(this.queue.length ? 'pending' : 'atlas', this.queue.length ? `${this.queue.length} pending` : 'Atlas synced');
              return data;
            }
          } else {
            this.setStatus('offline', 'Atlas offline');
          }
        }
      } catch (_) {
        this.setStatus('offline', 'Local cache');
      }
    } else {
      this.setStatus('local', 'Local mode');
    }
    const local = this.loadLocal();
    if (local) return local;
    const seed = fallbackSeedFn();
    this.saveLocal(seed);
    return seed;
  }

  async send(method, url, body, state) {
    this.saveLocal(state);
    if (!this.apiMode) return true;
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.noQueue = res.status >= 400 && res.status < 500;
        throw err;
      }
      this.setStatus(this.queue.length ? 'pending' : 'atlas', this.queue.length ? `${this.queue.length} unsaved` : 'Saved');
      return true;
    } catch (e) {
      if (e.noQueue) {
        this.setStatus('offline', `Error ${e.message}`);
        return false;
      }
      this.queue.push({ method, url, body, ts: Date.now() });
      this.saveQueue();
      this.setStatus('pending', `${this.queue.length} unsaved`);
      return false;
    }
  }

  async flushQueue() {
    if (this.flushing || !this.apiMode || this.queue.length === 0) return;
    this.flushing = true;
    try {
      while (this.queue.length > 0) {
        const item = this.queue[0];
        const res = await fetch(item.url, {
          method: item.method,
          headers: item.body ? { 'Content-Type': 'application/json' } : undefined,
          body: item.body ? JSON.stringify(item.body) : undefined
        });
        if (!res.ok && res.status >= 500) break; // keep queued on server outage
        this.queue.shift();
        this.saveQueue();
      }
      this.setStatus(this.queue.length ? 'pending' : 'atlas', this.queue.length ? `Queued (${this.queue.length})` : 'Atlas synced');
    } catch (_) {
      this.setStatus('pending', `Queued (${this.queue.length})`);
    } finally {
      this.flushing = false;
    }
  }
}
