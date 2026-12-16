import { useEffect, useState } from 'react';
import { useData } from '../data/context';
import { useAsk, useDrafts } from './common';
import { GlassCard } from '../design/components';
export function SyncPanel() {
  const data = useData(), ask = useAsk(), drafts = useDrafts(), [error, setError] = useState(''), [archives, setArchives] = useState<string[]>([]);
  const sync = data.sync;
  useEffect(() => { void data.rescueDates?.().then(setArchives); }, [sync?.archives]);
  if (!sync) return null;
  async function adopt() {
    if (!await drafts.leave()) return;
    if (!await ask({ title: '採用電腦資料？', message: '目前此裝置的資料將另存為救援備份，再讀取電腦版本；待同步操作不會覆蓋電腦。之後可下載救援備份找回手機內容。', confirm: '另存手機版本並讀取電腦' })) return;
    try { await data.adoptComputer?.(); setError(''); } catch (e) { setError((e as Error).message); }
  }
  return <GlassCard className="sync-panel" aria-label="裝置儲存與同步">
    <div className="sync-summary"><strong role="status">{sync.conflict ? '同步需要處理' : sync.syncing ? '正在同步電腦…' : sync.pending ? `已存此裝置・${sync.pending} 筆等待同步` : sync.connected ? '已同步電腦' : '離線使用此裝置資料'}</strong><button disabled={sync.syncing} onClick={() => void data.syncNow?.()}>立即同步</button></div>
    <p className="subtle">{sync.ready ? '離線啟動已準備' : '離線啟動尚未準備完成，請保持連線'} · 電腦開機且 Tailscale 連線後，在 App 開啟期間自動補傳。</p>
    {sync.issue && <p role={sync.conflict ? 'alert' : 'status'}>{sync.issue}</p>}
    {sync.conflict && <div className="sync-actions"><button onClick={() => void data.download().catch(e => setError((e as Error).message))}>匯出此裝置完整備份</button><button onClick={() => void adopt()}>採用電腦資料，另存手機版本</button></div>}
    {archives.map((date, index) => <button className="text-button" key={`${date}-${index}`} onClick={() => void data.downloadRescue?.(index).catch(e => setError((e as Error).message))}>下載救援備份 {index + 1}（{new Date(date).toLocaleString('zh-TW')}）</button>)}
    {error && <p role="alert">{error}</p>}
  </GlassCard>;
}
