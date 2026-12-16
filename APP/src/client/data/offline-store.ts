import type { Snapshot } from '../../shared/domain';
import type { Mutation } from '../../shared/offline';

export type Rescue = { savedAt: string; snapshot: Snapshot };
export type DeviceData = { version: 1; snapshot: Snapshot; queue: Mutation[]; issue?: string; archives: Rescue[] };
export interface DeviceStore {
  read(): Promise<DeviceData | undefined>;
  change(update: (current: DeviceData | undefined) => DeviceData): Promise<DeviceData>;
}
export function withoutToken(data: DeviceData): DeviceData {
  return { ...data, snapshot: { ...data.snapshot, token: '' }, archives: data.archives.map(item => ({ ...item, snapshot: { ...item.snapshot, token: '' } })) };
}
export class IndexedDeviceStore implements DeviceStore {
  private opening?: Promise<IDBDatabase>;
  constructor(private name = 'personal-life-offline-v1') {}
  private open() {
    return this.opening ||= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(this.name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('device');
      request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); this.opening = undefined; }; resolve(request.result); };
      request.onerror = () => { this.opening = undefined; reject(Error('無法開啟此裝置的資料庫，請確認瀏覽器允許儲存資料')); };
      request.onblocked = () => reject(Error('請關閉此 App 的其他舊頁面後重試'));
    });
  }
  async read() {
    const db = await this.open();
    return new Promise<DeviceData | undefined>((resolve, reject) => {
      const tx = db.transaction('device', 'readonly'), request = tx.objectStore('device').get('current');
      tx.oncomplete = () => resolve(request.result as DeviceData | undefined);
      tx.onabort = tx.onerror = () => reject(Error('讀取此裝置資料失敗，請保留頁面並重試'));
    });
  }
  async change(update: (current: DeviceData | undefined) => DeviceData) {
    const db = await this.open();
    return new Promise<DeviceData>((resolve, reject) => {
      const tx = db.transaction('device', 'readwrite', { durability: 'strict' }), store = tx.objectStore('device'), request = store.get('current');
      let next: DeviceData, failure: unknown;
      request.onsuccess = () => {
        try { next = withoutToken(update(request.result as DeviceData | undefined)); store.put(next, 'current'); }
        catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => resolve(next);
      tx.onabort = tx.onerror = () => reject(failure || Error('此裝置儲存失敗，可能空間不足；內容尚未保存，請保留畫面並重試'));
    });
  }
}
