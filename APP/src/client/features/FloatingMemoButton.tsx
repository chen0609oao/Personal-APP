import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { StickyNote } from 'lucide-react';

type Position = { x:number; y:number };
const storageKey = 'personal-life-floating-memo-position-v1';
const clamp = (value:number) => Math.max(0,Math.min(1,value));
const opacityKey = 'personal-life-floating-memo-opacity-v1';
const idleDelay = 3000;
const normalizeOpacity = (value:number) => Math.max(20, Math.min(100, Math.round(value / 5) * 5));
function readOpacity(){
  try { const raw=localStorage.getItem(opacityKey);if(raw!==null&&Number.isFinite(Number(raw)))return normalizeOpacity(Number(raw)); } catch { /* storage may be unavailable */ }
  return 45;
}
export function useFloatingMemoOpacity(){
  const [opacity,setOpacity]=useState(readOpacity),[error,setError]=useState('');
  useEffect(()=>{
    const update=(event:StorageEvent)=>{if(event.key===opacityKey)setOpacity(readOpacity());};
    window.addEventListener('storage',update);return ()=>window.removeEventListener('storage',update);
  },[]);
  function change(value:number){
    const next=normalizeOpacity(value);setOpacity(next);
    try{localStorage.setItem(opacityKey,String(next));setError('');}catch{setError('目前無法儲存透明度設定，重新開啟後可能恢復預設值。');}
  }
  return {opacity,change,error};
}
function visibleViewport(){
  const viewport=window.visualViewport;
  return {left:viewport?.offsetLeft??0,top:viewport?.offsetTop??0,width:viewport?.width??window.innerWidth,height:viewport?.height??window.innerHeight};
}
function dock({x,y}:Position):Position {
  return {x:x<.5?0:1,y:clamp(y)};
}
function initialPosition():Position {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (typeof saved?.x === 'number' && Number.isFinite(saved.x) && typeof saved?.y === 'number' && Number.isFinite(saved.y)) return dock(saved);
  } catch { /* storage may be unavailable */ }
  return {x:1,y:.76};
}

/** A fixed app-wide shortcut, with independent positioning and click/drag gestures. */
export function FloatingMemoButton({onOpen,opacity,open}:{onOpen:()=>void;opacity:number;open:boolean}){
  const [position,setPosition]=useState(initialPosition);
  const latest=useRef(position),rail=useRef<HTMLDivElement>(null);
  const gesture=useRef<{id:number;startX:number;startY:number;offsetX:number;offsetY:number;moved:boolean}|null>(null);
  const suppressClick=useRef(false);
  const [dragging,setDragging]=useState(false),[awake,setAwake]=useState(true),[viewport,setViewport]=useState(visibleViewport);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  function stopIdle(){if(timer.current!==null)clearTimeout(timer.current);timer.current=null;}
  function wake(hold=false){
    stopIdle();setAwake(true);
    if(!hold)timer.current=setTimeout(()=>{timer.current=null;setAwake(false);},idleDelay);
  }
  useEffect(()=>{wake(open);return stopIdle;},[open]);
  useLayoutEffect(()=>{
    const update=()=>setViewport(visibleViewport());
    const visual=window.visualViewport;update();
    window.addEventListener('resize',update);visual?.addEventListener('resize',update);visual?.addEventListener('scroll',update);
    return ()=>{window.removeEventListener('resize',update);visual?.removeEventListener('resize',update);visual?.removeEventListener('scroll',update);};
  },[]);

  function update(next:Position){
    latest.current=next;
    setPosition(next);
  }
  function dockAndSave(next:Position){
    update(dock(next));
    try { localStorage.setItem(storageKey,JSON.stringify(latest.current)); } catch { /* retain position for current view */ }
  }
  function start(event:PointerEvent<HTMLButtonElement>){
    if(!event.isPrimary||event.button!==0||gesture.current)return;
    const bounds=rail.current?.getBoundingClientRect();
    if(!bounds)return;
    suppressClick.current=false;wake(true);
    const centerX=bounds.left+bounds.width*latest.current.x,centerY=bounds.top+bounds.height*latest.current.y;
    gesture.current={id:event.pointerId,startX:event.clientX,startY:event.clientY,offsetX:event.clientX-centerX,offsetY:event.clientY-centerY,moved:false};
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* older browser */ }
  }
  function move(event:PointerEvent<HTMLButtonElement>){
    const g=gesture.current,bounds=rail.current?.getBoundingClientRect();
    if(!g||g.id!==event.pointerId||!bounds)return;
    if(!g.moved){
      if(Math.hypot(event.clientX-g.startX,event.clientY-g.startY)<6)return;
      g.moved=true;suppressClick.current=true;setDragging(true);
    }
    event.preventDefault();
    update({
      x:bounds.width>0?clamp((event.clientX-g.offsetX-bounds.left)/bounds.width):.5,
      y:bounds.height>0?clamp((event.clientY-g.offsetY-bounds.top)/bounds.height):.5
    });
  }
  function finish(event:PointerEvent<HTMLButtonElement>){
    const g=gesture.current;
    if(!g||g.id!==event.pointerId)return;
    if(event.type==='pointerup')move(event);
    gesture.current=null;setDragging(false);wake();
    if(g.moved){suppressClick.current=true;dockAndSave(latest.current);}
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function moveWithKeyboard(event:KeyboardEvent<HTMLButtonElement>){
    wake();if(event.key==='Enter'||event.key===' '){suppressClick.current=false;return;}
    const directions:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const direction=directions[event.key],bounds=rail.current?.getBoundingClientRect();
    if(!direction||!bounds)return;
    event.preventDefault();
    dockAndSave({
      x:latest.current.x+direction[0],
      y:latest.current.y+direction[1]*24/Math.max(1,bounds.height)
    });
  }
  return createPortal(<div className="floating-memo-zone" style={{left:viewport.left,top:viewport.top,width:viewport.width,height:viewport.height}}><div className="floating-memo-rail" ref={rail}>
    <button type="button" className="floating-memo-button" aria-label="浮動備忘錄，點擊開啟，拖曳放開後自動靠邊" title="備忘錄 · 拖曳移動" aria-haspopup="dialog"
      style={{transition:!dragging&&awake&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ?'left 220ms ease-out, background var(--motion-fast), box-shadow var(--motion-fast)':undefined,
        left:position.x*100+'%',top:position.y*100+'%',opacity:awake||dragging||open?1:opacity/100}} data-dragging={dragging} data-awake={awake||dragging||open}
      onPointerEnter={event=>{if(event.pointerType==='mouse'&&!gesture.current)wake();}} onFocus={()=>wake()}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
      onKeyDown={moveWithKeyboard} onContextMenu={event=>event.preventDefault()}
      onClick={event=>{if(suppressClick.current){suppressClick.current=false;event.preventDefault();return;}suppressClick.current=false;wake();onOpen();}}
    ><StickyNote aria-hidden="true"/></button>
  </div></div>,document.body);
}
