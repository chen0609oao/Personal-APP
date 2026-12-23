import {useEffect,useState,useRef,type CSSProperties,type PointerEvent,type KeyboardEvent} from 'react';
import {Play,Pause,RotateCcw,Trash2,Timer,ChevronUp,ChevronDown} from 'lucide-react';
import {GlassCard} from '../design/components';
import {PageHeading,Empty,ErrorNotice,useAsk} from '../components/common';
import {localDate} from '../../shared/domain';
import {useTools,fieldNumber,fieldText} from './workspace';

type Mode='focus'|'break';
type Unit='hours'|'minutes'|'seconds';
type Clock={id:string;mode:Mode;durationSeconds:number;remaining:number;endAt:number|null};
const key='personal-life-focus-clock-v1';
const units=[{id:'hours',label:'小時',max:23,scale:3600},{id:'minutes',label:'分鐘',max:59,scale:60},{id:'seconds',label:'秒',max:59,scale:1}] as const;
const maxDuration=23*3600+59*60+59;
const parts=(total:number)=>({hours:Math.floor(total/3600),minutes:Math.floor(total/60)%60,seconds:total%60});
const two=(n:number)=>String(n).padStart(2,'0');
const formatDuration=(seconds:number)=>{const p=parts(Math.max(0,Math.round(seconds)));return [p.hours? p.hours+' 小時':'',p.minutes?p.minutes+' 分鐘':'',p.seconds?p.seconds+' 秒':''].filter(Boolean).join(' ')||'0 秒';};
function fresh(mode:Mode='focus',durationSeconds=mode==='focus'?25*60:5*60):Clock{return {id:crypto.randomUUID(),mode,durationSeconds,remaining:durationSeconds,endAt:null};}
function read():Clock{
  try{
    const v=JSON.parse(localStorage.getItem(key)||'null');
    if(v&&typeof v.id==='string'&&['focus','break'].includes(v.mode)){
      const duration=Number.isInteger(v.durationSeconds)?v.durationSeconds:Number.isInteger(v.minutes)?v.minutes*60:NaN;
      if(Number.isInteger(duration)&&duration>=0&&duration<=maxDuration&&Number.isInteger(v.remaining)&&v.remaining>=0&&v.remaining<=duration&&(v.endAt===null||Number.isFinite(v.endAt)&&duration>0))return {id:v.id,mode:v.mode,durationSeconds:duration,remaining:v.remaining,endAt:v.endAt};
    }
  }catch{/* keep the default when a stored clock is invalid */}
  return fresh();
}
function unitInfo(unit:Unit){return units.find(u=>u.id===unit)!;}
function recordSeconds(row:Parameters<typeof fieldNumber>[0]){return row.fields.durationSeconds!==undefined?Math.round(fieldNumber(row,'durationSeconds')):Math.round(fieldNumber(row,'minutes')*60);}
type Gesture={id:number;unit:Unit;y:number;steps:number;dragged:boolean};
export function FocusPage({today}:{today:string}){
  const tools=useTools(),ask=useAsk(),[clock,setClock]=useState(read),[now,setNow]=useState(Date.now()),[error,setError]=useState(''),[done,setDone]=useState(false),[selected,setSelected]=useState<Unit>('minutes'),[dragging,setDragging]=useState(false);
  const finishing=useRef(''),clockRef=useRef(clock),selectedRef=useRef<Unit>('minutes'),dial=useRef<HTMLDivElement>(null),gesture=useRef<Gesture|null>(null),wheelRemainder=useRef(0);
  const left=clock.endAt===null?clock.remaining:Math.max(0,Math.ceil((clock.endAt-now)/1000)),running=clock.endAt!==null;
  const adjustable=!running&&clock.remaining===clock.durationSeconds;
  const values=parts(left),activeInfo=unitInfo(selected);
  const progress=adjustable?values[selected]/(activeInfo.max+1)*100:clock.durationSeconds>0?left/clock.durationSeconds*100:0;
  function selectUnit(unit:Unit){selectedRef.current=unit;setSelected(unit);wheelRemainder.current=0;}
  function update(value:Clock){clockRef.current=value;try{localStorage.setItem(key,JSON.stringify(value));}catch{setError('無法儲存計時器狀態。');}setClock(value);}
  function adjust(unit:Unit,delta:number){
    const current=clockRef.current;
    if(current.endAt!==null||current.remaining!==current.durationSeconds||!delta)return;
    const info=unitInfo(unit),old=parts(current.durationSeconds)[unit],size=info.max+1,next=((old+delta)%size+size)%size;
    const duration=current.durationSeconds+(next-old)*info.scale;
    setDone(false);update({...current,durationSeconds:duration,remaining:duration});
  }
  function setUnit(unit:Unit,value:number){const old=parts(clockRef.current.durationSeconds)[unit];adjust(unit,value-old);}
  function pointerStart(event:PointerEvent<HTMLDivElement>){
    if(!adjustable||!event.isPrimary||event.button!==0)return;
    const target=event.target as HTMLElement;
    if(target.closest('[data-step]'))return;
    const unit=(target.closest<HTMLElement>('[data-unit]')?.dataset.unit as Unit|undefined)||selectedRef.current;
    if(unit!==selectedRef.current)selectUnit(unit);
    gesture.current={id:event.pointerId,unit,y:event.clientY,steps:0,dragged:false};
    try{event.currentTarget.setPointerCapture(event.pointerId);}catch{/* Pointer capture may be unavailable on older browsers. */}
  }
  function pointerMove(event:PointerEvent<HTMLDivElement>){
    const g=gesture.current;if(!g||g.id!==event.pointerId)return;
    const dy=event.clientY-g.y,step=g.unit==='hours'?18:12;
    const steps=Math.trunc(dy/step);
    if(steps!==g.steps){g.dragged=true;setDragging(true);adjust(g.unit,steps-g.steps);g.steps=steps;}
    if(g.dragged)event.preventDefault();
  }
  function pointerEnd(event:PointerEvent<HTMLDivElement>){
    const g=gesture.current;if(!g||g.id!==event.pointerId)return;
    if(event.type==='pointerup')pointerMove(event);
    gesture.current=null;setDragging(false);
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function unitKey(event:KeyboardEvent<HTMLElement>,unit:Unit){
    if(!adjustable)return;
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown','+','-'].includes(event.key)){
      event.preventDefault();selectUnit(unit);
      if(event.key==='Home')setUnit(unit,0);
      else if(event.key==='End')setUnit(unit,unitInfo(unit).max);
      else adjust(unit,event.key==='ArrowDown'||event.key==='ArrowRight'||event.key==='+'?1:event.key==='PageDown'?5:event.key==='PageUp'?-5:-1);
    }
  }
  useEffect(()=>{
    const el=dial.current;if(!el)return;
    const onWheel=(event:WheelEvent)=>{
      const c=clockRef.current;if(c.endAt!==null||c.remaining!==c.durationSeconds)return;
      if(event.cancelable)event.preventDefault();
      const target=(event.target as HTMLElement).closest<HTMLElement>('[data-unit]')?.dataset.unit as Unit|undefined;
      if(target&&target!==selectedRef.current)selectUnit(target);
      wheelRemainder.current+=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?100:1);
      const steps=Math.trunc(wheelRemainder.current/40);
      if(steps){wheelRemainder.current-=steps*40;adjust(selectedRef.current,steps);}
    };
    el.addEventListener('wheel',onWheel,{passive:false});
    return()=>el.removeEventListener('wheel',onWheel);
  },[]);
  useEffect(()=>{if(!running)return;const tick=()=>setNow(Date.now());tick();const i=setInterval(tick,250);window.addEventListener('focus',tick);return()=>{clearInterval(i);window.removeEventListener('focus',tick);};},[running]);
  useEffect(()=>{if(!tools.ready||!running||left>0||finishing.current===clock.id)return;finishing.current=clock.id;
    const finish=async()=>{try{if(clock.mode==='focus')await tools.save('focus',{title:'專注',date:localDate(new Date(clock.endAt!)),durationSeconds:clock.durationSeconds,minutes:clock.durationSeconds/60},undefined,clock.id);update(fresh(clock.mode,clock.durationSeconds));setDone(true);}catch(e){setError((e as Error).message);finishing.current='';}};void finish();
  },[left,running,tools.ready,clock.id]);
  const rows=tools.records.filter(r=>r.tool==='focus'),todaySeconds=rows.filter(r=>fieldText(r,'date')===today).reduce((sum,r)=>sum+recordSeconds(r),0);
  return <><PageHeading title="專注計時" subtitle="一次只做一件事，給自己一段不受打擾的時間。"/><ErrorNotice error={error||tools.error}/>
    <GlassCard className="focus-panel">
      <div className="focus-modes"><button aria-pressed={clock.mode==='focus'} disabled={running} onClick={()=>{setDone(false);selectUnit('minutes');update(fresh('focus'));}}>專注</button><button aria-pressed={clock.mode==='break'} disabled={running} onClick={()=>{setDone(false);selectUnit('minutes');update(fresh('break'));}}>休息</button></div>
      <div ref={dial} className="focus-face focus-dial" data-adjustable={adjustable} data-dragging={dragging} style={{'--focus-progress':Math.max(0,Math.min(100,progress))+'%','--focus-angle':Math.max(0,Math.min(100,progress))*3.6+'deg'} as CSSProperties}
        onPointerDown={pointerStart} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onLostPointerCapture={pointerEnd} aria-label="圓形計時器">
        <div className="focus-dial-inner">
          {adjustable?<button type="button" className="focus-step" data-step aria-label={'減少'+activeInfo.label} onClick={()=>adjust(selected,-1)}><ChevronUp/></button>:<Timer className="focus-dial-icon"/>}
          <div className="focus-digits" aria-label={two(values.hours)+' 小時 '+two(values.minutes)+' 分鐘 '+two(values.seconds)+' 秒'}>
            {units.map((u,i)=><div className="focus-digit-pair" key={u.id}>{i>0&&<span className="focus-colon" aria-hidden="true">:</span>}<div className="focus-unit" data-unit={u.id} data-selected={adjustable&&selected===u.id} role="spinbutton" aria-label={u.label} aria-valuemin={0} aria-valuemax={u.max} aria-valuenow={values[u.id]} aria-valuetext={values[u.id]+' '+u.label} aria-readonly={!adjustable} tabIndex={adjustable?0:-1} onFocus={()=>{if(adjustable)selectUnit(u.id);}} onClick={()=>{if(adjustable)selectUnit(u.id);}} onKeyDown={e=>unitKey(e,u.id)}>
              <strong>{two(values[u.id])}</strong><span>{u.label}</span>
            </div></div>)}
          </div>
          {adjustable?<button type="button" className="focus-step" data-step aria-label={'增加'+activeInfo.label} onClick={()=>adjust(selected,1)}><ChevronDown/></button>:<span className="focus-dial-label">{clock.mode==='focus'?'專注時間':'休息時間'}</span>}
        </div>
      </div>
      {adjustable?<p className="subtle focus-instruction">點選單位後，上撥減少、下撥增加。</p>:!running?<p className="subtle focus-instruction">重設後即可調整時間。</p>:null}
      <div className="focus-actions"><button className="primary" disabled={!tools.ready||left<=0} onClick={()=>{setDone(false);setNow(Date.now());update(running?{...clock,endAt:null,remaining:left}:{...clock,endAt:Date.now()+left*1000});}}>{running?<Pause/>:<Play/>}{running?'暫停':'開始'}</button><button onClick={()=>{setDone(false);update(fresh(clock.mode,clock.durationSeconds));}}><RotateCcw/>重設</button></div>
      {done&&<p role="status">時間到！{clock.mode==='focus'?'這段專注已自動記錄。':'休息完成。'}</p>}
      <p className="subtle">離開此頁仍以實際經過時間計算；不提供背景通知。</p>
    </GlassCard>
    <GlassCard className="section-gap"><div className="panel-head"><h2>專注紀錄</h2><span className="tag">今天 {formatDuration(todaySeconds)}</span></div>{rows.length?<div className="tool-record-list">{rows.map(r=><article className="tool-record" key={r.id}><div className="tool-record-header"><h3>{fieldText(r,'date')} · {formatDuration(recordSeconds(r))}</h3><button className="icon-button" aria-label="刪除專注紀錄" onClick={async()=>{if(await ask({title:'刪除專注紀錄？',message:'這筆專注時間將被移除。',confirm:'刪除',danger:true}))try{await tools.remove(r.id);}catch(e){setError((e as Error).message);}}}><Trash2/></button></div></article>)}</div>:<Empty title="尚無專注紀錄" text="完成一段專注計時，就會在這裡留下紀錄。"/>}</GlassCard>
  </>;
}
