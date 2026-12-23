import { GlassCard } from '../design/components';
import { useState } from 'react';
import { Plus, ArrowUpRight, CalendarCheck2, StickyNote, Wallet, NotebookPen, Dumbbell, Gamepad2, Trash2 } from 'lucide-react';
import { useData } from '../data/context';
import { Empty, ErrorNotice, SaveControls, PageHeading, useAsk } from '../components/common';
import { useAutoRecord } from '../components/useAutoRecord';
import { PlanSections } from './plans';
import {PlanningCalendar,CalendarEvents,ShoppingAgenda,addShoppingProgress} from '../tools/ExtraTools';
import { DateWeatherCard } from './DateWeatherCard';
import { stats, str, money, duration, type Row } from '../../shared/domain';
import type { Page } from '../app/App';
import {toolCatalog,type ToolId} from '../tools/catalog';
import {useTools} from '../tools/workspace';
import {PinnedImportantDays} from '../tools/ImportantDays';
export function MemoEditor({ id, row, onRemoveDraft }: { id: string; row?: Row; onRemoveDraft: () => void }) {
  const { saver, rowRef } = useAutoRecord('memos', id, { content: row ? str(row, 'content') : '' }, row), data = useData(), ask = useAsk(), [error, setError] = useState('');
  async function remove() { if (!await ask({ title: '刪除這則備忘？', message: '備忘內容將被移除。', confirm: '刪除', danger: true })) return; saver.dispose(); try { if (saver.running) await saver.running.catch(()=>undefined); if (rowRef.current) await data.remove('memos', rowRef.current); saver.discard(); onRemoveDraft(); } catch(e) { setError((e as Error).message); } finally { saver.disposed=false; } }
  return <div className="memo-card"><textarea aria-label="備忘內容" placeholder="隨手記下靈感、提醒，或一件小事…" value={saver.value.content} onChange={e => saver.schedule({ content: e.target.value })} autoFocus={!row}/><div className="memo-footer"><SaveControls saver={saver}/><button className="icon-button" aria-label="刪除備忘" onClick={() => void remove()}><Trash2/></button></div><ErrorNotice error={saver.error || error}/></div>;
}
export function Dashboard({today,navigate,onPlan,onExpense,enabled,onManage}:{today:string;navigate:(page:Page,date?:string)=>void;onPlan:(row?:Row,date?:string)=>void;onExpense:()=>void;enabled:ToolId[];onManage:()=>void}){
 const {state}=useData(),tools=useTools(),[drafts,setDrafts]=useState<string[]>([]),[calendarDate,setCalendarDate]=useState(today),daily=addShoppingProgress(stats(state.tables,today,today),tools.records,today,today);
 const rows=state.tables.plans.filter(r=>r.date===calendarDate),selectedDaily=addShoppingProgress(stats(state.tables,calendarDate,calendarDate),tools.records,calendarDate,calendarDate),memoIds=[...state.tables.memos.map(r=>r.id),...drafts.filter(id=>!state.tables.memos.some(r=>r.id===id))];
 const values:Partial<Record<ToolId,string>>={plans:daily.completed+' / '+daily.plans+' 項',expenses:money(daily.expense),diary:daily.diaryWritten?'已寫日記':'尚未寫日記',fitness:daily.workoutDays?'已完成打卡':'尚未打卡',games:duration(daily.gameMinutes),notes:state.tables.memos.length+' 則'};
 const pinnedDays=enabled.includes('countdown')?tools.records.filter(row=>row.tool==='countdown'&&row.fields.showOnHome===true):[];
 return <><div className={'home-date-weather-group'+(pinnedDays.length?' has-important-days':'')}><DateWeatherCard today={today}/><PinnedImportantDays rows={pinnedDays} today={today} onOpen={()=>navigate('countdown')}/></div><PageHeading title="首頁總覽" subtitle="今天，也照自己的步調。">{enabled.includes('expenses')&&<button onClick={onExpense}><Wallet/>記一筆開銷</button>}{enabled.includes('plans')&&<button className="primary" onClick={()=>onPlan(undefined,calendarDate)}><Plus/>新增計劃</button>}</PageHeading>
 <GlassCard className="welcome-banner home-welcome-compact"><div><span className="welcome-kicker">A LITTLE SPACE FOR YOUR EVERYDAY</span><h2>{state.settings.display_name?state.settings.display_name+'，':''}把日子，過成喜歡的樣子。</h2><p>整理工作，記錄生活。把注意力留給重要的事。</p></div></GlassCard>
 {enabled.includes('plans')&&<GlassCard className="panel home-planning-calendar"><div className="panel-head home-calendar-heading"><h2><CalendarCheck2/>今日規劃</h2><button type="button" className="text-button" onClick={()=>navigate('plans',calendarDate)}>查看全部 <ArrowUpRight/></button></div>
 <PlanningCalendar today={today} date={calendarDate} onDate={setCalendarDate}/>
 <div className="home-calendar-agenda"><div className="panel-head calendar-agenda-head"><div><h3>{calendarDate===today?'今天':calendarDate} 的計劃</h3><span className="subtle">{calendarDate===today?'今日':'當日'}完成進度 · {selectedDaily.completed} / {selectedDaily.plans} 項已完成</span></div><button type="button" className="text-button" onClick={()=>onPlan(undefined,calendarDate)}><Plus/>新增計劃</button></div>
 {rows.length?<PlanSections rows={rows} onEdit={row=>onPlan(row,calendarDate)} onAdd={()=>onPlan(undefined,calendarDate)}/>:<p className="subtle calendar-empty">這天還沒有待辦計劃。</p>}
 <ShoppingAgenda date={calendarDate} compact/><CalendarEvents today={today} date={calendarDate}/></div></GlassCard>}
 <div className="section-heading"><h2>我的工具</h2><button className="text-button" onClick={onManage}>管理工具 <ArrowUpRight/></button></div><div className="stat-grid summary-grid">{enabled.map(id=>{const t=toolCatalog.find(t=>t.id===id)!;const Icon=t.icon;return <GlassCard as="button" className="summary-card" key={id} onClick={()=>navigate(id,id==='plans'?calendarDate:undefined)}><div className="summary-top"><span className="summary-icon"><Icon/></span><ArrowUpRight/></div><div className="stat-label">{t.title}</div><div className="stat-value">{values[id]??(tools.records.filter(r=>r.tool===id).length+' 筆')}</div><p>{t.description}</p></GlassCard>;})}</div>{!enabled.length&&<GlassCard><Empty title="建立自己的工具空間" text="到工具管理選擇你需要的功能。" action="管理工具" onAction={onManage}/></GlassCard>}
 {enabled.includes('notes')&&<GlassCard className="panel memo-panel section-gap"><div className="panel-head"><div><h2><StickyNote/>快速備忘</h2><div className="panel-note">靈感與小事，隨手記在這裡。</div></div><button className="icon-button" aria-label="新增備忘" onClick={()=>setDrafts(v=>[...v,crypto.randomUUID()])}><Plus/></button></div>{memoIds.length?memoIds.map(id=><MemoEditor key={id} id={id} row={state.tables.memos.find(r=>r.id===id)} onRemoveDraft={()=>setDrafts(v=>v.filter(x=>x!==id))}/>):<Empty title="給思緒一個暫放的地方" text="備忘會一直保留，直到你將它刪除。" action="寫一則備忘" onAction={()=>setDrafts(v=>[...v,crypto.randomUUID()])}/>}</GlassCard>}</>;
}
