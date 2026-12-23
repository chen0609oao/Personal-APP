import {useEffect,useRef,useState} from 'react';

type Phase='idle'|'requesting'|'recording'|'stopping';
type Clip={blob:Blob;seconds:number};
type Capture={stream?:MediaStream;recorder?:MediaRecorder;chunks:Blob[];started:number;timer?:number;ticker?:number};
const maxSeconds=180;
function release(c:Capture){
  window.clearTimeout(c.timer);window.clearInterval(c.ticker);
  c.stream?.getTracks().forEach(track=>track.stop());
}
function recordingError(error:unknown){
  const name=(error as {name?:string})?.name;
  if(name==='NotAllowedError'||name==='PermissionDeniedError'||name==='SecurityError')return '麥克風權限未開啟。請允許這個網頁 APP 使用麥克風，或改用下方 iPhone 鍵盤聽寫。';
  if(name==='NotFoundError'||name==='DevicesNotFoundError')return '找不到可用的麥克風。請檢查裝置或改用鍵盤聽寫。';
  if(name==='NotReadableError'||name==='TrackStartError')return '麥克風可能正被其他 APP 使用。請關閉其他錄音後重試。';
  return '無法開始錄音，請重試或用下方鍵盤聽寫。';
}
export function useVoiceRecorder(){
  const [phase,setPhase]=useState<Phase>('idle'),[seconds,setSeconds]=useState(0),[clip,setClip]=useState<Clip|null>(null),[error,setError]=useState('');
  const capture=useRef<Capture|null>(null);
  const supported=typeof MediaRecorder==='function'&&typeof navigator.mediaDevices?.getUserMedia==='function';
  function abandon(c:Capture){
    if(capture.current===c)capture.current=null;
    if(c.recorder&&c.recorder.state!=='inactive')try{c.recorder.stop();}catch{/* already ended */}
    release(c);
  }
  function finish(c:Capture,message=''){
    if(capture.current!==c)return;
    capture.current=null;
    const length=Math.max(0,Math.round((Date.now()-c.started)/1000));
    const blob=new Blob(c.chunks,{type:c.recorder?.mimeType||c.chunks[0]?.type||'audio/mp4'});
    release(c);setPhase('idle');
    if(blob.size){setClip({blob,seconds:length});setError(message);}
    else setError(message||'這段錄音沒有收到音訊，請重新錄音或改用鍵盤聽寫。');
  }
  function stop(){
    const c=capture.current;if(!c)return;
    if(!c.recorder){abandon(c);setPhase('idle');setError('已取消麥克風要求。');return;}
    window.clearTimeout(c.timer);window.clearInterval(c.ticker);
    setPhase('stopping');
    c.timer=window.setTimeout(()=>finish(c,'錄音已停止，請確認收到的內容。'),5000);
    if(c.recorder.state!=='inactive')try{c.recorder.stop();}catch{finish(c,'錄音已停止，請確認收到的內容。');}
  }
  async function start(){
    if(!supported||capture.current||clip)return;
    setError('');setSeconds(0);setPhase('requesting');
    const c:Capture={chunks:[],started:0};capture.current=c;
    c.timer=window.setTimeout(()=>{
      if(capture.current===c){abandon(c);setPhase('idle');setError('尚未取得麥克風。請確認權限或改按鍵盤聽寫。');}
    },25000);
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
      if(capture.current!==c){stream.getTracks().forEach(track=>track.stop());return;}
      c.stream=stream;window.clearTimeout(c.timer);
      const mime=['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported?.(type));
      const recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);c.recorder=recorder;
      recorder.ondataavailable=event=>{if(capture.current===c&&event.data.size)c.chunks.push(event.data);};
      recorder.onstop=()=>finish(c);
      recorder.onerror=()=>{if(capture.current===c){if(recorder.state!=='inactive')stop();else finish(c,'錄音中斷，請確認收到的內容。');}};
      c.started=Date.now();recorder.start(1000);setPhase('recording');
      c.ticker=window.setInterval(()=>{if(capture.current===c)setSeconds(Math.min(maxSeconds,Math.floor((Date.now()-c.started)/1000)));},250);
      c.timer=window.setTimeout(()=>{if(capture.current===c)stop();},maxSeconds*1000);
    }catch(err){
      if(capture.current===c){abandon(c);setPhase('idle');setError(recordingError(err));}
    }
  }
  useEffect(()=>{
    const visibility=()=>{if(document.hidden)stop();};
    document.addEventListener('visibilitychange',visibility);
    return ()=>{document.removeEventListener('visibilitychange',visibility);if(capture.current)abandon(capture.current);};
  },[]);
  return {supported,phase,seconds,clip,error,start,stop,clear:()=>{setClip(null);setError('');}};
}

/** Convert the browser-specific recording format into 16 kHz mono PCM WAV.
 * The bounded capture size keeps the inline request reasonably small. */
export async function recordingAsWav(blob:Blob):Promise<Blob>{
  const Ctx=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  if(!Ctx)throw new Error('這個裝置無法轉換錄音格式，請改用鍵盤聽寫。');
  const ctx=new Ctx();
  let buffer:AudioBuffer;
  try{buffer=await ctx.decodeAudioData(await blob.arrayBuffer());}
  catch{throw Error('無法讀取這段錄音，請重新錄製。');}
  finally{try{await ctx.close();}catch{/* already closed */}}
  const rate=16000,length=Math.min(maxSeconds*rate,Math.round(buffer.duration*rate));
  if(!length)throw Error('錄音沒有可辨識的音訊，請重錄。');
  const bytes=new ArrayBuffer(44+length*2),view=new DataView(bytes);
  const tag=(offset:number,value:string)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));};
  tag(0,'RIFF');view.setUint32(4,36+length*2,true);tag(8,'WAVE');tag(12,'fmt ');view.setUint32(16,16,true);
  view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);tag(36,'data');view.setUint32(40,length*2,true);
  const channels=Array.from({length:buffer.numberOfChannels},(_,index)=>buffer.getChannelData(index));
  for(let i=0;i<length;i++){
    const at=i*buffer.sampleRate/rate,from=Math.min(buffer.length-1,Math.floor(at)),to=Math.min(buffer.length-1,from+1),part=at-Math.floor(at);
    let value=0;for(const channel of channels)value+=channel[from]*(1-part)+channel[to]*part;
    value=Math.max(-1,Math.min(1,value/channels.length));
    view.setInt16(44+i*2,value<0?value*32768:value*32767,true);
  }
  return new Blob([bytes],{type:'audio/wav'});
}
export async function base64Audio(blob:Blob):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>{const result=String(reader.result);resolve(result.slice(result.indexOf(',')+1));};
    reader.onerror=()=>reject(Error('無法讀取錄音，請保留原稿再試。'));
    reader.readAsDataURL(blob);
  });
}
