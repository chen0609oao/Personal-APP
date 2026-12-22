import {useState} from 'react';
import {Plus,Search} from 'lucide-react';
import {GlassCard} from '../design/components';
import {PageHeading,Empty} from '../components/common';
import {useData} from '../data/context';
import {str} from '../../shared/domain';
import {MemoEditor} from '../features/dashboard';
export function NotesPage(){
 const {state}=useData(),[drafts,setDrafts]=useState<string[]>([]),[query,setQuery]=useState('');
 const ids=[...state.tables.memos.filter(r=>str(r,'content').toLowerCase().includes(query.toLowerCase())).map(r=>r.id),...drafts.filter(id=>!state.tables.memos.some(r=>r.id===id))];
 function add(){setQuery('');setDrafts(v=>[...v,crypto.randomUUID()]);}
 return <><PageHeading title="備忘錄" subtitle="把靈感和生活小事，留在自己的空間。"><button className="primary" onClick={add}><Plus/>新增備忘</button></PageHeading><GlassCard className="panel"><div className="tool-list-heading"><label className="search-capsule"><Search/><input aria-label="搜尋備忘" placeholder="搜尋備忘內容" value={query} onChange={e=>setQuery(e.target.value)}/></label><span className="tag">{ids.length} 則</span></div>{ids.length?<div className="tool-notes-grid">{ids.map(id=><MemoEditor key={id} id={id} row={state.tables.memos.find(r=>r.id===id)} onRemoveDraft={()=>setDrafts(v=>v.filter(x=>x!==id))}/>)}</div>:<Empty title={query?'找不到符合的備忘':'尚無備忘'} text="這裡與首頁的快速備忘使用同一份紀錄。" action="新增備忘" onAction={add}/>}</GlassCard></>;
}
