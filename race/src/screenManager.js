export default class ScreenManager {
  constructor(root, { onScreenChange = () => {} } = {}) {
    this.root = root;
    this.screens = new Map();
    this.current = null;
    this.pending = Promise.resolve();
    this.onScreenChange = onScreenChange;
  }

  register(name, screen) { this.screens.set(name, screen); }

  // Serialize transitions so a gesture and a button cannot enter two screens.
  show(name) {
    this.pending = this.pending.then(async () => {
      const screen = this.screens.get(name);
      if (!screen) throw new Error(`Screen ${name} not found`);
      await this.current?.leave?.();
      this.root.replaceChildren();
      this.current = screen;
      this.onScreenChange(name);
      await screen.enter(this.root);
    }).catch(error => {
      this.onScreenChange(null);
      console.error(error);
      this.root.replaceChildren();
      const message = document.createElement('p');
      message.className = 'app-error';
      message.textContent = `${error.message} Reload the page to try again.`;
      this.root.append(message);
    });
    return this.pending;
  }
}
