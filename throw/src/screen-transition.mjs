/** Prepare resources before changing state, then reveal DOM and WebGL together.
 * The last complete foreground frame and cloned DOM stay visible during preparation.
 * Every screen entry must go through run(); failed preparation keeps the old screen.
 */
export class ScreenTransition {
  constructor({canvas, layers, capture = () => {}, settle = () => Promise.resolve(), onError = console.error}) {
    this.canvas = canvas;
    this.layers = layers;
    this.onError = onError;
    this.settle = settle;
    this.capture = capture;
    this.snapshot = document.createElement('canvas');
    this.pending = null;
    this.cover = null;
  }
  get busy() { return Boolean(this.pending); }
  run(prepare, commit) {
    if (this.busy) return;
    this.capture();
    this.snapshot.width = this.canvas.width; this.snapshot.height = this.canvas.height;
    this.snapshot.getContext('2d').drawImage(this.canvas, 0, 0);
    const pending = this.pending = {commit, ready: false, committed: false};
    const cover = this.cover = document.createElement('div');
    cover.id = 'screenTransition';
    cover.style.cssText = 'position:fixed;inset:0;z-index:6;overflow:hidden;pointer-events:auto;background:#dbe9e7';
    cover.setAttribute('aria-label', 'Preparing screen');
    for (const node of this.layers()) {
      const clone = node.cloneNode(true);
      for (const element of [clone, ...clone.querySelectorAll('[id]')]) element.removeAttribute('id');
      // Keep existing stylesheet rules after removing duplicate identifiers.
      const styles = getComputedStyle(node);
      for (const property of styles) clone.style.setProperty(property, styles.getPropertyValue(property));
      cover.append(clone);
    }
    const image = document.createElement('canvas');
    image.width = this.snapshot.width; image.height = this.snapshot.height;
    image.getContext('2d').drawImage(this.snapshot, 0, 0);
    image.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:2';
    cover.append(image);
    document.body.append(cover);
    Promise.resolve().then(prepare).then(prepared => { pending.prepared = prepared; pending.ready = true; }, error => {
      if (this.pending !== pending) return;
      this.cover.remove(); this.cover = null; this.pending = null;
      this.onError(error);
    });
  }
  beforeFrame() {
    if (this.pending?.ready && !this.pending.committed) {
      this.pending.commit(this.pending.prepared);
      const pending = this.pending;
      pending.committed = true;
      Promise.resolve().then(this.settle).catch(this.onError).finally(() => { pending.presentable = true; });
    }
  }
  afterFrame() {
    if (this.pending && !this.pending.presentable) return;
    if (this.pending) {
      this.cover.remove(); this.cover = null; this.pending = null;
    }
  }
}

/** Decode once, retry failures, and bound a stalled network request. */
export function imagePreloader(timeout = 15000) {
  const cache = new Map();
  return url => {
    if (!cache.has(url)) {
      const image = new Image();
      image.src = url;
      let timer;
      const promise = Promise.race([
        image.decode().then(() => image),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Screen image loading timed out')), timeout); })
      ]).finally(() => clearTimeout(timer)).catch(error => { cache.delete(url); throw error; });
      cache.set(url, promise);
    }
    return cache.get(url);
  };
}

/** Present the very image decoded during preparation. Reassigning src and decoding
 * another element after commit can fail after state has already advanced. */
export function presentDecodedImage(current, prepared) {
  if (current === prepared) return current;
  for (const attribute of current.attributes) {
    if (!['src', 'srcset', 'sizes'].includes(attribute.name)) prepared.setAttribute(attribute.name, attribute.value);
  }
  current.replaceWith(prepared);
  return prepared;
}
