import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2, Check, Circle, Search, CalendarDays, ChevronLeft, ChevronRight, ArrowUpRight, Camera, ShoppingCart, Wallet } from 'lucide-react';
import { GlassCard } from '../design/components';
import {SwipeSegments} from '../design/SwipeSegments';
import { PageHeading, Empty, Modal, ErrorNotice, useAsk, DateNav, FormInput } from '../components/common';
import { useData } from '../data/context';
import { categories, localDate, money, num, parseDecimal, schemas, shiftDate, str, type Row } from '../../shared/domain';
import { toolCatalog, type RecordTool } from './catalog';
import { type ToolRecord, type Value, fieldText, fieldNumber, fieldChecks, useTools } from './workspace';
import {ImportantDayReadout,importantDayDisplay} from './ImportantDays';

type Field={key:string;label:string;type?:'text'|'date'|'time'|'number'|'textarea'|'select'|'checkbox'|'photo';required?:boolean;min?:number;max?:number;step?:number;options?:string[];initial?:Value;placeholder?:string};
type Config={title:string;subtitle:string;singular:string;fields:Field[]};
const title=(label:string):Field=>({key:'title',label,required:true});
const date=(label='日期',key='date',required=true):Field=>({key,label,type:'date',required});
const note=(label='備註'):Field=>({key:'note',label,type:'textarea'});
const number=(key:string,label:string,required=true,min=0,step=1):Field=>({key,label,type:'number',min,step,required});
const choice=(key:string,label:string,options:string[]):Field=>({key,label,type:'select',options,initial:options[0]});
const bookCategories=['未分類','小說','輕小說','漫畫','文學','哲學','心理學','自我成長','歷史人文','商業理財','科學科技','語言學習','傳記','藝術設計','生活休閒','教科書／專業書籍','其他'];
const bookCategory=(row:ToolRecord)=>fieldText(row,'category').trim()||'未分類';
export const recordsConfig:Record<Exclude<RecordTool,'focus'>,Config>={
  calendar:{title:'行事曆',subtitle:'把重要的時間留下來。',singular:'行程',fields:[title('行程名稱'),date(),{key:'time',label:'開始時間',type:'time'},{key:'location',label:'地點'},note()]},
  habits:{title:'習慣養成',subtitle:'每天一小步，累積成自己的節奏。',singular:'習慣',fields:[title('習慣名稱'),date('開始日期'),note('想養成這個習慣的原因')]},
  goals:{title:'目標管理',subtitle:'把想完成的事，拆成看得見的進度。',singular:'目標',fields:[title('目標名稱'),number('target','目標數量',true,1,.01),number('current','目前進度',true,0,.01),{key:'unit',label:'單位',placeholder:'例如次、頁、公里',initial:'次'},date('目標期限','date',false),note()]},
  reading:{title:'閱讀紀錄',subtitle:'把讀過的書與想讀的書整理在一起。',singular:'書籍',fields:[title('書名'),{key:'author',label:'作者'},number('total','總頁數',false,1),number('current','已讀頁數',true),choice('status','閱讀狀態',['想讀','閱讀中','已讀完']),choice('category','書籍種類',bookCategories),note('心得或摘記')]},
  sleep:{title:'睡眠紀錄',subtitle:'記下休息的時間與自己的感受。',singular:'睡眠紀錄',fields:[date('入睡日期'),{key:'bedtime',label:'入睡時間',type:'time',required:true,initial:'23:00'},{key:'wake',label:'起床時間',type:'time',required:true,initial:'07:00'},choice('quality','睡眠感受',['普通','良好','很好','不佳']),note()]},
  shopping:{title:'購物清單',subtitle:'把需要買的東西記下來。',singular:'物品',fields:[title('物品名稱'),number('quantity','數量',true,1),choice('category','分類',['日用品','食品','文具','衣物','電子用品','其他']),date('預計購買日期','date',false),{key:'time',label:'預計購買時間（選填）',type:'time'},note()]},
  countdown:{title:'重要日子',subtitle:'倒數值得期待的日子，也記得已經走過的時間。',singular:'重要日子',fields:[title('名稱'),date('重要日期'),choice('displayMode','天數顯示方式',['自動','倒數計時','已經過多久']),{key:'annual',label:'每年重複（生日、紀念日）',type:'checkbox'},{key:'showOnHome',label:'顯示在首頁',type:'checkbox'},note()]},
  album:{title:'生活相簿',subtitle:'把想留下的記憶收進相簿。',singular:'照片',fields:[title('照片名稱'),date(),{key:'image',label:'選擇照片',type:'photo',required:true},note('照片故事')]},
  travel:{title:'旅行紀錄',subtitle:'收藏走過的地方與沿途的故事。',singular:'旅行',fields:[title('旅行名稱'),{key:'location',label:'旅遊地點',required:true},date('出發日期'),date('結束日期','end',false),choice('status','旅行狀態',['計劃中','旅行中','已完成']),note('行程或旅遊心得')]},
  savings:{title:'存錢計畫',subtitle:'一步一步，接近想達成的儲蓄目標。',singular:'存錢計畫',fields:[title('計畫名稱'),number('target','目標金額（NT$）',true,.01,.01),number('current','目前累積金額（NT$）',true,0,.01),date('目標期限','date',false),note()]}
};

type Editable=Exclude<RecordTool,'focus'>;
function initialFields(config:Config,today:string,row?:ToolRecord):Record<string,Value>{
  const values:Record<string,Value>={...row?.fields};
  for(const f of config.fields){if(values[f.key]!==undefined)continue;values[f.key]=f.initial??(f.type==='date'&&f.required?today:f.type==='checkbox'?false:f.key==='quantity'?1:f.key==='current'?0:'');}
  if(config===recordsConfig.reading&&!String(values.category??'').trim())values.category='未分類';
  return values;
}
async function photoData(file:File):Promise<string>{
  if(!file.type.startsWith('image/'))throw Error('請選擇圖片檔案。');
  if(file.size>30*1024*1024)throw Error('照片請小於 30 MB。');
  const url=URL.createObjectURL(file);
  try{const img=new Image();img.src=url;await (img.decode?img.decode():new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error('無法讀取圖片'));}));
    const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));const c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*scale);c.height=Math.round(img.naturalHeight*scale);const ctx=c.getContext('2d');if(!ctx)throw Error('無法處理圖片');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.84);
  }finally{URL.revokeObjectURL(url);}
}
function RecordEditor({tool,editing,today,onClose}:{tool:Editable;editing?:ToolRecord;today:string;onClose:()=>void}){
  const config=recordsConfig[tool],tools=useTools(),[fields,setFields]=useState(()=>initialFields(config,today,editing)),[error,setError]=useState(''),[busy,setBusy]=useState(false),[photoBusy,setPhotoBusy]=useState(false),[scheduled,setScheduled]=useState(Boolean(editing?.fields.date));
  function change(key:string,value:Value){setFields(prev=>({...prev,[key]:value}));}
  async function submit(event:FormEvent){event.preventDefault();setError('');setBusy(true);try{
    const result={...fields};
    for(const f of config.fields){
      const v=result[f.key];if(f.required&&(v===''||v===undefined||typeof v==='string'&&!v.trim()))throw Error('請填寫'+f.label);
      if(f.type==='number'&&v!==''){const n=Number(v);if(!Number.isFinite(n)||n<(f.min??0)||n>(f.max??100000000000))throw Error(f.label+'數值不正確');result[f.key]=n;}
      if(typeof v==='string'&&f.type!=='photo')result[f.key]=v.trim();
    }
    if(tool==='travel'&&result.end&&String(result.end)<String(result.date))throw Error('結束日期不可早於出發日期。');
    if(tool==='calendar'&&result.date==='')throw Error('請填寫行程日期。');
    if(tool==='reading'&&result.total!==''&&Number(result.current)>Number(result.total))throw Error('已讀頁數不可超過總頁數。');
    if(tool==='habits'&&!Array.isArray(result.checks))result.checks=[];
    if(tool==='shopping'){
      if(scheduled&&!result.date)throw Error('請選擇預計購買日期，或取消安排購買時間。');
      if(!scheduled){result.date='';result.time='';}
      if(typeof result.done!=='boolean')result.done=false;
    }
    await tools.save(tool,result,editing);onClose();
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function selectPhoto(file?:File){if(!file)return;setPhotoBusy(true);setError('');try{change('image',await photoData(file));}catch(e){setError('無法處理照片，請嘗試 JPG 或 PNG。'+(e as Error).message);}finally{setPhotoBusy(false);}}
  return <Modal title={(editing?'編輯':'新增')+config.singular} onClose={()=>{if(!busy&&!photoBusy)onClose();}}><form className="extra-record-form" onSubmit={e=>void submit(e)}><div className="modal-body tool-editor-fields"><ErrorNotice error={error}/>{config.fields.map(f=>{
    const v=fields[f.key]??'';
    if(tool==='shopping'&&(f.key==='date'||f.key==='time')){
      if(f.key==='date')return <div className="shopping-schedule-fields" key={f.key}><label className="tool-checkbox-field"><input type="checkbox" checked={scheduled} onChange={event=>{const checked=event.target.checked;setScheduled(checked);setFields(prev=>({...prev,date:checked?(prev.date||today):'',time:checked?prev.time||'':''}));}}/>安排購買日期與時間</label>{scheduled&&<label className="field">預計購買日期 *<FormInput type="date" aria-label="預計購買日期" required min="1900-01-01" max="2200-12-31" value={String(v)} onChange={event=>change('date',event.target.value)}/></label>}</div>;
      if(!scheduled)return null;
    }
    if(f.type==='checkbox')return <label key={f.key} className="tool-checkbox-field"><input type="checkbox" checked={Boolean(v)} onChange={e=>change(f.key,e.target.checked)}/>{f.label}</label>;
    if(f.type==='photo')return <label className="field" key={f.key}>{f.label}{typeof v==='string'&&v.startsWith('data:image/')&&<img className="tool-photo-preview" src={v} alt="照片預覽"/>}<input type="file" accept="image/*" aria-label={f.label} onChange={e=>void selectPhoto(e.target.files?.[0])}/><small className="subtle">{photoBusy?'正在處理照片…':'照片會縮至最長邊 1600 像素，只儲存於此裝置。'}</small></label>;
    return <label className="field" key={f.key}>{f.label}{f.required?' *':''}{f.type==='textarea'?<textarea rows={4} maxLength={20000} value={String(v)} required={f.required} onChange={e=>change(f.key,e.target.value)}/>:f.type==='select'?<select value={String(v)} onChange={e=>change(f.key,e.target.value)}>{[...new Set([...(f.options??[]),...(f.key==='category'&&tool==='reading'&&v?[String(v)]:[])])].map(option=><option key={option}>{option}</option>)}</select>:<FormInput type={f.type??'text'} aria-label={f.label} required={f.required} min={f.type==='date'?'1900-01-01':f.min} max={f.type==='date'?'2200-12-31':f.max} step={f.step} placeholder={f.placeholder} value={String(v)} maxLength={f.type==='text'||!f.type?200:undefined} onChange={e=>change(f.key,e.target.value)}/>}</label>;
  })}</div><div className="modal-actions"><button type="button" disabled={busy||photoBusy} onClick={onClose}>取消</button><button type="submit" className="primary" disabled={busy||photoBusy}>{busy?'儲存中…':'儲存'}</button></div></form></Modal>;
}

function sleepMinutes(row:ToolRecord){const time=(s:string)=>{const [h,m]=s.split(':').map(Number);return h*60+m;};const start=time(fieldText(row,'bedtime')),end=time(fieldText(row,'wake'));return (end-start+1440)%1440;}
const fmtMoney=(x:number)=>'NT$'+x.toLocaleString('zh-TW',{maximumFractionDigits:2});
function streak(row:ToolRecord,today:string){const dates=new Set(fieldChecks(row,'checks'));let cursor=dates.has(today)?today:shiftDate(today,-1),n=0;while(dates.has(cursor)&&n<10000){n++;cursor=shiftDate(cursor,-1);}return n;}
function Progress({current,target,label}:{current:number;target:number;label:string}){const ratio=target>0?Math.max(0,Math.min(100,current/target*100)):0;return <div className="tool-progress"><div className="tool-progress-label"><span>{label}</span><strong>{Math.round(ratio)}%</strong></div><div className="tool-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio)}><i style={{width:ratio+'%'}}/></div></div>;}
function RowDetails({tool,row,today}:{tool:Editable;row:ToolRecord;today:string}){
  const target=fieldNumber(row,'target'),current=fieldNumber(row,'current');
  switch(tool){
    case 'calendar':return <p className="subtle">{[fieldText(row,'date'),fieldText(row,'time'),fieldText(row,'location')].filter(Boolean).join(' · ')}</p>;
    case 'habits':return <div className="habit-detail"><p className="subtle">連續 {streak(row,today)} 天 · 累積 {fieldChecks(row,'checks').length} 天</p><div className="habit-week">{Array.from({length:7},(_,i)=>{const d=shiftDate(today,i-6),done=fieldChecks(row,'checks').includes(d);return <span key={d} title={d} className={done?'habit-day checked':'habit-day'}><small>{d.slice(5).replace('-','/')}</small>{done?<Check/>:<Circle/>}</span>;})}</div></div>;
    case 'goals':return <><p className="subtle">{fieldText(row,'date')?'期限 '+fieldText(row,'date'):''}</p><Progress current={current} target={target} label={current+' / '+target+' '+fieldText(row,'unit')}/></>;
    case 'reading':return <><p className="subtle">{[fieldText(row,'author'),fieldText(row,'status'),bookCategory(row)].filter(Boolean).join(' · ')}</p>{fieldNumber(row,'total')>0?<Progress current={current} target={fieldNumber(row,'total')} label={current+' / '+fieldNumber(row,'total')+' 頁'}/>:<p>{current} 頁已讀</p>}</>;
    case 'sleep':{const minutes=sleepMinutes(row);return <><p className="subtle">{fieldText(row,'date')} · {fieldText(row,'bedtime')} — {fieldText(row,'wake')} · {fieldText(row,'quality')}</p><strong className="tool-large-number">{Math.floor(minutes/60)} 小時 {minutes%60} 分鐘</strong></>;}
    case 'shopping':return <p className="subtle">{fieldText(row,'category')} · {fieldNumber(row,'quantity')} 件 · {row.fields.done?'已購買':'待購買'}</p>;
    case 'countdown':return <ImportantDayReadout row={row} today={today}/>;
    case 'album':return <p className="subtle">{fieldText(row,'date')}</p>;
    case 'travel':return <p className="subtle">{[fieldText(row,'location'),fieldText(row,'date')+(fieldText(row,'end')?' — '+fieldText(row,'end'):''),fieldText(row,'status')].filter(Boolean).join(' · ')}</p>;
    case 'savings':return <><p className="subtle">{fieldText(row,'date')?'期限 '+fieldText(row,'date'):''}</p><Progress current={current} target={target} label={fmtMoney(current)+' / '+fmtMoney(target)}/></>;
  }
}
export function ExtraRecordsPage({tool,today}:{tool:Editable;today:string}){
  const tools=useTools(),ask=useAsk(),config=recordsConfig[tool];
  const [editor,setEditor]=useState<ToolRecord|'new'|null>(null),[query,setQuery]=useState(''),[error,setError]=useState(''),[filter,setFilter]=useState('全部'),[categoryFilter,setCategoryFilter]=useState('全部'),[habitDate,setHabitDate]=useState(today),[pendingPins,setPendingPins]=useState<string[]>([]);
  const pinLocks=useRef(new Set<string>());
  let rows=tools.records.filter(row=>row.tool===tool);
  const total=rows.length;
  const availableBookCategories=tool==='reading'?[...new Set([...bookCategories,...rows.map(bookCategory)])]:bookCategories;
  if(tool==='shopping'&&filter!=='全部')rows=rows.filter(row=>Boolean(row.fields.done)===(filter==='已購買'));
  if(tool==='reading'&&filter!=='全部')rows=rows.filter(row=>row.fields.status===filter);
  if(tool==='reading'&&categoryFilter!=='全部')rows=rows.filter(row=>bookCategory(row)===categoryFilter);
  if(query.trim())rows=rows.filter(r=>(tool==='reading'&&bookCategory(r).toLowerCase().includes(query.toLowerCase().trim()))||Object.entries(r.fields).filter(([key,v])=>key!=='image'&&typeof v==='string').some(([,v])=>String(v).toLowerCase().includes(query.toLowerCase().trim())));
  const hasFilters=Boolean(query.trim())||filter!=='全部'||(tool==='reading'&&categoryFilter!=='全部');
  if(tool==='countdown')rows.sort((a,b)=>Math.abs(importantDayDisplay(a,today)?.distance??Infinity)-Math.abs(importantDayDisplay(b,today)?.distance??Infinity));
  else if(tool==='sleep'||tool==='travel')rows.sort((a,b)=>fieldText(b,'date').localeCompare(fieldText(a,'date')));
  async function toggleHomePin(row:ToolRecord){
    if(pinLocks.current.has(row.id))return;pinLocks.current.add(row.id);setPendingPins(prev=>[...prev,row.id]);setError('');
    try{await tools.save('countdown',{...row.fields,showOnHome:!row.fields.showOnHome},row);}
    catch(e){setError('首頁顯示設定未儲存：'+(e as Error).message);}
    finally{pinLocks.current.delete(row.id);setPendingPins(prev=>prev.filter(id=>id!==row.id));}
  }
  async function remove(row:ToolRecord){if(!await ask({title:'刪除這筆'+config.singular+'？',message:'這筆紀錄將被移除。',confirm:'刪除',danger:true}))return;try{await tools.remove(row.id);}catch(e){setError((e as Error).message);}}
  async function toggle(row:ToolRecord){try{if(tool==='shopping')await tools.save(tool,{...row.fields,done:!row.fields.done},row);if(tool==='habits'){if(habitDate<fieldText(row,'date')||habitDate>today)return;const checks=fieldChecks(row,'checks');await tools.save(tool,{...row.fields,checks:checks.includes(habitDate)?checks.filter(d=>d!==habitDate):[...checks,habitDate]},row);}}catch(e){setError((e as Error).message);}}
  return <><PageHeading title={config.title} subtitle={config.subtitle}><button className="primary" disabled={!tools.ready} onClick={()=>setEditor('new')}><Plus/>新增{config.singular}</button></PageHeading><ErrorNotice error={error||tools.error}/>{tool==='habits'&&<div className="extra-date-center"><DateNav value={habitDate} onChange={setHabitDate}/></div>}{tool==='sleep'&&total>0&&<GlassCard className="tool-summary"><span className="stat-label">平均紀錄時長</span><div className="tool-large-number">{(tools.records.filter(r=>r.tool==='sleep').reduce((sum,r)=>sum+sleepMinutes(r),0)/total/60).toFixed(1)} 小時</div><span className="subtle">依目前所有睡眠紀錄計算</span></GlassCard>}
    {tool==='savings'&&total>0&&<GlassCard className="tool-summary"><span className="stat-label">所有計畫累計</span><div className="tool-large-number">{fmtMoney(tools.records.filter(r=>r.tool==='savings').reduce((sum,r)=>sum+fieldNumber(r,'current'),0))}</div></GlassCard>}
    <GlassCard><div className="tool-list-heading"><label className="search-capsule"><Search/><input aria-label={'搜尋'+config.singular} value={query} placeholder={'搜尋'+config.singular} onChange={e=>setQuery(e.target.value)}/></label>{tool==='shopping'&&<select aria-label="狀態篩選" value={filter} onChange={e=>setFilter(e.target.value)}>{['全部','待購買','已購買'].map(v=><option key={v}>{v}</option>)}</select>}<span className="tag">{rows.length} 筆</span></div>
      {tool==='reading'&&<div style={{display:'grid',gap:'.75rem',marginBottom:'1rem',minWidth:0}}>
        <label className="field">閱讀狀態<select aria-label="閱讀狀態篩選" value={filter} onChange={e=>setFilter(e.target.value)}><option value="全部">全部狀態</option>{['想讀','閱讀中','已讀完'].map(v=><option key={v}>{v}</option>)}</select></label>
        <label className="field">書籍種類<select aria-label="書籍種類篩選" value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="全部">全部種類</option>{availableBookCategories.map(v=><option key={v}>{v}</option>)}</select></label>
      </div>}
      {!rows.length?<Empty title={tools.ready?hasFilters?'找不到符合的紀錄':'尚無'+config.singular:'讀取工具資料中'} text={tools.ready?hasFilters?'試試其他搜尋條件。':'從新增第一筆開始。':'請稍候。'} action={tools.ready&&!hasFilters?'新增'+config.singular:undefined} onAction={()=>setEditor('new')}/>:<div className={tool==='album'?'tool-photo-grid':'tool-record-list'}>{rows.map(row=><article key={row.id} className={'tool-record'+(tool==='shopping'&&row.fields.done?' tool-record-done':'')}>
        {tool==='album'&&typeof row.fields.image==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(row.fields.image)&&<img className="tool-album-image" src={row.fields.image} alt={fieldText(row,'title')} loading="lazy"/>}
        <div className="tool-record-header"><h3>{fieldText(row,'title')||fieldText(row,'date')+' 睡眠'}</h3><div className="tool-record-actions">{(tool==='habits'||tool==='shopping')&&<button type="button" className={tool==='habits'&&fieldChecks(row,'checks').includes(habitDate)||tool==='shopping'&&row.fields.done?'primary':'text-button'} disabled={tool==='habits'&&(habitDate>today||habitDate<fieldText(row,'date'))} onClick={()=>void toggle(row)}>{tool==='habits'?(fieldChecks(row,'checks').includes(habitDate)?'已打卡':'打卡'):(row.fields.done?'已購買':'購買完成')}{(row.fields.done||fieldChecks(row,'checks').includes(habitDate))?<Check/>:null}</button>}<button className="icon-button" aria-label={'編輯 '+(fieldText(row,'title')||config.singular)} onClick={()=>setEditor(row)}><Pencil/></button><button className="icon-button" aria-label={'刪除 '+(fieldText(row,'title')||config.singular)} onClick={()=>void remove(row)}><Trash2/></button></div></div>
        <RowDetails tool={tool} row={row} today={today}/>{fieldText(row,'note')&&<p className="tool-record-note">{fieldText(row,'note')}</p>}{tool==='countdown'&&<div className="important-day-pin-row"><button type="button" role="switch" aria-checked={Boolean(row.fields.showOnHome)} aria-label={'首頁顯示 '+fieldText(row,'title')} disabled={pendingPins.includes(row.id)} className="important-day-pin-switch" onClick={()=>void toggleHomePin(row)}><span>顯示在首頁</span><span className="important-day-switch-track" aria-hidden="true"><i/></span></button></div>}
      </article>)}</div>}
    </GlassCard>{editor&&<RecordEditor tool={tool} today={tool==='habits'?habitDate:today} editing={editor==='new'?undefined:editor} onClose={()=>setEditor(null)}/>}</>;
}

// One shared calendar for the home dashboard and the planning page.
export function PlanningCalendar({today,date,onDate}:{today:string;date:string;onDate:(date:string)=>void}){
  const tools=useTools(),data=useData();
  const events=tools.records.filter(r=>r.tool==='calendar'||r.tool==='shopping'),plans=data.state.tables.plans;
  const month=date.slice(0,7),first=new Date(month+'-01T12:00:00'),offset=first.getDay();
  const cells=Array.from({length:Math.ceil((offset+new Date(first.getFullYear(),first.getMonth()+1,0).getDate())/7)*7},(_,i)=>shiftDate(month+'-01',i-offset));
  function step(n:number){const d=new Date(first.getFullYear(),first.getMonth()+n,1,12);onDate(localDate(d));}
  return <div className="planning-calendar">
    <div className="calendar-toolbar"><button type="button" className="icon-button" aria-label="上一個月" onClick={()=>step(-1)}><ChevronLeft/></button><strong>{first.toLocaleDateString('zh-TW',{year:'numeric',month:'long'})}</strong><button type="button" className="icon-button" aria-label="下一個月" onClick={()=>step(1)}><ChevronRight/></button><button type="button" className="text-button" onClick={()=>onDate(today)}>今天</button></div>
    <div className="calendar-grid">{['日','一','二','三','四','五','六'].map(d=><span className="calendar-weekday" key={d}>{d}</span>)}{cells.map(d=>{const count=events.filter(r=>r.fields.date===d).length+plans.filter(r=>r.date===d).length;return <button type="button" key={d} aria-label={d+' '+count+' 筆行程'+(d===today?'，今天':'')} aria-pressed={date===d} data-other={d.slice(0,7)!==month} data-today={d===today} className="calendar-day" onClick={()=>onDate(d)}><span>{Number(d.slice(-2))}</span>{d===today?<small className="calendar-today-label">今天{count>0?' · '+count:''}</small>:count>0?<small>{count} 筆</small>:<small>　</small>}</button>;})}</div>
  </div>;
}
export function CalendarEvents({today,date}:{today:string;date:string}){
  const tools=useTools(),ask=useAsk(),[editor,setEditor]=useState<ToolRecord|'new'|null>(null),[error,setError]=useState('');
  const selectedEvents=tools.records.filter(r=>r.tool==='calendar'&&r.fields.date===date).sort((a,b)=>fieldText(a,'time').localeCompare(fieldText(b,'time')));
  async function remove(r:ToolRecord){if(await ask({title:'刪除行程？',message:'此行程將被移除。',confirm:'刪除',danger:true}))try{await tools.remove(r.id);}catch(e){setError((e as Error).message);}}
  return <div className="calendar-events"><div className="panel-head calendar-agenda-head"><h3>行程與約會 <span className="count-badge">{selectedEvents.length}</span></h3><button type="button" className="text-button" disabled={!tools.ready} onClick={()=>setEditor('new')}><Plus/>新增行程</button></div><ErrorNotice error={error||tools.error}/>
    {selectedEvents.length===0?<p className="subtle calendar-empty">這天沒有行程或約會。</p>:<div className="tool-record-list">{selectedEvents.map(row=><article className="tool-record" key={row.id}><div className="tool-record-header"><h3>{fieldText(row,'title')}</h3><div className="tool-record-actions"><button type="button" className="icon-button" aria-label={'編輯行程 '+fieldText(row,'title')} onClick={()=>setEditor(row)}><Pencil/></button><button type="button" className="icon-button" aria-label={'刪除行程 '+fieldText(row,'title')} onClick={()=>void remove(row)}><Trash2/></button></div></div><RowDetails tool="calendar" row={row} today={today}/>{fieldText(row,'note')&&<p className="tool-record-note">{fieldText(row,'note')}</p>}</article>)}</div>}
    {editor&&<RecordEditor tool="calendar" today={date} editing={editor==='new'?undefined:editor} onClose={()=>setEditor(null)}/>}
  </div>;
}

/** Only scheduled purchases are included in daily and period completion. */
export function addShoppingProgress<T extends {plans:number;completed:number;completion:number|null}>(base:T,records:ToolRecord[],start:string,end:string):T{
  const purchases=records.filter(r=>r.tool==='shopping'&&fieldText(r,'date')!==''&&fieldText(r,'date')>=start&&fieldText(r,'date')<=end);
  const plans=base.plans+purchases.length,completed=base.completed+purchases.filter(r=>r.fields.done===true).length;
  return {...base,plans,completed,completion:plans?Math.round(completed/plans*100):null};
}
function linkedPurchase(expenses:Row[],row:ToolRecord){
  const ids=[fieldText(row,'expenseId'),fieldText(row,'pendingExpenseId')].filter(Boolean);
  return expenses.find(expense=>ids.includes(expense.id));
}
function PurchaseExpenseDialog({row,onClose}:{row:ToolRecord;onClose:()=>void}){
  const tools=useTools(),data=useData();
  const [amount,setAmount]=useState(''),[category,setCategory]=useState<typeof categories[number]>(fieldText(row,'category')==='食品'?'餐飲':fieldText(row,'category')==='日用品'?'生活':'購物'),[purchaseDate,setPurchaseDate]=useState(localDate),[note,setNote]=useState(''),[error,setError]=useState(''),[saving,setSaving]=useState(false),[saved,setSaved]=useState<Row|undefined>(()=>linkedPurchase(data.state.tables.expenses,row));
  const current=useRef(row),locked=useRef(false),existing=saved||linkedPurchase(data.state.tables.expenses,current.current);
  const itemName=fieldText(row,'title')+(fieldNumber(row,'quantity')>1?' × '+fieldNumber(row,'quantity'):'');
  async function finish(record:Row|undefined){
    const fields={...current.current.fields,done:true,expenseId:record?.id||'',pendingExpenseId:''};
    await tools.save('shopping',fields,current.current);
    onClose();
  }
  async function save(event:FormEvent){
    event.preventDefault();if(locked.current)return;locked.current=true;setSaving(true);setError('');
    try{
      let expense=existing;
      if(!expense){
        if(!amount.trim())throw Error('請輸入購買金額。');
        const result=schemas.expenses.safeParse({date:purchaseDate,category,note:itemName+(note.trim()?' · '+note.trim():''),amount_minor:parseDecimal(amount,100,2)});
        if(!result.success)throw Error(result.error.issues[0].message);
        const payload=result.data;
        // Reserve a durable ID before writing to the separate expense store. Retrying
        // after a partial write can find the same expense rather than create another.
        const id=fieldText(current.current,'pendingExpenseId')||crypto.randomUUID();
        if(!fieldText(current.current,'pendingExpenseId'))current.current=await tools.save('shopping',{...current.current.fields,pendingExpenseId:id},current.current);
        expense=data.state.tables.expenses.find(r=>r.id===id)||await data.save('expenses',payload,undefined,id);
        setSaved(expense);
      }
      await finish(expense);
    }catch(e){setError((e as Error).message);}finally{locked.current=false;setSaving(false);}
  }
  async function skip(){
    if(locked.current)return;locked.current=true;setSaving(true);setError('');
    try{await finish(existing);}catch(e){setError((e as Error).message);}finally{locked.current=false;setSaving(false);}
  }
  function close(){if(!locked.current)onClose();}
  return <Modal title="購物完成・記一筆開銷" onClose={close}>
    <form className="extra-record-form purchase-expense-form" onSubmit={e=>void save(e)} noValidate>
      <div className="modal-body tool-editor-fields">
        <div className="purchase-expense-item"><ShoppingCart/><div><strong>{itemName}</strong><span className="subtle">這次購買花了多少錢？</span></div></div>
        {existing?<p className="subtle">已有記帳紀錄：{money(num(existing,'amount_minor'))} · {str(existing,'date')}。不會重複新增。</p>:<>
          <label className="field">購買金額（NT$） *<FormInput aria-label="購買金額（NT$）" type="number" inputMode="decimal" min="0.01" max="1000000000" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/><small>請輸入這次購買的總金額。</small></label>
          <label className="field">開銷分類<select aria-label="開銷分類" value={category} onChange={e=>setCategory(e.target.value as typeof category)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
          <label className="field">實際購買日期 *<FormInput aria-label="實際購買日期" type="date" min="1900-01-01" max="2200-12-31" value={purchaseDate} onChange={e=>setPurchaseDate(e.target.value)}/></label>
          <label className="field">備註（選填）<textarea aria-label="購買備註" value={note} maxLength={20000} rows={2} onChange={e=>setNote(e.target.value)}/></label>
          <small className="subtle">儲存後會自動加入「今日開銷」，並計入支出統計。</small>
          {!row.fields.done&&<button className="text-button purchase-skip" type="button" disabled={saving} onClick={()=>void skip()}>只完成購物，不記帳</button>}
        </>}
        <ErrorNotice error={error}/>
      </div>
      <div className="modal-actions"><button type="button" disabled={saving} onClick={close}>取消</button><button className="primary" type="submit" disabled={saving}>{saving?'儲存中…':existing?'完成購物':'儲存開銷'}</button></div>
    </form>
  </Modal>;
}

export function ShoppingAgenda({date,compact=false}:{date:string;compact?:boolean}){
  const tools=useTools(),data=useData(),ask=useAsk(),[purchase,setPurchase]=useState<ToolRecord|null>(null),[scope,setScope]=useState<'day'|'all'>('day'),[status,setStatus]=useState<'全部'|'待購買'|'已購買'>('全部'),[query,setQuery]=useState(''),[editor,setEditor]=useState<ToolRecord|'new'|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState<string|null>(null);
  const purchases=tools.records.filter(r=>r.tool==='shopping');
  const scoped=purchases.filter(r=>scope==='all'||fieldText(r,'date')===date||!fieldText(r,'date'));
  const visible=scoped.filter(r=>(status==='全部'||(status==='已購買')===Boolean(r.fields.done))&&(!query.trim()||[fieldText(r,'title'),fieldText(r,'category'),fieldText(r,'note')].some(v=>v.toLowerCase().includes(query.trim().toLowerCase())))).sort((a,b)=>Number(Boolean(a.fields.done))-Number(Boolean(b.fields.done))||fieldText(a,'date').localeCompare(fieldText(b,'date'))||fieldText(a,'time').localeCompare(fieldText(b,'time')));
  const groups=[{label:scope==='all'?'已安排購買日期':'當日購物',rows:visible.filter(r=>fieldText(r,'date'))},{label:'未安排日期',rows:visible.filter(r=>!fieldText(r,'date'))}];
  async function toggle(row:ToolRecord){if(busy||purchase)return;const linked=linkedPurchase(data.state.tables.expenses,row);if(!row.fields.done&&!linked){setError('');setPurchase(row);return;}setBusy(row.id);setError('');try{await tools.save('shopping',{...row.fields,done:!row.fields.done,...(linked?{expenseId:linked.id,pendingExpenseId:''}:{})},row);}catch(e){setError((e as Error).message);}finally{setBusy(null);}}
  async function remove(row:ToolRecord){if(!await ask({title:'刪除購物物品？',message:'「'+fieldText(row,'title')+'」將從購物清單移除。',confirm:'刪除',danger:true}))return;setBusy(row.id);try{await tools.remove(row.id);}catch(e){setError((e as Error).message);}finally{setBusy(null);}}
  return <div className="shopping-agenda"><div className="panel-head calendar-agenda-head"><div><h3><ShoppingCart/>購物清單 <span className="count-badge">{scoped.filter(r=>!r.fields.done).length}</span></h3><span className="subtle">安排採買日期，勾選完成時也能順手記帳。</span></div><button type="button" className="text-button" disabled={!tools.ready} onClick={()=>setEditor('new')}><Plus/>新增物品</button></div>
    <div className="shopping-filters"><SwipeSegments<'day'|'all'> label="購物清單日期範圍" value={scope} onChange={setScope} options={[{value:'day',label:'當日與未安排'},{value:'all',label:'全部物品'}]}/>{!compact&&<><label className="search-capsule"><Search/><input aria-label="搜尋購物物品" placeholder="搜尋物品" value={query} onChange={e=>setQuery(e.target.value)}/></label><select aria-label="購物狀態" value={status} onChange={e=>setStatus(e.target.value as typeof status)}>{['全部','待購買','已購買'].map(v=><option key={v}>{v}</option>)}</select></>}</div>
    <ErrorNotice error={error||tools.error}/>{visible.length===0?<p className="subtle calendar-empty">{tools.ready?'沒有符合的購物物品。':'讀取購物清單中…'}</p>:groups.filter(g=>g.rows.length>0).map(g=><div className="shopping-group" key={g.label}><div className="list-section-label">{g.label}</div>{g.rows.map(r=>{const linked=linkedPurchase(data.state.tables.expenses,r);return <article className={'list-row plan-row shopping-row '+(r.fields.done?'completed':'')} key={r.id}>
      <input className="plan-check" type="checkbox" checked={Boolean(r.fields.done)} disabled={busy===r.id} aria-label={(r.fields.done?'取消購買完成 ':'完成購買 ')+fieldText(r,'title')} onChange={()=>void toggle(r)}/>
      <div className="row-main"><button type="button" className="plan-title" onClick={()=>setEditor(r)}>{fieldText(r,'title')}</button><div className="row-sub">{fieldText(r,'category')} · {fieldNumber(r,'quantity')} 件{fieldText(r,'date')?' · '+fieldText(r,'date'):''}{fieldText(r,'time')?' '+fieldText(r,'time'):''}</div>{fieldText(r,'note')&&<div className="row-sub">{fieldText(r,'note')}</div>}{linked?<div className="row-sub purchase-linked"><Wallet/> 已記帳 · {money(num(linked,'amount_minor'))}</div>:Boolean(r.fields.done)&&<button className="text-button purchase-backfill" type="button" onClick={()=>setPurchase(r)}><Wallet/>補記開銷</button>}</div>
      <div className="row-actions"><button type="button" className="icon-button" aria-label={'編輯物品 '+fieldText(r,'title')} onClick={()=>setEditor(r)}><Pencil/></button><button type="button" className="icon-button" aria-label={'刪除物品 '+fieldText(r,'title')} disabled={busy===r.id} onClick={()=>void remove(r)}><Trash2/></button></div></article>;})}</div>)}
    {purchase&&<PurchaseExpenseDialog key={purchase.id} row={purchase} onClose={()=>setPurchase(null)}/>}
    {editor&&<RecordEditor tool="shopping" today={date} editing={editor==='new'?undefined:editor} onClose={()=>setEditor(null)}/>}
  </div>;
}
