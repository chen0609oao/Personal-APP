import { createContext, useContext, useEffect, useRef, useReducer, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type DataActions } from './api';
import type { Row, Snapshot } from '../../shared/domain';
import { useDrafts } from '../components/common';
import { OfflineClient, offlineEnabled } from './offline-client';
import { IndexedDeviceStore } from './offline-store';
import { offlineTransport, prepareOffline, downloadJson } from './offline-browser';
const Context = createContext<DataActions | null>(null);
export const useData = () => { const data = useContext(Context); if (!data) throw new Error('資料尚未載入'); return data; };
export function DataProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [offline] = useState(() => new OfflineClient(new IndexedDeviceStore("personal-life-public-v1"), offlineTransport));
  const drafts=useDrafts(),[,notify]=useReducer(n=>n+1,0);
  const query = useQuery({ queryKey: ['state'], queryFn: () => offline ? offline.load() : api<Snapshot>('/api/state'), retry: 1, networkMode: 'always', refetchOnWindowFocus: true, refetchInterval: 60000 });
  useEffect(() => {
    if (!offline) return;
    const update = () => { void offline.read().then(value => { client.setQueryData(['state'], value); notify(); }).catch(() => notify()); };
    const unsubscribe = offline.subscribe(update);
    const synchronize = () => { if (!drafts.dirty()) void offline.sync(); };
    const foreground = () => { if (document.visibilityState === 'visible') synchronize(); };
    const bus = new BroadcastChannel('personal-life-offline');
    bus.onmessage = () => { update(); synchronize(); };
    const timer = setInterval(synchronize, 15000);
    window.addEventListener('online', synchronize); window.addEventListener('focus', synchronize);
    document.addEventListener('visibilitychange', foreground);
    void prepareOffline().then(() => offline.setReady(true)).catch(() => offline.setReady(false));
    synchronize();
    return () => { unsubscribe(); bus.close(); clearInterval(timer); window.removeEventListener('online', synchronize); window.removeEventListener('focus', synchronize); document.removeEventListener('visibilitychange', foreground); };
  }, [client, offline]);
  const current = useRef(query.data);
  if(query.data&&(!current.current||query.data.generation===current.current.generation||!drafts.dirty()))current.current=query.data;
  const active=current.current;
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => { const bus = new BroadcastChannel('personal-life-app'); channel.current = bus; bus.onmessage = () => { void client.invalidateQueries({ queryKey: ['state'] }); }; return () => bus.close(); }, [client]);
  useEffect(()=>{const update=()=>{if(document.visibilityState==='visible')void client.invalidateQueries({queryKey:['state']});};window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);return()=>{window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);};},[client]);
  useEffect(() => { if (active) document.documentElement.dataset.theme = active.settings.theme; }, [active]);
  async function localChanged() {
    client.setQueryData(['state'], await offline!.read()); const bus = new BroadcastChannel('personal-life-offline'); bus.postMessage('changed'); bus.close(); void offline!.sync();
  }
  async function refresh() {
    if (offline) { await offline.load(); client.setQueryData(['state'], await offline.read()); }
    else await client.invalidateQueries({ queryKey: ['state'] });
    channel.current?.postMessage('changed');
  }
  if (!active) return <div className="boot"><div className="brand-mark">日</div><h1>日常之間</h1>{query.isError ? <><p role="alert">{query.error.message}</p><button onClick={() => void query.refetch()}>重新連接</button></> : <p>正在讀取你的本機資料…</p>}</div>;
  const actions: DataActions = {
    state: active, refresh,
    sync: undefined,
    syncNow: offline ? async () => { if (await drafts.leave()) await offline.sync(); } : undefined,
    adoptComputer: offline ? async () => { await offline.adoptComputer(); await localChanged(); } : undefined,
    rescueDates: offline ? () => offline.archives() : undefined,
    downloadRescue: offline ? async index => downloadJson(await offline.backup(index), `personal-life-rescue-${index}.json`) : undefined,
    async save(entity, data, previous, suppliedId, expectedGeneration) {
      if (offline) { const row = await offline.save(entity, data, previous, suppliedId, expectedGeneration); await localChanged(); return row; }
      const state = current.current!;
      const result = await api<Row>(`/api/records/${entity}${previous ? `/${previous.id}` : ''}`, previous ? 'PUT' : 'POST', { id: suppliedId || previous?.id || crypto.randomUUID(), data, revision: previous?.revision, generation: expectedGeneration || state.generation }, state.token);
      await refresh(); return result;
    },
    async remove(entity, row, confirmed = false) { if (offline) { await offline.remove(entity, row, confirmed); await localChanged(); } else { const state = current.current!; await api(`/api/records/${entity}/${row.id}`, 'DELETE', { revision: row.revision, generation: state.generation, confirmed }, state.token); await refresh(); } },
    async saveSettings(data) { if (offline) { await offline.saveSettings(data); await localChanged(); } else { const state = current.current!; await api('/api/settings', 'PUT', { data, generation: state.generation }, state.token); await refresh(); } },
    async download() {
      if (offline) { downloadJson(await offline.backup(), `personal-life-backup-device-${Date.now()}.json`); return; }
      const response = await fetch('/api/backup');
      if (!response.ok) throw new Error('備份匯出失敗，請重試');
      const content = await response.blob(), url = URL.createObjectURL(content), anchor = document.createElement('a');
      anchor.href = url; anchor.download = `personal-life-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  };
  const externalChange=query.data&&query.data.generation!==active.generation;
  async function acceptChanges(){if(await drafts.leave()){current.current=query.data;notify();}}
  return <Context.Provider value={actions}>{externalChange&&<div className="external-change" role="alert"><div><strong>資料已在其他頁面還原或清空</strong><span>未儲存草稿仍保留在畫面中；請先複製需要的內容，再處理草稿並重新讀取。</span></div><button onClick={()=>void acceptChanges()}>處理草稿並重新讀取</button></div>}{children}</Context.Provider>;
}
