import {useEffect,useState,useRef,type CSSProperties,type PointerEvent,type KeyboardEvent} from 'react';
import {Play,Pause,RotateCcw,Trash2,Timer,ChevronUp,ChevronDown,Bell,Volume2,FileAudio,Square} from 'lucide-react';
import {GlassCard} from '../design/components';
import {PageHeading,Empty,ErrorNotice,useAsk,Modal} from '../components/common';
import {useTools,fieldNumber,fieldText} from './workspace';
import {useFocusTimer,fresh,builtInTones,hasVibration,type CustomTone} from './FocusTimerProvider';

type Unit='hours'|'minutes'|'seconds';
const units=[{id:'hours',label:'小時',max:23,scale:3600},{id:'minutes',label:'分鐘',max:59,scale:60},{id:'seconds',label:'秒',max:59,scale:1}] as const;
const parts=(total:number)=>({hours:Math.floor(total/3600),minutes:Math.floor(total/60)%60,seconds:total%60});
const two=(n:number)=>String(n).padStart(2,'0');
const formatDuration=(seconds:number)=>{const p=parts(Math.max(0,Math.round(seconds)));return [p.hours? p.hours+' 小時':'',p.minutes?p.minutes+' 分鐘':'',p.seconds?p.seconds+' 秒':''].filter(Boolean).join(' ')||'0 秒';};
function unitInfo(unit:Unit){return units.find(u=>u.id===unit)!;}
function recordSeconds(row:Parameters<typeof fieldNumber>[0]){return row.fields.durationSeconds!==undefined?Math.round(fieldNumber(row,'durationSeconds')):Math.round(fieldNumber(row,'minutes')*60);}
type Gesture={id:number;unit:Unit;y:number;steps:number;dragged:boolean};
export function FocusPage({today}:{today:string}){
  const tools=useTools(),ask=useAsk(),timer=useFocusTimer(),{clock,clockRef,update,left,running,done,setDone,settings}=timer,[error,setError]=useState(''),[selected,setSelected]=useState<Unit>('minutes'),[dragging,setDragging]=useState(false),[alarmSettings,setAlarmSettings]=useState(false);
  const selectedRef=useRef<Unit>('minutes'),dial=useRef<HTMLDivElement>(null),gesture=useRef<Gesture|null>(null),wheelRemainder=useRef(0);
  const adjustable=!running&&clock.remaining===clock.durationSeconds;
  const values=parts(left),activeInfo=unitInfo(selected);
  const progress=adjustable?values[selected]/(activeInfo.max+1)*100:clock.durationSeconds>0?left/clock.durationSeconds*100:0;
  function selectUnit(unit:Unit){selectedRef.current=unit;setSelected(unit);wheelRemainder.current=0;}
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
  const rows=tools.records.filter(r=>r.tool==='focus'),todaySeconds=rows.filter(r=>fieldText(r,'date')===today).reduce((sum,r)=>sum+recordSeconds(r),0);
  return <><PageHeading title="專注計時" subtitle="一次只做一件事，給自己一段不受打擾的時間。"/><ErrorNotice error={error||timer.error||tools.error}/>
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
      <div className="focus-actions"><button className="primary" disabled={!tools.ready||left<=0} onClick={timer.startPause}>{running?<Pause/>:<Play/>}{running?'暫停':'開始'}</button><button onClick={timer.reset}><RotateCcw/>重設</button></div>
      {done&&<p role="status">時間到！{clock.mode==='focus'?'這段專注已自動記錄。':'休息完成。'}</p>}
      <button type="button" className="focus-alarm-settings-trigger" onClick={()=>setAlarmSettings(true)}><Bell/>提醒設定<span className="subtle">{settings.sound?(builtInTones.find(t=>t.id===settings.tone)?.name||timer.customTones.find(t=>t.id===settings.tone)?.name||'自訂鈴聲'):settings.vibration&&hasVibration()?'震動':'靜音'}</span></button>
      <p className="subtle focus-background-note">APP 開啟時可在其他頁面提醒；鎖屏或進入背景時，瀏覽器可能暫停聲音。</p>
    </GlassCard>
    <GlassCard className="section-gap"><div className="panel-head"><h2>專注紀錄</h2><span className="tag">今天 {formatDuration(todaySeconds)}</span></div>{rows.length?<div className="tool-record-list">{rows.map(r=><article className="tool-record" key={r.id}><div className="tool-record-header"><h3>{fieldText(r,'date')} · {formatDuration(recordSeconds(r))}</h3><button className="icon-button" aria-label="刪除專注紀錄" onClick={async()=>{if(await ask({title:'刪除專注紀錄？',message:'這筆專注時間將被移除。',confirm:'刪除',danger:true}))try{await tools.remove(r.id);}catch(e){setError((e as Error).message);}}}><Trash2/></button></div></article>)}</div>:<Empty title="尚無專注紀錄" text="完成一段專注計時，就會在這裡留下紀錄。"/>}</GlassCard>
    {alarmSettings&&<RingtoneSettings onClose={()=>setAlarmSettings(false)}/>}
  </>;
}

function RingtoneSettings({onClose}:{onClose:()=>void}){
  const timer=useFocusTimer(),ask=useAsk(),{settings,customTones}=timer,[busy,setBusy]=useState(false),[error,setError]=useState('');
  function close(){if(busy)return;timer.stopPreview();onClose();}
  async function importFiles(files:File[]){if(!files.length)return;setBusy(true);setError('');try{timer.stopPreview();await timer.importTones(files);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function removeTone(tone:CustomTone){if(!await ask({title:'移除這個自訂鈴聲？',message:'「'+tone.name+'」將從 APP 的鈴聲清單移除，不會刪除手機原始檔案。',confirm:'移除',danger:true}))return;setBusy(true);setError('');try{await timer.deleteTone(tone);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  function selectTone(tone:string){timer.stopPreview();timer.changeSettings({...settings,tone});}
  const selectedMissing=!builtInTones.some(t=>t.id===settings.tone)&&!customTones.some(t=>t.id===settings.tone);
  return <Modal title="計時提醒設定" onClose={close}>
    <div className="modal-body tool-editor-fields focus-alarm-settings">
      <label className="tool-checkbox-field"><input type="checkbox" checked={settings.sound} onChange={e=>{timer.stopPreview();timer.changeSettings({...settings,sound:e.target.checked});}}/>聲音提醒</label>
      <label className="tool-checkbox-field"><input type="checkbox" checked={settings.vibration&&hasVibration()} disabled={!hasVibration()} onChange={e=>timer.changeSettings({...settings,vibration:e.target.checked})}/>震動提醒</label>
      {!hasVibration()&&<small className="subtle">目前瀏覽器不支援震動，仍可使用聲音提醒。</small>}
      <label className="field">提示音<select aria-label="提示音" value={selectedMissing?'soft':settings.tone} onChange={e=>selectTone(e.target.value)}><optgroup label="內建鈴聲">{builtInTones.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</optgroup>{customTones.length>0&&<optgroup label="我的鈴聲">{customTones.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</optgroup>}</select></label>
      <button className="text-button focus-tone-preview" type="button" disabled={busy||!timer.tonesReady} onClick={()=>timer.preview()}>{timer.previewing?<Square/>:<Volume2/>}{timer.previewing?'停止試聽':'試聽提示音'}</button>
      <div className="divider"/>
      <label className="field">從檔案加入鈴聲<input type="file" accept="audio/*,.mp3,.m4a,.m4r,.wav,.aac,.ogg,.opus,.flac" multiple aria-label="從檔案加入鈴聲" disabled={busy||!timer.tonesReady} onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';void importFiles(files);}}/><small>支援裝置可播放的音訊，每個檔案最多 8 MB。鈴聲只儲存在此裝置。</small></label>
      {busy&&<p className="subtle" role="status">正在處理鈴聲…</p>}
      {customTones.length>0&&<div className="focus-custom-tones"><h3>我的鈴聲</h3>{customTones.map(t=><div className="focus-custom-tone" key={t.id}><FileAudio/><button type="button" className="focus-tone-name" aria-label={'選擇鈴聲 '+t.name} aria-pressed={settings.tone===t.id} onClick={()=>selectTone(t.id)}>{t.name}</button><button type="button" className="icon-button" aria-label={'移除鈴聲 '+t.name} disabled={busy} onClick={()=>void removeTone(t)}><Trash2/></button></div>)}</div>}
      <small className="subtle">iPhone 的原生鬧鐘鈴聲不能由網頁直接讀取；如果已有該鈴聲的音訊檔，可以在這裡加入。</small>
      <ErrorNotice error={error||timer.audioError}/>
    </div><div className="modal-actions"><button className="primary focus-alarm-stop" disabled={busy} onClick={close}>完成</button></div>
  </Modal>;
}
