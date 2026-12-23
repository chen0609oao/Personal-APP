import { LayoutDashboard, CalendarCheck2, Wallet, NotebookPen, Dumbbell, Gamepad2, ChartNoAxesCombined, StickyNote, Timer, BookOpen, Hourglass, Camera, Plane } from 'lucide-react';

export const toolCatalog = [
  {id:'plans',title:'今日規劃',icon:CalendarCheck2,description:'行事曆、待辦與購物清單'},
  {id:'expenses',title:'今日開銷',icon:Wallet,description:'消費紀錄與支出統計'},
  {id:'diary',title:'日記',icon:NotebookPen,description:'心情、日記與生活紀錄'},
  {id:'fitness',title:'健身打卡',icon:Dumbbell,description:'運動內容與時間'},
  {id:'games',title:'遊戲娛樂',icon:Gamepad2,description:'遊戲清單與遊玩時間'},
  {id:'notes',title:'備忘錄',icon:StickyNote,description:'靈感、筆記與提醒'},
  {id:'focus',title:'專注計時',icon:Timer,description:'番茄鐘與專注紀錄'},
  {id:'reading',title:'閱讀紀錄',icon:BookOpen,description:'書單、頁數與閱讀心得'},
  {id:'countdown',title:'重要日子',icon:Hourglass,description:'紀念日、生日及倒數'},
  {id:'album',title:'生活相簿',icon:Camera,description:'生活照片及回憶'},
  {id:'travel',title:'旅行紀錄',icon:Plane,description:'旅行地點、日期及行程'},
] as const;
export type ToolId=typeof toolCatalog[number]['id'];
export type Page='home'|ToolId|'settings';
export const fixedHome={id:'home' as const,title:'首頁總覽',icon:LayoutDashboard};
export const fixedSettings={id:'settings' as const,title:'數據與設置',icon:ChartNoAxesCombined};
export const navigation=[fixedHome,...toolCatalog,fixedSettings];
export type ToolOption={id:ToolId; enabled:boolean};
const defaultEnabled: ToolId[]=['plans','expenses','diary','fitness','games','notes'];
export const defaultLayout=(): ToolOption[]=>toolCatalog.map(t=>({id:t.id,enabled:defaultEnabled.includes(t.id)}));
export const layoutKey='personal-life-tools-layout-v1';
export function normalizeLayout(input:unknown):ToolOption[]{
  const defaults=defaultLayout(),ids=new Set(defaults.map(t=>t.id));
  if(!Array.isArray(input))return defaults;
  // Calendar and shopping records are retained, but their navigation entries
  // migrate into the planning tool. Keep the enabled planning slot where possible.
  const mergedIds=['plans','calendar','shopping'];
  const merged=input.filter(item=>item&&mergedIds.includes(item.id)&&typeof item.enabled==='boolean');
  const anchor=merged.find(item=>item.id==='plans'&&item.enabled)||merged.find(item=>item.enabled)||merged.find(item=>item.id==='plans')||merged[0];
  const planEnabled=merged.some(item=>item.enabled);
  const seen=new Set<ToolId>(),result:ToolOption[]=[];
  for(const item of input){
    if(!item||typeof item.enabled!=='boolean')continue;
    if(mergedIds.includes(item.id)&&item!==anchor)continue;
    const id=mergedIds.includes(item.id)?'plans':item.id;
    if(!ids.has(id)||seen.has(id))continue;
    seen.add(id);result.push({id,enabled:id==='plans'?planEnabled:item.enabled});
  }
  return [...result,...defaults.filter(t=>!seen.has(t.id))];
}
export function readLayout():ToolOption[]{try{return normalizeLayout(JSON.parse(localStorage.getItem(layoutKey)||'null'));}catch{return defaultLayout();}}
// Keep former tool IDs valid for existing device records and exported backups.
// Only toolCatalog determines which tools appear in navigation and customization.
export const recordToolIds=['calendar','habits','focus','goals','reading','sleep','shopping','countdown','album','travel','savings'] as const;
export type RecordTool=typeof recordToolIds[number];
export function isRecordTool(id:string):id is RecordTool{return (recordToolIds as readonly string[]).includes(id);}
