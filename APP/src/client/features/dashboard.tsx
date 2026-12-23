import { GlassCard } from '../design/components';
import { useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Plus, ArrowUpRight, CalendarCheck2, StickyNote, Wallet, NotebookPen, Dumbbell, Gamepad2, Trash2, Hourglass, Pencil, Search } from 'lucide-react';
import { useData } from '../data/context';
import { Empty, ErrorNotice, SaveControls, PageHeading, Modal, useAsk, useDrafts } from '../components/common';
import { useAutoRecord } from '../components/useAutoRecord';
import { PlanSections } from './plans';
import {PlanningCalendar,CalendarEvents,ShoppingAgenda,addShoppingProgress} from '../tools/ExtraTools';
import { DateWeatherCard } from './DateWeatherCard';
import { stats, str, money, duration, type Row } from '../../shared/domain';
import type { Page } from '../app/App';
import {toolCatalog,type ToolId} from '../tools/catalog';
import {fieldText,useTools,type ToolRecord} from '../tools/workspace';
import {ImportantDayHomeCard} from '../tools/ImportantDays';
import {AddHomeWidgetDialog,HomeWidgetEditBar,HomeWidgetGrid,useHomeWidgets,type HomeWidget,type AddWidgetOption,type WidgetSize,type WidgetGroup,type WidgetDrag} from './HomeWidgets';
import {useFocusTimer} from '../tools/FocusTimerProvider';
import {FloatingMemoButton,useFloatingMemoOpacity} from './FloatingMemoButton';

function FocusHomeWidget({wide,onOpen}:{wide:boolean;onOpen:()=>void}){
  const {clock,left,running,done,startPause,reset,error}=useFocusTimer();
  const {ready}=useTools();
  const parts=[Math.floor(left/60)%60,left%60];
  if(clock.durationSeconds>=3600)parts.unshift(Math.floor(left/3600));
  const display=parts.map(value=>String(value).padStart(2,'0')).join(':');
  const action=running?'暫停':left<clock.durationSeconds?'繼續':'開始';
  const title=clock.mode==='break'?'休息計時':'專注計時';
  const label=clock.durationSeconds===0?'設定時間':done?'再開始':action;
  return <GlassCard className="home-focus" style={{
    display:'flex',flexDirection:wide?'row':'column',flexWrap:wide?'wrap':'nowrap',alignItems:'center',justifyContent:'space-evenly',
    gap:'.35rem',padding:'.6rem',aspectRatio:wide?'2.17':'1.08',minHeight:'8rem',containerType:'inline-size'
  }}>
    <button type="button" onClick={onOpen} aria-label="開啟專注計時與設定" style={{
      display:'grid',justifyItems:'center',gap:'.25rem',background:'none',border:0,boxShadow:'none',
      color:'inherit',padding:0,minWidth:0,width:wide?'55%':'100%',height:'auto'
    }}>
      <span style={{display:'flex',alignItems:'center',gap:'.25rem',fontSize:'.85rem'}}>{title}<ArrowUpRight size={15}/></span>
      <strong role="timer" style={{fontVariantNumeric:'tabular-nums',fontSize:parts.length===3?
        (wide?'min(10cqi,2rem)':'min(18cqi,1.65rem)'):(wide?'min(15cqi,2.4rem)':'min(26cqi,2rem)'),lineHeight:1.15}}>{display}</strong>
    </button>
    <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:'.25rem'}}>
      <button type="button" className="primary" aria-label={label+title}
        disabled={!ready||(left<=0&&clock.durationSeconds>0)} onClick={clock.durationSeconds===0?onOpen:startPause}
        style={{minHeight:44,minWidth:44,padding:'0 .25rem',gap:'.2rem',fontSize:'.8rem'}}>
        {clock.durationSeconds>0&&(running?<Pause size={16}/>:<Play size={16}/>)}{label}
      </button>
      <button type="button" className="icon-button" aria-label={'重設'+title} onClick={reset}
        style={{width:44,height:44,padding:0}}><RotateCcw size={17}/></button>
    </div>
    {error&&<small role="alert" style={{width:'100%',overflowWrap:'anywhere'}}>{error}</small>}
  </GlassCard>;
}

export function MemoEditor({ id, row, onRemoveDraft }: { id: string; row?: Row; onRemoveDraft: () => void }) {
  const { saver, rowRef } = useAutoRecord('memos', id, { content: row ? str(row, 'content') : '' }, row), data = useData(), ask = useAsk(), [error, setError] = useState('');
  async function remove() { if (!await ask({ title: '刪除這則備忘？', message: '備忘內容將被移除。', confirm: '刪除', danger: true })) return; saver.dispose(); try { if (saver.running) await saver.running.catch(()=>undefined); if (rowRef.current) await data.remove('memos', rowRef.current); saver.discard(); onRemoveDraft(); } catch(e) { setError((e as Error).message); } finally { saver.disposed=false; } }
  return <div className="memo-card"><textarea aria-label="備忘內容" placeholder="隨手記下靈感、提醒，或一件小事…" value={saver.value.content} onChange={e => saver.schedule({ content: e.target.value })} autoFocus={!row}/><div className="memo-footer"><SaveControls saver={saver}/><button className="icon-button" aria-label="刪除備忘" onClick={() => void remove()}><Trash2/></button></div><ErrorNotice error={saver.error || error}/></div>;
}
/** The floating shortcut uses the same memo records and autosave editor as
 * the full notes page, but never navigates away from the dashboard. */
function HomeMemoPopup({rows,drafts,onAdd,onRemoveDraft,onClose,memoAppearance}:{rows:Row[];drafts:string[];onAdd:()=>void;onRemoveDraft:(id:string)=>void;onClose:()=>void;memoAppearance:ReturnType<typeof useFloatingMemoOpacity>}){
  const [query,setQuery]=useState(''),[focused,setFocused]=useState<string|null>(null);
  const saved=[...rows].sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id));
  const ids=[...drafts.filter(id=>!saved.some(row=>row.id===id)).reverse(),...saved.map(row=>row.id)];
  const needle=query.trim().toLocaleLowerCase();
  const matching=(id:string)=>{const row=saved.find(row=>row.id===id);return !needle||!row||focused===id||str(row,'content').toLocaleLowerCase().includes(needle);};
  function add(){setQuery('');onAdd();}
  return <Modal title="備忘錄" onClose={onClose}>
    <div className="modal-body home-memo-popup-body">
      <div className="home-memo-popup-tools">
        <button type="button" className="primary" onClick={add}><Plus/>新增備忘</button>
        <label className="search-capsule home-memo-popup-search"><Search/><input type="search" aria-label="搜尋備忘" placeholder="搜尋之前的備忘" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      </div>
      <label className="home-memo-opacity"><span>小球閒置不透明度 <strong>{memoAppearance.opacity}%</strong></span><input aria-label="小球閒置不透明度" aria-valuetext={memoAppearance.opacity+'%'} type="range" min={20} max={100} step={5} value={memoAppearance.opacity} onChange={event=>memoAppearance.change(Number(event.target.value))}/><small>操作時恢復 100%，停止操作 3 秒後淡化。</small></label>
      <ErrorNotice error={memoAppearance.error}/>
      <div className="home-memo-popup-count"><span>我的備忘</span><span>{ids.filter(matching).length} 則</span></div>
      <div className="home-memo-popup-list">
        {ids.map(id=>{const row=saved.find(item=>item.id===id);return <div className="home-memo-entry" key={id} hidden={!matching(id)} onFocusCapture={()=>setFocused(id)} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))setFocused(value=>value===id?null:value);}}>
          {row&&<time className="subtle home-memo-entry-time" dateTime={row.created_at}>{new Date(row.created_at).toLocaleString('zh-TW',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})}</time>}
          <MemoEditor id={id} row={row} onRemoveDraft={()=>onRemoveDraft(id)}/>
        </div>;})}
        {!ids.some(matching)&&<Empty title={query?'沒有符合的備忘':'尚無備忘'} text={query?'試試其他關鍵字。':undefined} action={query?undefined:'新增備忘'} onAction={add}/>}
      </div>
    </div>
    <div className="modal-actions home-memo-popup-actions"><button type="button" className="primary" onClick={onClose}>完成</button></div>
  </Modal>;
}

export function Dashboard({today,navigate,onPlan,onExpense,enabled,onManage}:{today:string;navigate:(page:Page,date?:string)=>void;onPlan:(row?:Row,date?:string)=>void;onExpense:()=>void;enabled:ToolId[];onManage:()=>void}){
 const {state}=useData(),tools=useTools(),draftGuard=useDrafts(),[drafts,setDrafts]=useState<string[]>([]),[calendarDate,setCalendarDate]=useState(today),daily=addShoppingProgress(stats(state.tables,today,today),tools.records,today,today);
 const memoAppearance=useFloatingMemoOpacity();
 const [memoOpen,setMemoOpen]=useState(false),[memoHeight,setMemoHeight]=useState(0);
 const memoPanelRef=useRef<HTMLDivElement>(null),memoTransition=useRef(false);
 const addMemo=()=>setDrafts(list=>[...list,crypto.randomUUID()]);
 const removeMemoDraft=(id:string)=>setDrafts(list=>list.filter(item=>item!==id));
 async function openMemo(){
   if(memoTransition.current||memoOpen)return;
   memoTransition.current=true;
   try{
     if(!await draftGuard.leave())return;
     setMemoHeight(memoPanelRef.current?.getBoundingClientRect().height??0);
     setMemoOpen(true);
   }finally{memoTransition.current=false;}
 }
 async function closeMemo(){
   if(memoTransition.current||!memoOpen)return;
   memoTransition.current=true;
   try{if(await draftGuard.leave()){setDrafts([]);setMemoOpen(false);}}
   finally{memoTransition.current=false;}
 }
 const rows=state.tables.plans.filter(r=>r.date===calendarDate),selectedDaily=addShoppingProgress(stats(state.tables,calendarDate,calendarDate),tools.records,calendarDate,calendarDate),memoIds=[...state.tables.memos.map(r=>r.id),...drafts.filter(id=>!state.tables.memos.some(r=>r.id===id))];
 const values:Partial<Record<ToolId,string>>={plans:daily.completed+' / '+daily.plans+' 項',expenses:money(daily.expense),diary:daily.diaryWritten?'已寫日記':'尚未寫日記',fitness:daily.workoutDays?'已完成打卡':'尚未打卡',games:duration(daily.gameMinutes),notes:state.tables.memos.length+' 則'};
 const widgets=useHomeWidgets(),[editing,setEditing]=useState(false),[adding,setAdding]=useState(false),[widgetBusy,setWidgetBusy]=useState(false),[widgetError,setWidgetError]=useState('');
 const [widgetDrag,setWidgetDrag]=useState<WidgetDrag|null>(null);
 const allDays=enabled.includes('countdown')?tools.records.filter(row=>row.tool==='countdown').sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id)):[];
 const pinnedDays=allDays.filter(row=>row.fields.showOnHome===true);
 const dayId=(row:ToolRecord)=>'day:'+row.id,toolId=(id:ToolId)=>'tool:'+id;
 async function pinDay(row:ToolRecord,show:boolean,size?:WidgetSize){
   if(widgetBusy)return;
   setWidgetBusy(true);setWidgetError('');
   try{await tools.save('countdown',{...row.fields,showOnHome:show},row);if(size)widgets.resize(dayId(row),size);if(show)setAdding(false);}
   catch(e){setWidgetError('無法更新重要日子的首頁顯示：'+(e as Error).message);}
   finally{setWidgetBusy(false);}
 }
 const dayItems:HomeWidget[]=pinnedDays.map(row=>({id:dayId(row),title:fieldText(row,'title'),size:widgets.size(dayId(row)),content:<ImportantDayHomeCard row={row} today={today} onOpen={()=>navigate('countdown')}/>,onRemove:()=>void pinDay(row,false),onResize:size=>widgets.resize(dayId(row),size)}));
 const toolItems:HomeWidget[]=enabled.filter(id=>!widgets.hidden(toolId(id))).map(id=>{
   const t=toolCatalog.find(t=>t.id===id)!,Icon=t.icon;
   return {id:toolId(id),title:t.title,size:widgets.size(toolId(id)),content:id==='focus'?<FocusHomeWidget wide={widgets.size(toolId(id))==='wide'} onOpen={()=>navigate('focus')}/>:<GlassCard as="button" className="summary-card" onClick={()=>navigate(id,id==='plans'?calendarDate:undefined)}><div className="summary-top"><span className="summary-icon"><Icon/></span><ArrowUpRight/></div><div className="stat-label">{t.title}</div><div className="stat-value">{values[id]??(tools.records.filter(r=>r.tool===id).length+' 筆')}</div><p>{t.description}</p></GlassCard>,onRemove:()=>widgets.hide(toolId(id)),onResize:size=>widgets.resize(toolId(id),size)};
 });
 const allWidgets=[...dayItems,...toolItems],topWidgets=widgets.ordered('top',allWidgets),bottomWidgets=widgets.ordered('bottom',allWidgets);
 const moveWidget=(from:string,group:WidgetGroup,to?:string)=>widgets.move(group,(group==='top'?topWidgets:bottomWidgets).map(item=>item.id),from,to);
 const addOptions:AddWidgetOption[]=[
   ...allDays.filter(row=>row.fields.showOnHome!==true).map(row=>({id:dayId(row),title:fieldText(row,'title'),description:fieldText(row,'date'),icon:<Hourglass/>,onAdd:(size:WidgetSize)=>pinDay(row,true,size)})),
   ...tools.layout.filter(item=>!item.enabled||widgets.hidden(toolId(item.id))).map(item=>{const id=item.id,t=toolCatalog.find(t=>t.id===id)!,Icon=t.icon;return {id:toolId(id),title:t.title,description:item.enabled?t.description:'加入後將同時啟用此工具 · '+t.description,icon:<Icon/>,onAdd:(size:WidgetSize)=>{if(!item.enabled)tools.changeLayout(tools.layout.map(option=>option.id===id?{...option,enabled:true}:option));widgets.show(toolId(id),size);setAdding(false);}};})
 ];
 const beginEdit=()=>{setEditing(true);setWidgetError('');};
 return <><div className={'home-date-weather-group'+(topWidgets.length||editing?' has-important-days':'')}><DateWeatherCard today={today}/>{editing&&<h2 className="home-widget-zone-title">上方小工具</h2>}<HomeWidgetGrid items={topWidgets} label="首頁上方小工具" group="top" editing={editing} onEdit={beginEdit} onMove={moveWidget} drag={widgetDrag} onDragChange={setWidgetDrag} busy={widgetBusy}/></div><PageHeading title="首頁總覽" subtitle="今天，也照自己的步調。">{enabled.includes('expenses')&&<button onClick={onExpense}><Wallet/>記一筆開銷</button>}{enabled.includes('plans')&&<button className="primary" onClick={()=>onPlan(undefined,calendarDate)}><Plus/>新增計劃</button>}<button className="home-edit-trigger" type="button" onClick={()=>editing?setEditing(false):beginEdit()}><Pencil/>{editing?'完成編輯':'編輯首頁'}</button></PageHeading>
 <ErrorNotice error={widgets.error||widgetError}/>
 <GlassCard className="welcome-banner home-welcome-compact"><div><span className="welcome-kicker">A LITTLE SPACE FOR YOUR EVERYDAY</span><h2>{state.settings.display_name?state.settings.display_name+'，':''}把日子，過成喜歡的樣子。</h2><p>整理工作，記錄生活。把注意力留給重要的事。</p></div></GlassCard>
 {enabled.includes('plans')&&<GlassCard className="panel home-planning-calendar"><div className="panel-head home-calendar-heading"><h2><CalendarCheck2/>今日規劃</h2><button type="button" className="text-button" onClick={()=>navigate('plans',calendarDate)}>查看全部 <ArrowUpRight/></button></div>
 <PlanningCalendar today={today} date={calendarDate} onDate={setCalendarDate}/>
 <div className="home-calendar-agenda"><div className="panel-head calendar-agenda-head"><div><h3>{calendarDate===today?'今天':calendarDate} 的計劃</h3><span className="subtle">{calendarDate===today?'今日':'當日'}完成進度 · {selectedDaily.completed} / {selectedDaily.plans} 項已完成</span></div><button type="button" className="text-button" onClick={()=>onPlan(undefined,calendarDate)}><Plus/>新增計劃</button></div>
 {rows.length?<PlanSections rows={rows} onEdit={row=>onPlan(row,calendarDate)} onAdd={()=>onPlan(undefined,calendarDate)}/>:<p className="subtle calendar-empty">這天還沒有待辦計劃。</p>}
 <ShoppingAgenda date={calendarDate} compact/><CalendarEvents today={today} date={calendarDate}/></div></GlassCard>}
 <div className="section-heading"><h2>我的工具</h2><button className="text-button" onClick={onManage}>管理工具 <ArrowUpRight/></button></div>
 <HomeWidgetGrid items={bottomWidgets} label="首頁下方小工具" group="bottom" editing={editing} onEdit={beginEdit} onMove={moveWidget} drag={widgetDrag} onDragChange={setWidgetDrag} busy={widgetBusy}/>
 {!allWidgets.length&&!editing&&<GlassCard><Empty title="建立自己的工具空間" text="新增想放在首頁的小工具，不會影響其他頁面。" action="新增小工具" onAction={()=>{beginEdit();setAdding(true);}}/></GlassCard>}
  {enabled.includes('notes')&&<div className="home-quick-memo-holder" ref={memoPanelRef} style={memoOpen&&memoHeight?{minHeight:memoHeight}:undefined}><GlassCard className="panel memo-panel section-gap"><div className="panel-head"><div><h2><StickyNote/>快速備忘</h2><div className="panel-note">靈感與小事，隨手記在這裡。</div></div><button className="icon-button" aria-label="新增備忘" onClick={addMemo}><Plus/></button></div>{!memoOpen&&(memoIds.length?memoIds.map(id=><MemoEditor key={id} id={id} row={state.tables.memos.find(r=>r.id===id)} onRemoveDraft={()=>removeMemoDraft(id)}/>):<Empty title="給思緒一個暫放的地方" text="備忘會一直保留，直到你將它刪除。" action="寫一則備忘" onAction={addMemo}/>)}</GlassCard></div>}
 {enabled.includes('notes')&&<FloatingMemoButton onOpen={()=>void openMemo()} opacity={memoAppearance.opacity} open={memoOpen}/>}
 {enabled.includes('notes')&&memoOpen&&<HomeMemoPopup rows={state.tables.memos} drafts={drafts} onAdd={addMemo} onRemoveDraft={removeMemoDraft} onClose={()=>void closeMemo()} memoAppearance={memoAppearance}/>}
 {editing&&<HomeWidgetEditBar onAdd={()=>setAdding(true)} onDone={()=>{setAdding(false);setWidgetDrag(null);setEditing(false);}}/>}{adding&&<AddHomeWidgetDialog options={addOptions} onClose={()=>setAdding(false)} busy={widgetBusy} error={widgetError} onManage={()=>{setAdding(false);onManage();}} onDays={enabled.includes('countdown')?()=>{setAdding(false);navigate('countdown');}:undefined}/>}</>;
}
