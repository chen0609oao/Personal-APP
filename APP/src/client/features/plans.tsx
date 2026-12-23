import { GlassCard, RangeBar } from '../design/components';
import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, CalendarCheck2, ArrowRight, Clock3, ListChecks, ShoppingCart, CalendarDays, Check } from 'lucide-react';
import { useData } from '../data/context';
import { Empty, ErrorNotice, PageHeading, useAsk } from '../components/common';
import { rowPayload } from '../components/RecordForm';
import {PlanningCalendar,CalendarEvents,ShoppingAgenda,addShoppingProgress} from '../tools/ExtraTools';
import {useTools,fieldText,type ToolRecord} from '../tools/workspace';
import { str, stats, type Row } from '../../shared/domain';
export function PlanList({ rows, onEdit }: { rows: Row[]; onEdit: (row: Row) => void }) {
  const data = useData(), ask = useAsk(), [error, setError] = useState('');
  async function toggle(row: Row) { try { await data.save('plans', { ...rowPayload('plans', row), completed: row.completed ? 0 : 1 }, row); setError(''); } catch (e) { setError((e as Error).message); } }
  async function remove(row: Row) { if (!await ask({ title: '刪除這筆計劃？', message: `「${row.title}」將被刪除。`, confirm: '刪除', danger: true })) return; try { await data.remove('plans', row); } catch (e) { setError((e as Error).message); } }
  return <><ErrorNotice error={error}/>{rows.map(row => <article className={`list-row plan-row ${row.completed ? 'completed' : ''}`} key={row.id} data-testid="plan-row"><input className="plan-check" type="checkbox" aria-label={`${row.completed ? '取消完成' : '完成'} ${row.title}`} checked={Boolean(row.completed)} onChange={() => void toggle(row)}/><div className="row-main"><button className="plan-title" onClick={() => onEdit(row)}>{row.title}</button>{str(row, 'note') && <div className="row-sub">{row.note}</div>}</div>{row.priority === '重要' && <span className="tag important">重要</span>}{str(row, 'planned_time') && <span className="time-label"><Clock3/>{row.planned_time}</span>}<div className="row-actions"><button className="icon-button" aria-label={`編輯 ${row.title}`} onClick={() => onEdit(row)}><Pencil/></button><button className="icon-button" aria-label={`刪除 ${row.title}`} onClick={() => void remove(row)}><Trash2/></button></div></article>)}</>;
}
export function PlanSections({ rows, onEdit, onAdd }: { rows: Row[]; onEdit: (row: Row) => void; onAdd: () => void }) {
  const pending = rows.filter(r => !r.completed).sort((a,b) => str(a, 'planned_time').localeCompare(str(b, 'planned_time'))), done = rows.filter(r => r.completed), timed = pending.filter(r => r.planned_time), untimed = pending.filter(r => !r.planned_time);
  return <>{!rows.length ? <Empty title="今天，從一件小事開始" text="寫下想完成的事，替今天留一個方向。" action="新增第一筆計劃" onAction={onAdd}/> : <>{timed.length > 0 && <PlanList rows={timed} onEdit={onEdit}/ >}{untimed.length > 0 && <><div className="list-section-label">未設定時間</div><PlanList rows={untimed} onEdit={onEdit}/></>}{done.length > 0 && <details className="completed-section"><summary>已完成 <span>{done.length}</span></summary><PlanList rows={done} onEdit={onEdit}/></details>}{!pending.length && <p className="all-done">一般待辦計劃已全部完成。</p>}</>}</>;
}
const planSections = [
  { id:'plans', label:'今日計畫', icon:ListChecks },
  { id:'shopping', label:'購物清單', icon:ShoppingCart },
  { id:'events', label:'行程與約會', icon:CalendarDays },
] as const;
export type PlanSection = typeof planSections[number]['id'];
export type PlanVisibility = Record<PlanSection,boolean>;
const viewPreferenceKey='personal-life-planning-sections';
function initialPlanVisibility():PlanVisibility{
  const defaults={plans:true,shopping:true,events:true};
  try{
    const saved=JSON.parse(localStorage.getItem(viewPreferenceKey)||'null');
    if(!saved||typeof saved!=='object')return defaults;
    return {plans:saved.plans!==false,shopping:saved.shopping!==false,events:saved.events!==false};
  }catch{return defaults;}
}
export function usePlanVisibility(){
  const [visibility,setVisibility]=useState<PlanVisibility>(initialPlanVisibility);
  useEffect(()=>{
    try{localStorage.setItem(viewPreferenceKey,JSON.stringify(visibility));}catch{/* Private browsing can restrict storage. */}
  },[visibility]);
  useEffect(()=>{
    const onStorage=(event:StorageEvent)=>{if(event.key===viewPreferenceKey)setVisibility(initialPlanVisibility());};
    window.addEventListener('storage',onStorage);
    return ()=>window.removeEventListener('storage',onStorage);
  },[]);
  return {visibility,toggleVisibility:(id:PlanSection)=>setVisibility(value=>({...value,[id]:!value[id]}))};
}
export function visiblePlanningProgress(base:ReturnType<typeof stats>,records:ToolRecord[],start:string,end:string,visibility:PlanVisibility){
  const visibleBase=visibility.plans?base:{...base,plans:0,completed:0,completion:null};
  return visibility.shopping?addShoppingProgress(visibleBase,records,start,end):visibleBase;
}
export function PlansPage({ date, setDate, onForm, today, visibility, toggleVisibility }: { date: string; setDate: (date: string) => void; onForm: (row?: Row) => void; today: string; visibility:PlanVisibility; toggleVisibility:(id:PlanSection)=>void }) {
  const { state, save } = useData(), tools=useTools(), [overdue, setOverdue] = useState(false), [error, setError] = useState('');
  const rows = state.tables.plans.filter(r => r.date === date);
  const summary=visiblePlanningProgress(stats(state.tables,date,date),tools.records,date,date,visibility);
  const past = visibility.plans?state.tables.plans.filter(r => str(r, 'date') < today && !r.completed):[];
  const pastShopping=visibility.shopping?tools.records.filter(r=>r.tool==='shopping'&&fieldText(r,'date')&&fieldText(r,'date')<today&&!r.fields.done):[];
  const showProgress=visibility.plans||visibility.shopping,showSections=showProgress||visibility.events;
  async function movePurchase(row:ToolRecord){try{await tools.save('shopping',{...row.fields,date:today},row);setError('');}catch(e){setError((e as Error).message);}}
  async function move(row: Row) { try { await save('plans', { ...rowPayload('plans', row), date: today }, row); } catch(e) { setError((e as Error).message); } }
  const toggleOverdue=<button className="text-button" aria-expanded={overdue&&showProgress} onClick={() => setOverdue(v=>!v)}>過去未完成（{past.length+pastShopping.length}）</button>;
  return <>
    <PageHeading title="今日規劃" subtitle="行程、待辦與購物清單，安排在同一個地方。">{visibility.plans&&<button className="primary" onClick={() => onForm()}><Plus/>新增計劃</button>}</PageHeading>
    <GlassCard className="panel planning-calendar-card">
      <PlanningCalendar today={today} date={date} onDate={setDate}/>
      <div className="planning-visibility">
        <div className="planning-visibility-label">顯示內容</div>
        <div className="planning-visibility-options" role="group" aria-label="今日規劃顯示內容">
          {planSections.map(({id,label,icon:Icon})=><button type="button" key={id} aria-pressed={visibility[id]} aria-controls={'planning-section-'+id} className="planning-visibility-option" onClick={()=>toggleVisibility(id)}>
            <Icon aria-hidden="true" size={19}/><span>{label}</span><span className="planning-visibility-check" aria-hidden="true">{visibility[id]&&<Check size={13}/>}</span>
          </button>)}
        </div>
      </div>
    </GlassCard>
    {showProgress&&<GlassCard className="planning-banner section-gap"><span><CalendarCheck2/>當日進度</span><strong>{summary.completed}<small> / {summary.plans} 項已完成</small></strong><RangeBar min={0} max={100} low={0} high={summary.completion || 0} current={summary.completion ?? undefined} label={`當日完成率 ${summary.completion ?? 0}%`}/><span>{summary.completion === null ? '尚無計劃' : `${summary.completion}%`}</span></GlassCard>}
    <div className="planning-sections-wrap" hidden={!showSections}>
      <GlassCard className="panel section-gap planning-content-sections">
        <section id="planning-section-plans" hidden={!visibility.plans}>
          <div className="panel-head"><h2>待辦與已完成</h2>{toggleOverdue}</div>
          {rows.length?<PlanSections rows={rows} onEdit={row => onForm(row)} onAdd={() => onForm()}/>:<p className="subtle calendar-empty">這天還沒有一般待辦計劃。</p>}
        </section>
        {!visibility.plans&&visibility.shopping&&<div className="planning-only-shopping-overdue">{toggleOverdue}</div>}
        <section id="planning-section-shopping" hidden={!visibility.shopping}><ShoppingAgenda date={date}/></section>
        <section id="planning-section-events" hidden={!visibility.events}><CalendarEvents today={today} date={date}/></section>
      </GlassCard>
    </div>
    {overdue&&showProgress&&<GlassCard className="panel section-gap">
      <div className="panel-head"><h2>過去未完成</h2><span className="subtle">由你決定是否移到今天</span></div><ErrorNotice error={error}/>
      {past.length||pastShopping.length ? <>{past.map(row => <div className="list-row" key={row.id}><div className="row-main"><button className="plan-title" onClick={() => onForm(row)}>{row.title}</button><div className="row-sub">{row.date}</div></div><button onClick={() => void move(row)}>移到今天 <ArrowRight/></button></div>)}{pastShopping.map(row=><div className="list-row" key={row.id}><div className="row-main"><span>{fieldText(row,'title')}</span><div className="row-sub">購物 · {fieldText(row,'date')}{fieldText(row,'time')?' '+fieldText(row,'time'):''}</div></div><button onClick={()=>void movePurchase(row)}>移到今天 <ArrowRight/></button></div>)}</> : <Empty title="沒有過去未完成的計劃"/>}
    </GlassCard>}
  </>;
}
