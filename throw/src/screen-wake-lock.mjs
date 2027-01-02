/** Keep the display awake during a visible camera-game session, including menus
 * and tracking recovery. Browser policy may deny the request; gameplay continues.
 * Hidden pages release the lock and request it again when they become visible.
 */
export class ScreenWakeLock {
  constructor({navigator: nav = navigator, document: doc = document, window: win = window} = {}) {
    this.nav = nav;
    this.doc = doc;
    this.active = false;
    this.hidden = false;
    this.sentinel = null;
    this.pending = null;
    doc.addEventListener('visibilitychange', () => this.sync());
    win.addEventListener('pagehide', () => { this.hidden = true; this.sync(); });
    win.addEventListener('pageshow', () => { this.hidden = false; this.sync(); });
    // Retry a previously denied request if the browser requires user activation.
    doc.addEventListener('pointerdown', () => this.sync());
    doc.addEventListener('keydown', () => this.sync());
  }
  setActive(active) {
    if (this.active === active) return;
    this.active = active;
    this.sync();
  }
  get wanted() { return this.active && !this.hidden && this.doc.visibilityState === 'visible'; }
  sync() {
    if (!this.wanted) {
      const sentinel = this.sentinel;
      this.sentinel = null;
      if (sentinel) sentinel.release().catch(() => {});
      return;
    }
    if (!this.nav.wakeLock?.request || this.sentinel || this.pending) return;
    this.pending = this.nav.wakeLock.request('screen').then(sentinel => {
      if (!this.wanted) { sentinel.release().catch(() => {}); return; }
      this.sentinel = sentinel;
      sentinel.addEventListener('release', () => {
        if (this.sentinel === sentinel) this.sentinel = null;
      });
    }).catch(() => {
      // Unsupported device policy, low battery or a denied permission must not
      // interrupt the game or cause a request loop on every animation frame.
    }).finally(() => { this.pending = null; });
  }
}
