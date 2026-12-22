import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { GripVertical, Eye, EyeOff, ChevronUp, ChevronDown, Download, Upload, Trash2 } from 'lucide-react';
import { GlassCard } from '../design/components';
import { ErrorNotice, useAsk } from '../components/common';
import { toolCatalog, defaultLayout, type ToolId, type ToolOption } from './catalog';
import { useTools } from './workspace';

const labels=new Map(toolCatalog.map(t=>[t.id,t]));
function move(items:ToolOption[],id:ToolId,to:number){const from=items.findIndex(t=>t.id===id);if(from===to||from<0||to<0||to>=items.length)return items;const copy=[...items];copy.splice(to,0,copy.splice(from,1)[0]);return copy;}

export function ToolManager(){
  const tools=useTools(),ask=useAsk();
  const [draft,setDraft]=useState<ToolOption[]>(tools.layout),[dragging,setDragging]=useState<ToolId|null>(null),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  const working=useRef(draft),drag=useRef<{id:ToolId;pointer:number;y:number}|null>(null),frame=useRef(0),release=useRef<()=>void>(()=>{}),list=useRef<HTMLDivElement>(null),file=useRef<HTMLInputElement>(null);
  useEffect(()=>{if(!drag.current){working.current=tools.layout;setDraft(tools.layout);}},[tools.layout]);
  useEffect(()=>()=>{cancelAnimationFrame(frame.current);release.current();},[]);
  function preview(next:ToolOption[]){working.current=next;setDraft(next);}
  function commit(next:ToolOption[]){preview(next);tools.changeLayout(next);}
  function moveAt(y:number){const active=drag.current;if(!active||!list.current)return;const rows=[...list.current.querySelectorAll<HTMLElement>('[data-tool-row]')];if(!rows.length)return;const from=rows.findIndex(row=>row.dataset.toolRow===active.id);if(from<0)return;const middle=(row:HTMLElement)=>{const r=row.getBoundingClientRect();return r.top+r.height/2;};let to=from;if(y<middle(rows[from])){for(let i=from-1;i>=0;i--){if(y<middle(rows[i]))to=i;else break;}}else{for(let i=from+1;i<rows.length;i++){if(y>middle(rows[i]))to=i;else break;}}const next=move(working.current,active.id,to);if(next!==working.current)preview(next);}
  function start(event:ReactPointerEvent<HTMLButtonElement>,id:ToolId){if(event.button!==0||!event.isPrimary)return;event.preventDefault();drag.current={id,pointer:event.pointerId,y:event.clientY};setDragging(id);cancelAnimationFrame(frame.current);
    const idPointer=event.pointerId;
    const onMove=(e:PointerEvent)=>{if(e.pointerId!==idPointer||!drag.current)return;e.preventDefault();drag.current.y=e.clientY;moveAt(e.clientY);};
    const finish=(e:PointerEvent)=>{if(e.pointerId!==idPointer||!drag.current)return;drag.current=null;cancelAnimationFrame(frame.current);release.current();setDragging(null);if(e.type==='pointercancel')preview(tools.layout);else commit(working.current);};
    window.addEventListener('pointermove',onMove,{passive:false});window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',finish);
    release.current=()=>{window.removeEventListener('pointermove',onMove);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',finish);};
    const scroll=()=>{const active=drag.current;if(!active)return;const y=active.y,zone=100;const top=Math.max(0,zone-y),bottom=Math.max(0,y-(window.innerHeight-zone));if(top||bottom){window.scrollBy(0,Math.sign(bottom-top)*Math.min(12,Math.abs(bottom-top)/9));moveAt(y);}frame.current=requestAnimationFrame(scroll);};frame.current=requestAnimationFrame(scroll);
  }
  const enabled=draft.filter(t=>t.enabled).length;
  async function backup(){setBusy(true);setStatus('');try{await tools.exportBackup();setStatus('新增工具與排序備份已下載。');}catch(e){setStatus((e as Error).message);}finally{setBusy(false);}}
  async function restore(value?:File){if(!value)return;if(!await ask({title:'還原新增工具備份？',message:'將取代目前新增工具的紀錄及排序，不影響原本的規劃、開銷、日記、健身、遊戲與備忘。',confirm:'還原',danger:true}))return;setBusy(true);setStatus('');try{await tools.restoreBackup(value);setStatus('新增工具備份已還原。');}catch(e){setStatus('無法還原：'+(e as Error).message);}finally{setBusy(false);if(file.current)file.current.value='';}}
  async function clear(){if(!await ask({title:'清空新增工具？',message:'刪除所有新增工具的紀錄（含相片）並恢復預設排序。原本的規劃、開銷、日記等紀錄不受影響。',confirm:'清空',danger:true}))return;setBusy(true);try{await tools.clearExtra();setStatus('新增工具資料已清空。');}catch(e){setStatus((e as Error).message);}finally{setBusy(false);}}
  return <div className="tool-management">
    <GlassCard><div className="panel-head tool-manage-head"><div><h2>工具管理</h2><p className="panel-note">已啟用 {enabled} / {draft.length} 項 · 首頁和數據與設置固定保留</p></div></div><p className="subtle">按住左側拖曳把手，上下滑動即可排序。隱藏只改變顯示，不會刪除紀錄。</p>
    <div className="tool-manage-actions"><button disabled={!!dragging} onClick={()=>commit(draft.map(t=>({...t,enabled:true})))}>顯示全部</button><button disabled={!!dragging} onClick={()=>commit(draft.map(t=>({...t,enabled:false})))}>隱藏全部</button><button disabled={!!dragging} onClick={()=>commit(defaultLayout())}>恢復預設</button></div>
    <ErrorNotice error={tools.error}/><div className="tool-sort-list" ref={list}>{draft.map((item,index)=>{const tool=labels.get(item.id)!;const Icon=tool.icon;return <div key={item.id} data-tool-row={item.id} className={'tool-sort-row'+(dragging===item.id?' tool-row-dragging':'')+(!item.enabled?' tool-row-hidden':'')}>
      <button type="button" className="tool-drag-handle icon-button" aria-label={'拖曳排序 '+tool.title} onPointerDown={e=>start(e,item.id)} onKeyDown={e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();commit(move(draft,item.id,index+(e.key==='ArrowUp'?-1:1)));}}}><GripVertical/></button>
      <Icon className="tool-sort-icon"/><div className="tool-sort-title"><strong>{tool.title}</strong><small>{tool.description}</small></div>
      <div className="tool-sort-arrows"><button type="button" className="icon-button" disabled={index===0||!!dragging} aria-label={tool.title+' 上移'} onClick={()=>commit(move(draft,item.id,index-1))}><ChevronUp/></button><button type="button" className="icon-button" disabled={index===draft.length-1||!!dragging} aria-label={tool.title+' 下移'} onClick={()=>commit(move(draft,item.id,index+1))}><ChevronDown/></button></div>
      <button type="button" role="switch" aria-checked={item.enabled} aria-label={'顯示 '+tool.title} className="tool-visibility-toggle" disabled={!!dragging} onClick={()=>commit(draft.map(t=>t.id===item.id?{...t,enabled:!t.enabled}:t))}>{item.enabled?<Eye/>:<EyeOff/>}<span>{item.enabled?'顯示':'隱藏'}</span></button>
      </div>;})}</div></GlassCard>
    <GlassCard><h2>新增工具資料備份</h2><p className="subtle">新增工具和排序儲存在這個裝置。原有工具（含備忘錄）的資料仍使用原本的備份功能；請另外下載此備份以保存新增工具及照片。</p><div className="tool-manage-actions"><button disabled={busy||!tools.ready} onClick={()=>void backup()}><Download/>下載備份</button><button disabled={busy||!tools.ready} onClick={()=>file.current?.click()}><Upload/>還原備份</button><input type="file" hidden ref={file} accept=".json,application/json" onChange={e=>void restore(e.target.files?.[0])}/><button className="danger-text" disabled={busy||!tools.ready} onClick={()=>void clear()}><Trash2/>清空新增工具</button></div>{status&&<p className="subtle" role="status">{status}</p>}</GlassCard>
  </div>;
}
