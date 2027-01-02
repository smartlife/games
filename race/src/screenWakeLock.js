/** Best-effort screen wake lock for visible setup/gameplay; never block game startup. */
export default class ScreenWakeLock {
  constructor({ document = globalThis.document, navigator = globalThis.navigator, window = globalThis.window } = {}) {
    this.document = document;
    this.navigator = navigator;
    this.window = window;
    this.active = false;
    this.suspended = false;
    this.disposed = false;
    this.lock = null;
    this.pending = null;
    this.refresh = () => { void this.sync(); };
    this.hide = () => { this.suspended = true; this.refresh(); };
    this.show = () => { this.suspended = false; this.refresh(); };
    document?.addEventListener('visibilitychange', this.refresh);
    document?.addEventListener('pointerdown', this.refresh, { passive: true });
    document?.addEventListener('keydown', this.refresh);
    window?.addEventListener('focus', this.refresh);
    window?.addEventListener('pagehide', this.hide);
    window?.addEventListener('pageshow', this.show);
  }

  setActive(active) {
    this.active = Boolean(active);
    return this.sync();
  }

  get wanted() {
    return this.active && !this.disposed && !this.suspended && this.document && !this.document.hidden;
  }

  async sync() {
    if (!this.wanted) {
      const lock = this.lock;
      this.lock = null;
      try { await lock?.release(); } catch { /* Browser power policy owns the final decision. */ }
      return;
    }
    if (this.lock && !this.lock.released) return;
    if (this.pending) return this.pending;
    if (!this.navigator?.wakeLock?.request) return;
    this.pending = Promise.resolve().then(() => this.navigator.wakeLock.request('screen')).then(async lock => {
      if (!this.wanted) {
        await lock.release();
        return;
      }
      this.lock = lock;
      lock.addEventListener('release', () => {
        if (this.lock === lock) this.lock = null;
        // Retry on visibility, focus or user input rather than a battery-policy retry loop.
      }, { once: true });
    }).catch(() => {
      // Unsupported contexts, battery saving and permission rejection must not block play.
    }).finally(() => { this.pending = null; });
    return this.pending;
  }

  dispose() {
    this.disposed = true;
    this.document?.removeEventListener('visibilitychange', this.refresh);
    this.document?.removeEventListener('pointerdown', this.refresh);
    this.document?.removeEventListener('keydown', this.refresh);
    this.window?.removeEventListener('focus', this.refresh);
    this.window?.removeEventListener('pagehide', this.hide);
    this.window?.removeEventListener('pageshow', this.show);
    return this.sync();
  }
}
