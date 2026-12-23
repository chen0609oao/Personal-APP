import { useEffect, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowDown, ArrowUp, Check, Grip, Minus, Plus, RectangleHorizontal, Square } from 'lucide-react';
import { Modal } from '../components/common';

export type WidgetSize = 'small' | 'wide';
export type WidgetGroup = 'top' | 'bottom';
export type WidgetDrag = {id:string; group:WidgetGroup|null; target:string|null};
const defaultGroup=(id:string):WidgetGroup=>id.startsWith('day:')?'top':'bottom';
type Preferences = { sizes: Record<string, WidgetSize>; hiddenTools: string[]; order: Record<WidgetGroup, string[]> };
const preferenceKey = 'personal-life-home-widgets-v1';
const defaults = (): Preferences => ({sizes:{},hiddenTools:[],order:{top:[],bottom:[]}});
const strings = (value: unknown): string[] => Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string'))] : [];
function readPreferences(): Preferences {
  try {
    const input = JSON.parse(localStorage.getItem(preferenceKey) || 'null');
    if (!input || typeof input !== 'object') return defaults();
    const sizes: Record<string, WidgetSize> = Object.create(null);
    for (const [id, size] of Object.entries(input.sizes || {})) if (size === 'small' || size === 'wide') sizes[id] = size;
    return {sizes, hiddenTools:strings(input.hiddenTools),order:{top:strings(input.order?.top??input.order?.days),bottom:strings(input.order?.bottom??input.order?.tools)}};
  } catch { return defaults(); }
}
/** Only home presentation preferences; tool availability and records remain untouched. */
export function useHomeWidgets() {
  const [prefs, setPrefs] = useState(readPreferences);
  const current = useRef(prefs);
  const [error, setError] = useState('');
  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (event.key === preferenceKey) { current.current = readPreferences(); setPrefs(current.current); }
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  function commit(update: (old: Preferences) => Preferences) {
    const next = update(current.current);
    current.current = next;
    setPrefs(next);
    try { localStorage.setItem(preferenceKey, JSON.stringify(next)); setError(''); }
    catch { setError('目前無法儲存首頁版面設定，重新開啟後可能恢復原狀。'); }
  }
  return {
    error,
    size: (id:string):WidgetSize => prefs.sizes[id] || 'small',
    hidden: (id:string) => prefs.hiddenTools.includes(id),
    resize: (id:string,size:WidgetSize) => commit(old=>({...old,sizes:{...old.sizes,[id]:size}})),
    hide: (id:string) => commit(old=>({...old,hiddenTools:[...new Set([...old.hiddenTools,id])]})),
    show: (id:string,size:WidgetSize) => commit(old=>({...old,hiddenTools:old.hiddenTools.filter(key=>key!==id),sizes:{...old.sizes,[id]:size}})),
    ordered: <T extends {id:string}>(group:WidgetGroup,items:T[]):T[] => {
      const inGroup=(id:string)=>prefs.order.top.includes(id)?'top':prefs.order.bottom.includes(id)?'bottom':defaultGroup(id);
      items=items.filter(item=>inGroup(item.id)===group);
      const map = new Map(items.map(item=>[item.id,item]));
      const known = prefs.order[group].flatMap(id=>map.has(id)?[map.get(id)!]:[]);
      const present = new Set(known.map(item=>item.id));
      return [...known,...items.filter(item=>!present.has(item.id))];
    },
    move: (group:WidgetGroup,ids:string[],from:string,to?:string) => {
      if(from===to)return;
      const end=to?ids.indexOf(to):ids.length;
      if(to&&end<0)return;
      const next=ids.filter(id=>id!==from);next.splice(Math.min(end,next.length),0,from);
      commit(old=>{
        const other=group==='top'?'bottom':'top';
        return {...old,order:{...old.order,[group]:[...next,...old.order[group].filter(id=>!next.includes(id))],[other]:old.order[other].filter(id=>id!==from)}};
      });
    }
  };
}

export type HomeWidget = { id:string; title:string; size:WidgetSize; content:ReactNode; onRemove:()=>void; onResize:(size:WidgetSize)=>void };
function WidgetFrame({widget,editing,onEdit,dragging,target,onDrag,onKeyMove,busy,group,onTransfer}: {
  widget:HomeWidget;editing:boolean;onEdit:()=>void;dragging:boolean;target:boolean;
  onDrag:(event:ReactPointerEvent<HTMLButtonElement>)=>void;onKeyMove:(direction:number)=>void;busy:boolean;group:WidgetGroup;onTransfer:()=>void;
}) {
  const hold=useRef<ReturnType<typeof setTimeout>|null>(null), origin=useRef<{id:number;x:number;y:number}|null>(null), longPressed=useRef(false);
  const cancel=()=>{if(hold.current!==null)clearTimeout(hold.current);hold.current=null;origin.current=null;};
  useEffect(()=>()=>{if(hold.current!==null)clearTimeout(hold.current);},[]);
  function start(e:ReactPointerEvent<HTMLDivElement>){
    if(editing||!e.isPrimary||e.button!==0)return;
    cancel();longPressed.current=false;origin.current={id:e.pointerId,x:e.clientX,y:e.clientY};
    hold.current=setTimeout(()=>{hold.current=null;longPressed.current=true;onEdit();},500);
  }
  function move(e:ReactPointerEvent<HTMLDivElement>){
    const g=origin.current;
    if(g&&g.id===e.pointerId&&Math.hypot(e.clientX-g.x,e.clientY-g.y)>10)cancel();
  }
  const next=widget.size==='small'?'wide':'small';
  return <div className="home-widget" data-home-widget-id={widget.id} data-size={widget.size} data-editing={editing}
    data-dragging={dragging} data-drop-target={target}>
    {editing&&<div className="home-widget-controls">
      <button type="button" className="home-widget-remove" aria-label={'從首頁移除 '+widget.title} title="從首頁移除（保留紀錄）" disabled={busy||dragging} onClick={widget.onRemove}><Minus/></button>
      <button type="button" className="home-widget-size" aria-label={widget.title+' 改為'+(next==='wide'?'橫向':'小方形')} title={next==='wide'?'改為橫向':'改為小方形'} disabled={busy||dragging} onClick={()=>widget.onResize(next)}>{widget.size==='wide'?<RectangleHorizontal/>:<Square/>}<span>{widget.size==='wide'?'橫':'小'}</span></button>
      <button type="button" className="home-widget-grip" title="拖曳排序" aria-label={'拖曳排序 '+widget.title} disabled={busy} onPointerDown={onDrag}
        onKeyDown={e=>{if(['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].includes(e.key)){e.preventDefault();onKeyMove(e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1);}}}><Grip/></button>
      <button type="button" className="home-widget-transfer" disabled={busy||dragging} onClick={onTransfer} aria-label={widget.title+' 移到'+(group==='top'?'下方':'上方')}>{group==='top'?<ArrowDown/>:<ArrowUp/>}移到{group==='top'?'下方':'上方'}</button>
    </div>}
    <div className="home-widget-content" onPointerDown={start} onPointerMove={move} onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel}
      onContextMenu={e=>{e.preventDefault();cancel();longPressed.current=true;onEdit();}}
      onClickCapture={e=>{if(editing||longPressed.current){e.preventDefault();e.stopPropagation();longPressed.current=false;}}}>
      {widget.content}
    </div>
  </div>;
}
export function HomeWidgetGrid({items,label,group,editing,onEdit,onMove,drag,onDragChange,busy=false}:{items:HomeWidget[];label:string;group:WidgetGroup;editing:boolean;onEdit:()=>void;onMove:(from:string,group:WidgetGroup,to?:string)=>void;drag:WidgetDrag|null;onDragChange:(value:WidgetDrag|null)=>void;busy?:boolean}){
  const release=useRef<()=>void>(()=>{}),active=useRef<{id:string;pointer:number;x:number;y:number;group:WidgetGroup|null;target:string|null}|null>(null),frame=useRef(0);
  useEffect(()=>()=>{release.current();cancelAnimationFrame(frame.current);},[]);
  function start(event:ReactPointerEvent<HTMLButtonElement>,id:string){
    if(!editing||busy||event.button!==0||!event.isPrimary||active.current||drag)return;
    event.preventDefault();
    const pointer=event.pointerId;active.current={id,pointer,x:event.clientX,y:event.clientY,group:null,target:null};
    onDragChange({id,group:null,target:null});
    const update=()=>{
      const g=active.current;if(!g)return;
      const el=document.elementFromPoint(g.x,g.y);
      const zone=el?.closest<HTMLElement>('[data-home-widget-zone]');
      const at=el?.closest<HTMLElement>('[data-home-widget-id]')?.dataset.homeWidgetId;
      const nextGroup=zone?.dataset.homeWidgetZone;
      const next=nextGroup==='top'||nextGroup==='bottom'?nextGroup:null;
      const target=next&&at&&at!==id?at:null;
      if(g.group!==next||g.target!==target){g.group=next;g.target=target;onDragChange({id,group:next,target});}
    };
    const move=(e:PointerEvent)=>{if(e.pointerId!==pointer||!active.current)return;if(e.cancelable)e.preventDefault();active.current.x=e.clientX;active.current.y=e.clientY;update();};
    const finish=(e:PointerEvent)=>{
      if(e.pointerId!==pointer)return;
      const g=active.current;
      if(e.type!=='pointercancel'&&g){g.x=e.clientX;g.y=e.clientY;update();if(g.group&&(g.target||g.group!==group))onMove(id,g.group,g.target??undefined);}
      active.current=null;onDragChange(null);release.current();cancelAnimationFrame(frame.current);
    };
    window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',finish);
    release.current=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',finish);};
    const scroll=()=>{const g=active.current;if(!g)return;const edge=115,delta=Math.max(0,g.y-(innerHeight-edge))-Math.max(0,edge-g.y);if(delta){window.scrollBy(0,Math.sign(delta)*Math.min(14,Math.abs(delta)/8));update();}frame.current=requestAnimationFrame(scroll);};frame.current=requestAnimationFrame(scroll);
  }
  if(!items.length&&!editing)return null;
  return <section className="home-widget-grid" data-home-widget-zone={group} data-zone-editing={editing} data-zone-target={Boolean(drag?.group===group&&!drag.target)} aria-label={label}>
    {!items.length&&editing&&<div className="home-widget-empty-zone">將小工具拖到這裡，或點選「移到{group==='top'?'上方':'下方'}」。</div>}
    {items.map((widget,index)=><WidgetFrame key={widget.id} widget={widget} editing={editing} onEdit={onEdit}
    dragging={drag?.id===widget.id} target={drag?.target===widget.id} onDrag={e=>start(e,widget.id)} onKeyMove={direction=>{const to=items[index+direction];if(to)onMove(widget.id,group,to.id);}} busy={busy||Boolean(drag&&drag.id!==widget.id)} group={group} onTransfer={()=>onMove(widget.id,group==='top'?'bottom':'top')}/>)}
  </section>;
}
export type AddWidgetOption = {id:string;title:string;description?:string;icon:ReactNode;onAdd:(size:WidgetSize)=>void|Promise<void>};
export function AddHomeWidgetDialog({options,onClose,busy,error,onManage,onDays}:{options:AddWidgetOption[];onClose:()=>void;busy:boolean;error:string;onManage:()=>void;onDays?:()=>void}){
  return <Modal title="新增首頁小工具" onClose={onClose}><div className="modal-body home-widget-picker">
    <p className="subtle">選擇要顯示的小工具，再選擇小方形或橫向大小。</p>
    {options.length?options.map(option=><div className="home-widget-option" key={option.id}>
      <div className="home-widget-option-heading">{option.icon}<div><strong>{option.title}</strong>{option.description&&<small>{option.description}</small>}</div></div>
      <div className="home-widget-size-options">
        <button type="button" disabled={busy} aria-label={'新增 '+option.title+' 小方形'} onClick={()=>void option.onAdd('small')}><Square/>小方形</button>
        <button type="button" disabled={busy} aria-label={'新增 '+option.title+' 橫向'} onClick={()=>void option.onAdd('wide')}><RectangleHorizontal/>橫向</button>
      </div>
    </div>):<p>目前沒有其他可新增的小工具。</p>}
    {error&&<p className="error-notice" role="alert">{error}</p>}
    <div className="home-widget-picker-actions"><button type="button" onClick={onManage} disabled={busy}>管理／啟用更多工具</button>{onDays&&<button type="button" onClick={onDays} disabled={busy}>前往重要日子</button>}</div>
  </div><div className="modal-actions"><button type="button" className="primary" onClick={onClose}>完成</button></div></Modal>;
}
export function HomeWidgetEditBar({onAdd,onDone}:{onAdd:()=>void;onDone:()=>void}){
  return <div className="home-widget-edit-bar" role="group" aria-label="首頁小工具編輯"><button type="button" onClick={onAdd}><Plus/>新增小工具</button><button type="button" className="primary" onClick={onDone}><Check/>完成</button></div>;
}
