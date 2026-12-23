import {createContext,useContext,useEffect,useRef,useState,type ReactNode,type MutableRefObject} from 'react';
import {BellRing,Volume2,VolumeX} from 'lucide-react';
import {Modal,ErrorNotice} from '../components/common';
import {localDate} from '../../shared/domain';
import {useTools} from './workspace';

export type Mode='focus'|'break';
export type Clock={id:string;mode:Mode;durationSeconds:number;remaining:number;endAt:number|null};
export type CustomTone={id:string;name:string;blob:Blob};
export type AlarmSettings={sound:boolean;vibration:boolean;tone:string};
export const builtInTones=[{id:'soft',name:'輕柔鐘聲'},{id:'chime',name:'晨光音階'},{id:'pulse',name:'節奏提醒'}] as const;
const clockKey='personal-life-focus-clock-v1',settingsKey='personal-life-focus-alarm-settings-v1',alertKey='personal-life-focus-last-alert-v1';
const maxDuration=23*3600+59*60+59;
const maxAudioBytes=8*1024*1024,maxCustomTones=20;
export const hasVibration=()=>typeof navigator.vibrate==='function';
export function fresh(mode:Mode='focus',durationSeconds=mode==='focus'?25*60:5*60):Clock{return {id:crypto.randomUUID(),mode,durationSeconds,remaining:durationSeconds,endAt:null};}
function readClock():Clock{
  try{const v=JSON.parse(localStorage.getItem(clockKey)||'null');
    if(v&&typeof v.id==='string'&&['focus','break'].includes(v.mode)){
      const duration=Number.isInteger(v.durationSeconds)?v.durationSeconds:Number.isInteger(v.minutes)?v.minutes*60:NaN;
      if(Number.isInteger(duration)&&duration>=0&&duration<=maxDuration&&Number.isInteger(v.remaining)&&v.remaining>=0&&v.remaining<=duration&&(v.endAt===null||Number.isFinite(v.endAt)&&duration>0))return {id:v.id,mode:v.mode,durationSeconds:duration,remaining:v.remaining,endAt:v.endAt};
    }
  }catch{}
  return fresh();
}
function readSettings():AlarmSettings{try{const v=JSON.parse(localStorage.getItem(settingsKey)||'null');if(v&&typeof v.sound==='boolean'&&typeof v.vibration==='boolean'&&typeof v.tone==='string')return v;}catch{}return {sound:true,vibration:true,tone:'soft'};}
function describeTime(total:number){const h=Math.floor(total/3600),m=Math.floor(total/60)%60,s=total%60;return [h?h+' 小時':'',m?m+' 分鐘':'',s?s+' 秒':''].filter(Boolean).join(' ')||'0 秒';}

let ringtoneDb:Promise<IDBDatabase>|undefined;
function audioDb(){if(!ringtoneDb)ringtoneDb=new Promise<IDBDatabase>((resolve,reject)=>{
  const req=indexedDB.open('personal-life-focus-ringtones-v1',1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('tones'))req.result.createObjectStore('tones',{keyPath:'id'});};
  req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();ringtoneDb=undefined;};resolve(req.result);};
  req.onerror=()=>{ringtoneDb=undefined;reject(req.error||Error('無法開啟本機鈴聲資料。'));};
  req.onblocked=()=>{ringtoneDb=undefined;reject(Error('鈴聲資料正被其他分頁使用，請關閉其他分頁再試。'));};
});return ringtoneDb;}
async function readCustomTones(){const db=await audioDb();return new Promise<CustomTone[]>((resolve,reject)=>{const req=db.transaction('tones','readonly').objectStore('tones').getAll();req.onsuccess=()=>resolve((req.result as CustomTone[]).filter(row=>typeof row.id==='string'&&typeof row.name==='string'&&row.blob instanceof Blob));req.onerror=()=>reject(req.error||Error('無法讀取自己的鈴聲。'));});}
async function writeTones(action:(store:IDBObjectStore)=>void){const db=await audioDb();return new Promise<void>((resolve,reject)=>{const tx=db.transaction('tones','readwrite');tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||Error('無法儲存鈴聲。'));tx.onabort=()=>reject(tx.error||Error('鈴聲儲存已取消。'));try{action(tx.objectStore('tones'));}catch(e){try{tx.abort();}catch{}reject(e);}});}

class AlarmPlayer{
  private context:AudioContext|null=null;
  private source:AudioBufferSourceNode|null=null;
  private serial=0;
  private cache=new Map<Blob,AudioBuffer>();
  private builtIns=new Map<string,AudioBuffer>();
  private getContext(){
    if(!this.context||this.context.state==='closed'){
      const AudioClass=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
      if(!AudioClass)throw Error('這個瀏覽器不支援提示音。');
      this.context=new AudioClass();
    }
    return this.context;
  }
  async unlock(){const ctx=this.getContext();if(ctx.state!=='running')await ctx.resume();return ctx;}
  async decode(blob:Blob){const cached=this.cache.get(blob);if(cached)return cached;const ctx=this.getContext();let buffer:AudioBuffer;try{buffer=await ctx.decodeAudioData(await blob.arrayBuffer());}catch{throw Error('無法播放這個檔案，請改用 MP3、M4A、WAV 等裝置支援的音訊。');}if(!buffer.duration||!Number.isFinite(buffer.duration))throw Error('音訊檔案沒有可播放的內容。');this.cache.set(blob,buffer);return buffer;}
  forget(blob:Blob){this.cache.delete(blob);}
  private makeTone(ctx:AudioContext,id:string){
    const cached=this.builtIns.get(id);if(cached)return cached;
    const rate=ctx.sampleRate,length=3.2,buffer=ctx.createBuffer(1,Math.ceil(rate*length),rate),samples=buffer.getChannelData(0);
    // Original short alert patterns, synthesized locally rather than copying system ringtones.
    const notes=id==='chime'?[[0,523.25,.30],[.36,659.25,.30],[.72,783.99,.46],[1.3,659.25,.32]]:id==='pulse'?[[0,800,.18],[.27,800,.18],[.54,980,.22],[1.14,800,.18],[1.41,800,.18],[1.68,980,.22]]:[[0,440,.46],[.53,554.37,.5],[1.17,659.25,.7]];
    for(const [start,hz,duration] of notes){const n0=Math.round(start*rate),n1=Math.min(samples.length,Math.round((start+duration)*rate));for(let i=n0;i<n1;i++){const t=(i-n0)/rate,attack=Math.min(1,t/.018),release=Math.min(1,(duration-t)/.09),decay=Math.exp(-t*(id==='pulse'?1.5:2.6));samples[i]+=.20*attack*release*decay*(Math.sin(2*Math.PI*hz*t)+.23*Math.sin(2*Math.PI*hz*2*t));}}
    this.builtIns.set(id,buffer);return buffer;
  }
  async play(tone:string,custom:CustomTone|undefined,preview=false,onEnded?:()=>void){
    this.stop();const ticket=this.serial,ctx=await this.unlock();
    const buffer=custom?await this.decode(custom.blob):this.makeTone(ctx,tone);
    if(ticket!==this.serial)return false;
    const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=buffer;source.loop=!preview;source.loopEnd=Math.min(30,buffer.duration);
    gain.gain.value=custom?.blob?.size?0.55:0.85;source.connect(gain);gain.connect(ctx.destination);
    this.source=source;
    source.onended=()=>{try{source.disconnect();gain.disconnect();}catch{}if(this.source===source){this.source=null;onEnded?.();}};
    source.start();source.stop(ctx.currentTime+(preview?Math.min(5,buffer.duration):60));return true;
  }
  stop(){this.serial++;const source=this.source;this.source=null;if(source){try{source.stop();}catch{}try{source.disconnect();}catch{}}}
  dispose(){this.stop();if(this.context)void this.context.close().catch(()=>undefined);this.context=null;this.cache.clear();this.builtIns.clear();}
}
type Completed={id:string;mode:Mode;durationSeconds:number};
type TimerContext={clock:Clock;clockRef:MutableRefObject<Clock>;update:(clock:Clock)=>void;running:boolean;left:number;done:boolean;setDone:(done:boolean)=>void;error:string;startPause:()=>void;reset:()=>void;settings:AlarmSettings;changeSettings:(value:AlarmSettings)=>void;customTones:CustomTone[];tonesReady:boolean;audioError:string;importTones:(files:File[])=>Promise<void>;deleteTone:(tone:CustomTone)=>Promise<void>;preview:()=>void;stopPreview:()=>void;previewing:boolean};
const Context=createContext<TimerContext|null>(null);
export const useFocusTimer=()=>{const value=useContext(Context);if(!value)throw Error('計時器尚未準備完成');return value;};
export function FocusTimerProvider({children}:{children:ReactNode}){
  const tools=useTools(),[clock,setClock]=useState(readClock),[now,setNow]=useState(Date.now()),[done,setDone]=useState(false),[error,setError]=useState(''),[settings,setSettings]=useState(readSettings),[customTones,setCustomTones]=useState<CustomTone[]>([]),[tonesReady,setTonesReady]=useState(false),[audioError,setAudioError]=useState(''),[previewing,setPreviewing]=useState(false),[completed,setCompleted]=useState<Completed|null>(null),[alarmPlaying,setAlarmPlaying]=useState(false),[alarmAudioIssue,setAlarmAudioIssue]=useState('');
  const clockRef=useRef(clock),settingsRef=useRef(settings),customRef=useRef(customTones),finished=useRef(''),player=useRef<AlarmPlayer|null>(null),vibrationTimer=useRef<number|null>(null),vibrationStop=useRef<number|null>(null),alertTicket=useRef(0),previewTicket=useRef(0);
  const running=clock.endAt!==null,left=running?Math.max(0,Math.ceil((clock.endAt!-now)/1000)):clock.remaining;
  const getPlayer=()=>player.current||(player.current=new AlarmPlayer());
  function update(next:Clock){clockRef.current=next;try{localStorage.setItem(clockKey,JSON.stringify(next));}catch{setError('無法儲存計時器狀態。');}setClock(next);}
  function changeSettings(next:AlarmSettings){settingsRef.current=next;setSettings(next);try{localStorage.setItem(settingsKey,JSON.stringify(next));}catch{setAudioError('無法儲存提醒設定。');}if(next.sound){void getPlayer().unlock().catch(()=>undefined);}}
  function findTone(tone:string){return customRef.current.find(r=>r.id===tone);}
  function stopPreview(){previewTicket.current++;setPreviewing(false);player.current?.stop();}
  function preview(){
    if(previewing){stopPreview();return;}
    const ticket=++previewTicket.current;setAudioError('');setPreviewing(true);
    const tone=settingsRef.current.tone,custom=findTone(tone);
    if(tone.startsWith('custom-')&&!custom){setPreviewing(false);setAudioError('這個自訂鈴聲尚未讀取或已不存在。');return;}
    void getPlayer().play(tone,custom,true,()=>{if(ticket===previewTicket.current)setPreviewing(false);}).then(started=>{if(!started&&ticket===previewTicket.current)setPreviewing(false);}).catch(e=>{if(ticket===previewTicket.current){setPreviewing(false);setAudioError((e as Error).message||'無法播放提示音。');}});
  }
  function stopVibration(){if(vibrationTimer.current!==null)clearInterval(vibrationTimer.current);if(vibrationStop.current!==null)clearTimeout(vibrationStop.current);vibrationTimer.current=null;vibrationStop.current=null;if(hasVibration())try{navigator.vibrate(0);}catch{}}
  function stopAlarm(){alertTicket.current++;stopVibration();player.current?.stop();setAlarmPlaying(false);setCompleted(null);}
  function showAlarm(next:Completed){
    // Avoid duplicate ringing if the same persisted countdown was opened in another tab.
    try{if(localStorage.getItem(alertKey)===next.id)return;localStorage.setItem(alertKey,next.id);}catch{}
    const ticket=++alertTicket.current;stopPreview();stopVibration();setAlarmAudioIssue('');setAlarmPlaying(false);setCompleted(next);
    const prefs=settingsRef.current;
    if(prefs.vibration&&hasVibration()){
      const pulse=()=>{try{navigator.vibrate([250,130,250,130,400]);}catch{}};
      pulse();vibrationTimer.current=window.setInterval(pulse,2800);vibrationStop.current=window.setTimeout(stopVibration,60000);
    }
    if(prefs.sound){
      const custom=findTone(prefs.tone),tone=prefs.tone.startsWith('custom-')&&!custom?'soft':prefs.tone;
      void getPlayer().play(tone,custom,false,()=>{if(ticket===alertTicket.current)setAlarmPlaying(false);}).then(started=>{if(ticket===alertTicket.current&&started)setAlarmPlaying(true);}).catch(()=>{if(ticket===alertTicket.current)setAlarmAudioIssue('裝置未允許自動播放，請確認媒體音量或先在提醒設定試聽。');});
    }
  }
  function startPause(){
    const c=clockRef.current;if(c.endAt!==null){update({...c,endAt:null,remaining:Math.max(0,Math.ceil((c.endAt-Date.now())/1000))});return;}
    if(c.remaining<=0||!tools.ready)return;stopPreview();stopAlarm();setDone(false);setNow(Date.now());
    if(settingsRef.current.sound)void getPlayer().unlock().catch(()=>undefined);
    update({...c,endAt:Date.now()+c.remaining*1000});
  }
  function reset(){const c=clockRef.current;stopAlarm();stopPreview();setDone(false);update(fresh(c.mode,c.durationSeconds));}
  useEffect(()=>{let active=true;void readCustomTones().then(rows=>{if(active){customRef.current=rows;setCustomTones(rows);}}).catch(e=>{if(active)setAudioError((e as Error).message);}).finally(()=>{if(active)setTonesReady(true);});return()=>{active=false;};},[]);
  useEffect(()=>()=>{stopVibration();player.current?.dispose();},[]);
  useEffect(()=>{if(!running)return;const tick=()=>setNow(Date.now());tick();const interval=window.setInterval(tick,250);window.addEventListener('focus',tick);document.addEventListener('visibilitychange',tick);return()=>{clearInterval(interval);window.removeEventListener('focus',tick);document.removeEventListener('visibilitychange',tick);};},[running]);
  useEffect(()=>{
    if(!tools.ready||!running||left>0||finished.current===clock.id)return;
    finished.current=clock.id;
    const ended=clock;showAlarm({id:ended.id,mode:ended.mode,durationSeconds:ended.durationSeconds});
    const finish=async()=>{try{if(ended.mode==='focus')await tools.save('focus',{title:'專注',date:localDate(new Date(ended.endAt!)),durationSeconds:ended.durationSeconds,minutes:ended.durationSeconds/60},undefined,ended.id);if(clockRef.current.id===ended.id){update(fresh(ended.mode,ended.durationSeconds));setDone(true);}}catch(e){setError('專注紀錄未儲存：'+(e as Error).message);finished.current='';}};void finish();
  },[left,running,tools.ready,clock.id]);
  async function importTones(files:File[]){
    setAudioError('');if(!files.length)return;
    if(customRef.current.length+files.length>maxCustomTones)throw Error('自訂鈴聲最多可保留 '+maxCustomTones+' 個。');
    const additions:CustomTone[]=[];
    for(const file of files){
      if(!file.size||file.size>maxAudioBytes)throw Error('每個鈴聲檔案須為 8 MB 以下的音訊。');
      if(!file.type.startsWith('audio/')&&!/\.(mp3|m4a|m4r|wav|aac|ogg|opus|flac|aif|aiff)$/i.test(file.name))throw Error('請選擇音訊檔案。');
      // Decode once to reject corrupt or unsupported files before storing them.
      await getPlayer().decode(file);
      additions.push({id:'custom-'+crypto.randomUUID(),name:file.name,blob:file});
    }
    await writeTones(store=>{for(const tone of additions)store.put(tone);});
    const next=[...customRef.current,...additions];customRef.current=next;setCustomTones(next);
    stopPreview();changeSettings({...settingsRef.current,tone:additions[additions.length-1].id,sound:true});
  }
  async function deleteTone(tone:CustomTone){await writeTones(store=>store.delete(tone.id));const next=customRef.current.filter(r=>r.id!==tone.id);customRef.current=next;setCustomTones(next);player.current?.forget(tone.blob);if(settingsRef.current.tone===tone.id){stopPreview();changeSettings({...settingsRef.current,tone:'soft'});}}
  const value:TimerContext={clock,clockRef,update,running,left,done,setDone,error,startPause,reset,settings,changeSettings,customTones,tonesReady,audioError,importTones,deleteTone,preview,stopPreview,previewing};
  return <Context.Provider value={value}>{children}{completed&&<Modal title={completed.mode==='focus'?'專注時間到！':'休息時間結束！'} onClose={stopAlarm}>
    <div className="modal-body focus-alarm-result"><div className={'focus-alarm-bell '+(alarmPlaying?'ringing':'')}><BellRing/></div><h3>{describeTime(completed.durationSeconds)}</h3><p className="subtle">{completed.mode==='focus'?'這段專注時間將加入專注紀錄。':'休息一下完成，準備開始下一段吧。'}</p>{settings.sound&&<span className="focus-alarm-state">{alarmPlaying?<><Volume2/>提示音播放中</>:<><VolumeX/>提示音未播放或已結束</>}</span>}<ErrorNotice error={alarmAudioIssue}/></div>
    <div className="modal-actions"><button className="primary focus-alarm-stop" onClick={stopAlarm}>停止提醒</button></div>
  </Modal>}</Context.Provider>;
}
