import {useEffect,useRef,useState} from 'react';

type Phase='idle'|'requesting'|'recording'|'stopping';
type Clip={blob:Blob;seconds:number};
type Capture={stream?:MediaStream;recorder?:MediaRecorder;chunks:Blob[];started:number;timer?:number;ticker?:number;previousMode?:string;context?:AudioContext;source?:MediaStreamAudioSourceNode;processor?:ScriptProcessorNode;gain?:GainNode;pcm?:Float32Array[];frames?:number;peak?:number;strategy?:'native'|'pcm'};
const appleMobile=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
export const iosStandalone=appleMobile&&((navigator as Navigator&{standalone?:boolean}).standalone===true||window.matchMedia('(display-mode: standalone)').matches);
function audioSession(){return (navigator as unknown as {audioSession?:{type:string}}).audioSession;}
export function getVoiceAudioMode(){return audioSession()?.type;}
/** Safari can keep its speech/receiver volume profile after mic capture. */
export function setVoiceAudioMode(mode:string){
  try{const session=audioSession();if(session)session.type=mode;}catch{/* Audio Session API is optional. */}
}
const maxSeconds=180;
function release(c:Capture){
  window.clearTimeout(c.timer);window.clearInterval(c.ticker);
  c.stream?.getTracks().forEach(track=>track.stop());
  try{c.source?.disconnect();c.processor?.disconnect();c.gain?.disconnect();}catch{/* already disconnected */}
  if(c.context)void c.context.close().catch(()=>undefined);
  if(c.previousMode!==undefined&&audioSession()?.type==='play-and-record')setVoiceAudioMode(c.previousMode);
}
function recordingError(error:unknown){
  const name=(error as {name?:string})?.name;
  if(name==='NotAllowedError'||name==='PermissionDeniedError'||name==='SecurityError')return '麥克風權限未開啟。請允許這個網頁 APP 使用麥克風，或改用下方 iPhone 鍵盤聽寫。';
  if(name==='NotFoundError'||name==='DevicesNotFoundError')return '找不到可用的麥克風。請檢查裝置或改用鍵盤聽寫。';
  if(name==='NotReadableError'||name==='TrackStartError')return '麥克風可能正被其他 APP 使用。請關閉其他錄音後重試。';
  return '無法開始錄音，請重試或用下方鍵盤聽寫。';
}
export function useVoiceRecorder(){
  const [phase,setPhase]=useState<Phase>('idle'),[seconds,setSeconds]=useState(0),[clip,setClip]=useState<Clip|null>(null),[error,setError]=useState(''),[level,setLevel]=useState(0),[inputStatus,setInputStatus]=useState('');
  const capture=useRef<Capture|null>(null),preferPcm=useRef(false);
  const Ctx=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  const supported=(typeof MediaRecorder==='function'||!!Ctx)&&typeof navigator.mediaDevices?.getUserMedia==='function';
  function abandon(c:Capture){
    if(capture.current===c)capture.current=null;
    if(c.recorder&&c.recorder.state!=='inactive')try{c.recorder.stop();}catch{/* already ended */}
    release(c);
  }
  function finish(c:Capture,message=''){
    if(capture.current!==c)return;
    capture.current=null;
    const length=Math.max(0,Math.round((Date.now()-c.started)/1000));
    let blob=new Blob(c.chunks,{type:c.chunks.find(part=>part.type)?.type||c.recorder?.mimeType||'audio/mp4'});
    // Prefer live-captured WAV on Apple devices when enough samples actually arrived.
    if(c.context&&c.pcm&&c.frames&&c.frames/c.context.sampleRate>=Math.max(.15,length*.7)&&(c.peak??0)>.002){
      if(appleMobile||!blob.size)blob=pcmWav(c.pcm,c.frames,c.context.sampleRate);
    }
    release(c);setPhase('idle');setLevel(0);setInputStatus('');
    if(blob.size){setClip({blob,seconds:length});setError(message);}
    else {
      if(iosStandalone)preferPcm.current=c.strategy!=='pcm';
      setError(message||(iosStandalone?'主畫面 APP 這次沒有收到音訊。再按一次開始錄音，將切換另一種錄音引擎；也可使用 iPhone 原生聽寫。':'這段錄音沒有收到音訊，請重新錄音或改用鍵盤聽寫。'));
    }
  }
  function stop(){
    const c=capture.current;if(!c)return;
    if(!c.stream){abandon(c);setPhase('idle');setError('已取消麥克風要求。');return;}
    if(!c.recorder){finish(c);return;}
    window.clearTimeout(c.timer);window.clearInterval(c.ticker);
    setPhase('stopping');
    c.timer=window.setTimeout(()=>finish(c,'錄音已停止，請確認收到的內容。'),5000);
    if(c.recorder.state!=='inactive')try{c.recorder.stop();}catch{finish(c,'錄音已停止，請確認收到的內容。');}
  }
  async function start(){
    if(!supported||capture.current||clip)return;
    setError('');setSeconds(0);setLevel(0);setInputStatus('');setPhase('requesting');
    // On iOS Home Screen, avoid competing capture pipelines. Retry with the other engine if the first produces no audio.
    const strategy=iosStandalone?(Ctx&& (preferPcm.current||typeof MediaRecorder!=='function')?'pcm':'native'):undefined;
    const c:Capture={chunks:[],started:0,previousMode:audioSession()?.type,strategy};capture.current=c;
    // Request the mic inside the real tap; don't change the audio session before permission.
    c.timer=window.setTimeout(()=>{
      if(capture.current===c){abandon(c);setPhase('idle');setError('尚未取得麥克風。請確認權限或改按鍵盤聽寫。');}
    },15000);
    try{
      if(iosStandalone)setVoiceAudioMode('play-and-record');
      const pending=navigator.mediaDevices.getUserMedia({audio:true,video:false});
      // Unlock Web Audio while the click is still active, in parallel with the native permission request.
      if(Ctx&&strategy!=='native'){try{c.context=new Ctx();void c.context.resume().catch(()=>undefined);}catch{/* MediaRecorder remains available */}}
      const stream=await pending;
      if(capture.current!==c){stream.getTracks().forEach(track=>track.stop());return;}
      c.stream=stream;window.clearTimeout(c.timer);
      const track=stream.getAudioTracks()[0];if(!track||track.readyState!=='live')throw new DOMException('No active track','NotFoundError');
      setVoiceAudioMode('play-and-record');
      const trackStatus=()=>{if(capture.current===c)setInputStatus(track.muted?'麥克風目前未傳入聲音，請檢查權限或其他錄音程式。':'');};
      track.onmute=trackStatus;track.onunmute=trackStatus;track.onended=()=>{if(capture.current===c)stop();};trackStatus();
      if(c.context){try{
        c.pcm=[];c.frames=0;c.peak=0;
        c.source=c.context.createMediaStreamSource(stream);c.processor=c.context.createScriptProcessor(4096,1,1);c.gain=c.context.createGain();c.gain.gain.value=0;
        let last=0;c.processor.onaudioprocess=e=>{if(capture.current!==c)return;const samples=e.inputBuffer.getChannelData(0);let peak=0;for(const x of samples)peak=Math.max(peak,Math.abs(x));c.peak=Math.max(c.peak??0,peak);if((c.frames??0)<c.context!.sampleRate*maxSeconds){c.pcm!.push(new Float32Array(samples));c.frames=(c.frames??0)+samples.length;}if(Date.now()-last>100){last=Date.now();setLevel(Math.min(1,peak*5));}};
        c.source.connect(c.processor);c.processor.connect(c.gain);c.gain.connect(c.context.destination);void c.context.resume().catch(()=>undefined);
      }catch{/* Browser recorder is the fallback. */}}
      const formats=appleMobile?['audio/mp4','audio/webm;codecs=opus','audio/webm']:['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'];
      const mime=typeof MediaRecorder==='function'?formats.find(type=>MediaRecorder.isTypeSupported?.(type)):undefined;
      let recorder:MediaRecorder|undefined;
      if(typeof MediaRecorder==='function'&&strategy!=='pcm'){try{recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);}catch{try{recorder=new MediaRecorder(stream);}catch{/* PCM fallback */}}}
      c.recorder=recorder;
      if(!recorder&&!c.processor)throw Error('No recording support');
      if(recorder){
      recorder.ondataavailable=event=>{if(capture.current===c&&event.data.size)c.chunks.push(event.data);};
      recorder.onstop=()=>finish(c);
      recorder.onerror=()=>{if(capture.current===c){if(recorder!.state!=='inactive')stop();else finish(c,'錄音中斷，請確認收到的內容。');}};
      // On iOS, request one complete finalized file instead of fragmented MP4 chunks.
      try{if(appleMobile)recorder.start();else recorder.start(1000);}catch{c.recorder=undefined;if(!c.processor)throw Error('Recorder could not start');}
      }
      c.started=Date.now();
      setPhase('recording');
      c.ticker=window.setInterval(()=>{if(capture.current===c)setSeconds(Math.min(maxSeconds,Math.floor((Date.now()-c.started)/1000)));},250);
      c.timer=window.setTimeout(()=>{if(capture.current===c)stop();},maxSeconds*1000);
    }catch(err){
      if(capture.current===c){if(iosStandalone)preferPcm.current=c.strategy!=='pcm';abandon(c);setPhase('idle');setError(recordingError(err));}
    }
  }
  useEffect(()=>{
    const visibility=()=>{if(document.hidden&&capture.current?.stream&&capture.current.started)stop();};
    document.addEventListener('visibilitychange',visibility);
    return ()=>{document.removeEventListener('visibilitychange',visibility);if(capture.current)abandon(capture.current);};
  },[]);
  return {supported,phase,seconds,clip,error,level,inputStatus,engine:capture.current?.strategy,start,stop,tryAlternate:()=>{if(iosStandalone)preferPcm.current=!preferPcm.current;setClip(null);setError('');},importFile:(file:File)=>{if(capture.current)return;setError('');if(file.size>20*1024*1024){setError('音檔超過 20 MB，請選擇較短的錄音。');return;}if(!file.size||!(/audio\//.test(file.type)||/\.(wav|m4a|mp3|mp4|webm|ogg|flac)$/i.test(file.name))){setError('請選擇有效的音訊檔。');return;}setClip({blob:file,seconds:0});},clear:()=>{setClip(null);setError('');}};
}

function pcmWav(chunks:Float32Array[],frames:number,rate:number):Blob{
  const length=Math.min(frames,Math.round(rate*maxSeconds)),buffer=new ArrayBuffer(44+length*2),v=new DataView(buffer);
  const tag=(at:number,t:string)=>{for(let i=0;i<t.length;i++)v.setUint8(at+i,t.charCodeAt(i));};
  tag(0,'RIFF');v.setUint32(4,36+length*2,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,length*2,true);
  let i=0;for(const chunk of chunks){for(const x of chunk){if(i>=length)break;v.setInt16(44+2*i++,Math.round(Math.max(-1,Math.min(1,x))*32767),true);}}
  return new Blob([buffer],{type:'audio/wav'});
}
/** Convert the browser-specific recording format into 16 kHz mono PCM WAV.
 * The bounded capture size keeps the inline request reasonably small. */
export async function recordingAsWav(blob:Blob):Promise<Blob>{
  const OfflineCtx=window.OfflineAudioContext||(window as unknown as {webkitOfflineAudioContext?:typeof OfflineAudioContext}).webkitOfflineAudioContext;
  const Ctx=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  let ctx:AudioContext|undefined;
  let buffer:AudioBuffer;
  try{
    const bytes=await blob.arrayBuffer();
    // Offline decoding avoids starting an output audio session on iPhone.
    if(OfflineCtx){try{const offline=new OfflineCtx(1,1,44100);buffer=await offline.decodeAudioData(bytes.slice(0));}
      catch{if(!Ctx)throw Error('無法解碼音訊');ctx=new Ctx();buffer=await ctx.decodeAudioData(bytes);}}
    else{if(!Ctx)throw Error('無法解碼音訊');ctx=new Ctx();buffer=await ctx.decodeAudioData(bytes);}
  }catch{throw Error('無法讀取這段錄音，請重新錄製。');}
  finally{if(ctx)try{await ctx.close();}catch{/* already closed */}}
  if(buffer.duration>maxSeconds+1)throw Error('音檔超過 3 分鐘，請先分段再轉文字。');
  const rate=16000,length=Math.round(buffer.duration*rate);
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
export async function checkRecording(wav:Blob){
  const bytes=await wav.arrayBuffer(),view=new DataView(bytes);let peak=0;
  for(let i=44;i+1<view.byteLength;i+=2)peak=Math.max(peak,Math.abs(view.getInt16(i,true))/32768);
  return peak<.003;
}
export async function base64Audio(blob:Blob):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>{const result=String(reader.result);resolve(result.slice(result.indexOf(',')+1));};
    reader.onerror=()=>reject(Error('無法讀取錄音，請保留原稿再試。'));
    reader.readAsDataURL(blob);
  });
}
