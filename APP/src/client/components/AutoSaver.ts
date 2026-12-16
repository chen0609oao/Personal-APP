export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error';
export class AutoSaver<T> {
  value: T; saved: T; status: SaveStatus = 'saved'; error = '';
  timer?: ReturnType<typeof setTimeout>;
  running?: Promise<void>;
  disposed = false;
  constructor(initial: T, public persist: (value: T) => Promise<void>, public notify: () => void, public delay = 800) { this.value = initial; this.saved = initial; }
  get dirty() { return JSON.stringify(this.value) !== JSON.stringify(this.saved); }
  get unsettled() { return this.dirty || Boolean(this.running); }
  schedule(value: T) {
    this.value = value; this.error = ''; clearTimeout(this.timer);
    this.status = this.running ? 'saving' : this.dirty ? 'pending' : 'saved'; this.notify();
    if (this.dirty) this.timer = setTimeout(() => { void this.flush().catch(() => undefined); }, this.delay);
  }
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    if (this.running) { await this.running; if (this.dirty) return this.flush(); return; }
    if (!this.dirty) return;
    const submitted = structuredClone(this.value);
    this.status = 'saving'; this.notify();
    let operation: Promise<void>;
    try { operation = this.persist(submitted); } catch (error) { operation = Promise.reject(error); }
    this.running = Promise.resolve(operation).then(() => { this.saved = submitted; this.status = this.dirty ? 'pending' : 'saved'; this.error = ''; }).catch(error => { this.status = 'error'; this.error = (error as Error).message; throw error; }).finally(() => { this.running = undefined; if (!this.disposed) this.notify(); });
    await this.running;
    if (this.dirty && !this.disposed) await this.flush();
  }
  discard() { clearTimeout(this.timer); this.value = this.saved; this.status = 'saved'; this.error = ''; this.notify(); }
  reset(value: T) { clearTimeout(this.timer); this.value = value; this.saved = value; this.status = 'saved'; this.error = ''; this.notify(); }
  dispose() { clearTimeout(this.timer); this.disposed = true; }
}
