import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { StickyNote } from 'lucide-react';

type Position = { x:number; y:number };
const storageKey = 'personal-life-floating-memo-position-v1';
const clamp = (value:number) => Math.max(0,Math.min(1,value));
function initialPosition():Position {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (typeof saved?.x === 'number' && Number.isFinite(saved.x) && typeof saved?.y === 'number' && Number.isFinite(saved.y)) return {x:clamp(saved.x),y:clamp(saved.y)};
  } catch { /* storage may be unavailable */ }
  return {x:1,y:.76};
}

/** A fixed home shortcut, with independent positioning and click/drag gestures. */
export function FloatingMemoButton({onOpen}:{onOpen:()=>void}){
  const [position,setPosition]=useState(initialPosition);
  const latest=useRef(position),rail=useRef<HTMLDivElement>(null);
  const gesture=useRef<{id:number;startX:number;startY:number;offsetX:number;offsetY:number;moved:boolean}|null>(null);
  const suppressClick=useRef(false);
  const [dragging,setDragging]=useState(false);

  function update(next:Position){
    latest.current=next;
    setPosition(next);
  }
  function save(){
    try { localStorage.setItem(storageKey,JSON.stringify(latest.current)); } catch { /* retain position for current view */ }
  }
  function start(event:PointerEvent<HTMLButtonElement>){
    if(!event.isPrimary||event.button!==0||gesture.current)return;
    const bounds=rail.current?.getBoundingClientRect();
    if(!bounds)return;
    suppressClick.current=false;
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
    if(event.type==='pointerup'&&Math.hypot(event.clientX-g.startX,event.clientY-g.startY)>=6)move(event);
    gesture.current=null;setDragging(false);
    if(g.moved){suppressClick.current=true;save();}
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function moveWithKeyboard(event:KeyboardEvent<HTMLButtonElement>){
    if(event.key==='Enter'||event.key===' '){suppressClick.current=false;return;}
    const directions:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    const direction=directions[event.key],bounds=rail.current?.getBoundingClientRect();
    if(!direction||!bounds)return;
    event.preventDefault();
    update({x:clamp(latest.current.x+direction[0]*24/Math.max(1,bounds.width)),y:clamp(latest.current.y+direction[1]*24/Math.max(1,bounds.height))});save();
  }
  return <div className="floating-memo-zone"><div className="floating-memo-rail" ref={rail}>
    <button type="button" className="floating-memo-button" aria-label="浮動備忘錄，點擊開啟或拖曳移動" title="首頁備忘錄 · 拖曳移動" aria-haspopup="dialog"
      style={{left:position.x*100+'%',top:position.y*100+'%'}} data-dragging={dragging}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
      onKeyDown={moveWithKeyboard} onContextMenu={event=>event.preventDefault()}
      onClick={event=>{if(suppressClick.current){suppressClick.current=false;event.preventDefault();return;}suppressClick.current=false;onOpen();}}
    ><StickyNote aria-hidden="true"/></button>
  </div></div>;
}
