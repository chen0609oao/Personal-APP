import { GlassCard, SearchCapsule } from '../design/components';
import { useState } from 'react';
import { NotebookPen, Trash2, Feather } from 'lucide-react';
import { useData } from '../data/context';
import { useAutoRecord } from '../components/useAutoRecord';
import { DateNav, PageHeading, SaveControls, ErrorNotice, useAsk, FormInput } from '../components/common';
import { moods, str, type Row } from '../../shared/domain';
function DiaryEditor({ date, row }: { date: string; row?: Row }) {
  const initial = { date, title: row ? str(row, 'title') : '', mood: row ? str(row, 'mood') : '', body: row ? str(row, 'body') : '' };
  const { saver, rowRef } = useAutoRecord('diary_entries', row?.id || `diary-${date}`, initial, row), { remove } = useData(), ask = useAsk(), [error, setError] = useState('');
  async function deleteEntry() {
    if (!await ask({ title: '刪除這一天的日記？', message: `${date} 的日記內容與心情將被移除。`, confirm: '刪除日記', danger: true })) return;
    saver.dispose();
    try { if (saver.running) await saver.running.catch(()=>undefined); if (rowRef.current) await remove('diary_entries', rowRef.current); rowRef.current = undefined; saver.reset({ date, title: '', mood: '', body: '' }); } catch(e) { setError((e as Error).message); } finally { saver.disposed=false; }
  }
  return <GlassCard className="panel diary-editor"><div className="panel-head"><div><h2><Feather/>{new Date(`${date}T12:00:00`).toLocaleDateString('zh-TW', { month:'long',day:'numeric',weekday:'long' })}</h2><div className="panel-note">把今天值得記住的事，留在這裡。</div></div>{(rowRef.current || saver.dirty) && <button className="icon-button danger-text" aria-label="刪除日記" onClick={() => void deleteEntry()}><Trash2/></button>}</div><label className="field diary-mood">今天的心情<select value={saver.value.mood} onChange={e => saver.schedule({ ...saver.value, mood: e.target.value })}><option value="">選擇心情（可留白）</option>{moods.map(m => <option key={m}>{m}</option>)}</select></label><label className="diary-title-label">日記標題<input aria-label="日記標題" className="diary-title-input" placeholder="替今天取一個名字（可留白）" value={saver.value.title} onChange={e => saver.schedule({ ...saver.value, title: e.target.value })}/></label><label className="diary-body-label">日記內文<textarea aria-label="日記內文" className="diary-body" placeholder="今天過得怎麼樣？有什麼小事讓你印象深刻…" value={saver.value.body} onChange={e => saver.schedule({ ...saver.value, body: e.target.value })}/></label><ErrorNotice error={saver.error || error}/><div className="diary-status"><SaveControls saver={saver} emptyText={!rowRef.current && !saver.dirty ? '尚無日記，輸入後會自動儲存' : undefined}/><span>{rowRef.current ? `最後儲存 ${new Date(rowRef.current.updated_at).toLocaleTimeString('zh-TW', { hour:'2-digit',minute:'2-digit' })}` : ''}</span></div></GlassCard>;
}
export function DiaryPage({ date, setDate }: { date: string; setDate: (date: string) => void }) {
  const { state } = useData(), [search, setSearch] = useState('');
  const entries = state.tables.diary_entries.filter(row => search ? `${row.title} ${row.body}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()) : str(row, 'date').startsWith(date.slice(0,7))).sort((a,b) => str(b, 'date').localeCompare(str(a, 'date')));
  return <><PageHeading title="日記" subtitle="每一個平凡的今天，都有值得記住的片刻。"><DateNav value={date} onChange={setDate}/></PageHeading><div className="diary-layout"><aside className="panel diary-library"><div className="panel-head"><h2><NotebookPen/>我的日記</h2><span className="tag">{state.tables.diary_entries.length} 篇</span></div><label className="field">瀏覽月份<FormInput aria-label="瀏覽月份" type="month" min="1900-01" max="2200-12" value={date.slice(0,7)} onChange={e => { if(e.target.value) setDate(`${e.target.value}-01`); }}/></label><SearchCapsule label="搜尋日記" placeholder="搜尋標題或內文" value={search} onChange={setSearch}/><div className="diary-entry-list">{entries.length ? entries.map(row => <button key={row.id} className={`diary-entry ${row.date === date ? 'selected' : ''}`} onClick={() => setDate(str(row, 'date'))}><strong>{row.date}</strong><span>{row.title || str(row,'body').slice(0,24) || '心情紀錄'}</span><small>{row.mood || '日常片刻'}</small></button>) : <p className="subtle diary-no-entry">{search ? '找不到符合的日記' : '這個月還沒有日記。右邊就能開始寫。'}</p>}</div></aside><DiaryEditor key={date} date={date} row={state.tables.diary_entries.find(row => row.date === date)}/></div></>;
}
