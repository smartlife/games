const KEY = 'cv-games.pinball.tracking-loss.v1';
const MAX_EVENTS = 30;

export class TrackingLog {
  constructor(model, storage) {
    this.model = model;
    this.storage = storage;
    this.successful = [];
    this.failed = [];
    try { this.events = JSON.parse(storage?.getItem(KEY) ?? '[]'); }
    catch { this.events = []; }
    if (!Array.isArray(this.events)) this.events = [];
  }

  // Keep two samples per group. Write only incident reports to local storage.
  observe(frame, valid) {
    if (valid) {
      this.successful = [...this.successful.slice(-1), frame];
      this.failed = [];
    } else {
      this.failed = [...this.failed.slice(-1), frame];
    }
  }

  record(reason) {
    this.events = [...this.events.slice(-(MAX_EVENTS - 1)), {
      timestamp: new Date().toISOString(), model: this.model, reason,
      successful: this.successful, failed: this.failed
    }];
    try { this.storage?.setItem(KEY, JSON.stringify(this.events)); } catch { /* Remain exportable in memory. */ }
  }

  export() {
    return JSON.stringify({ game: 'pinball', version: 1, events: this.events }, null, 2);
  }
}
