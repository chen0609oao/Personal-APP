import { defaults, emptyTables, schemas, settingsSchema, idSchema, type Entity, type Row, type Snapshot, type Settings } from '../../shared/domain';
import { ApiError } from './api';
import type { DeviceData, DeviceStore } from './offline-store';

export type Transport = (path: string, method?: string, data?: unknown, token?: string) => Promise<unknown>;
export type SyncStatus = { connected: boolean; syncing: boolean; pending: number; issue: string; conflict: boolean; ready: boolean; archives: number; lastSync: string; viewEpoch: number };
export function backupOf(snapshot: Snapshot) { return { formatVersion: 1, appVersion: '1.0.0', exportedAt: new Date().toISOString(), tables: snapshot.tables, settings: snapshot.settings }; }
export class OfflineClient {
  status: SyncStatus = { connected: false, syncing: false, pending: 0, issue: '', conflict: false, ready: false, archives: 0, lastSync: '', viewEpoch: 0 };
  private token = '';
  private listeners = new Set<() => void>();
  constructor(public store: DeviceStore, _transport: Transport) {}
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private emit() { for (const listener of this.listeners) listener(); }
  private reflect(data: DeviceData) { this.status = { ...this.status, pending: data.queue.length, conflict: Boolean(data.issue), issue: data.issue || this.status.issue, archives: data.archives.length }; }
  async read() {
    const data = await this.store.read();
    if (!data) throw Error('此裝置尚未完成首次下載，請先開啟電腦 App 並連接 Tailscale');
    this.reflect(data); return { ...data.snapshot, token: this.token };
  }
  async load() {
    await this.store.change(existing => existing || {version: 1, snapshot: {tables: emptyTables(), settings: {...defaults}, generation: crypto.randomUUID(), datasetRevision: 0, dbPath: "此瀏覽器的 IndexedDB", token: ""}, queue: [], archives: []});
    return this.read();
  }
  setReady(ready: boolean) { this.status = { ...this.status, ready }; this.emit(); }
  private async update(work: (current: DeviceData) => DeviceData) {
    const data = await this.store.change(current => {
      if (!current) throw Error('請先完成首次連線下載');
      const next = work(structuredClone(current)); next.queue = []; return next;
    });
    this.reflect(data); this.emit(); return data;
  }
  private guard(data: DeviceData, generation?: string) {
    if (generation && generation !== data.snapshot.generation) throw Error('資料已還原或清空，請先保留草稿並重新讀取');
  }
  async save(entity: Entity, input: Record<string, unknown>, previous?: Row, id = previous?.id || crypto.randomUUID(), generation?: string) {
    idSchema.parse(id); const value = schemas[entity].parse(input); let saved!: Row;
    await this.update(data => {
      this.guard(data, generation);
      const rows = data.snapshot.tables[entity], base = rows.find(row => row.id === id);
      if (previous && (!base || base.revision !== previous.revision)) throw Error('此筆資料已變更，請先保留草稿並重新讀取');
      if (!previous && base) throw Error('此筆紀錄已存在，請重新讀取');
      if (entity === 'diary_entries' && rows.some(row => row.id !== id && row.date === ('date' in value ? value.date : undefined))) throw Error('這一天已有日記，請開啟原篇編輯');
      if (entity === 'game_sessions' && !data.snapshot.tables.games.some(row => row.id === ('game_id' in value ? value.game_id : undefined))) throw Error('所選遊戲不存在');
      const now = new Date().toISOString();
      saved = { ...value, id, created_at: base?.created_at || now, updated_at: now, revision: (base?.revision || 0) + 1 } as Row;
      data.snapshot.tables[entity] = base ? rows.map(row => row.id === id ? saved : row) : [...rows, saved];
      data.queue.push({ operationId: crypto.randomUUID(), generation: data.snapshot.generation, entity, action: 'save', id, data: value, base });
      data.snapshot.datasetRevision++; return data;
    });
    return saved;
  }
  async remove(entity: Entity, row: Row, confirmed = false) {
    await this.update(data => {
      const base = data.snapshot.tables[entity].find(item => item.id === row.id);
      if (!base || base.revision !== row.revision) throw Error('此筆資料已變更，請重新讀取');
      const children = entity === 'games' ? data.snapshot.tables.game_sessions.filter(item => item.game_id === row.id).map(item => ({ id: item.id, revision: item.revision })) : undefined;
      if (children?.length && !confirmed) throw new ApiError(`將一併刪除 ${children.length} 筆遊玩紀錄，請確認`, 'CONFIRM_DELETE');
      data.queue.push({ operationId: crypto.randomUUID(), generation: data.snapshot.generation, entity, action: 'remove', id: row.id, base, children });
      data.snapshot.tables[entity] = data.snapshot.tables[entity].filter(item => item.id !== row.id);
      if (entity === 'games') data.snapshot.tables.game_sessions = data.snapshot.tables.game_sessions.filter(item => item.game_id !== row.id);
      data.snapshot.datasetRevision++; return data;
    });
  }
  async saveSettings(input: Settings) {
    const value = settingsSchema.parse(input);
    await this.update(data => {
      data.queue.push({ operationId: crypto.randomUUID(), generation: data.snapshot.generation, entity: 'settings', action: 'save', id: 'settings', data: value, base: data.snapshot.settings });
      data.snapshot.settings = value; data.snapshot.datasetRevision++; return data;
    });
  }
  async sync() { await this.load(); }
  async adoptComputer() { throw Error('公開版不支援電腦同步'); }
  async backup(index?: number) {
    const data = await this.store.read(); if (!data) throw Error('尚無可匯出的裝置資料');
    const snapshot = index === undefined ? data.snapshot : data.archives[index]?.snapshot;
    if (!snapshot) throw Error('找不到救援備份'); return backupOf(snapshot);
  }
  async archives() { return (await this.store.read())?.archives.map(item => item.savedAt) || []; }
}

export function offlineEnabled() { return location.protocol === 'https:' || new URLSearchParams(location.search).get('offline') === '1'; }
