import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { defaultLayout, layoutKey, normalizeLayout, readLayout, recordToolIds, type ToolOption, type RecordTool } from './catalog';

export type Value=string|number|boolean|string[];
export type ToolRecord={id:string;tool:RecordTool;createdAt:string;updatedAt:string;fields:Record<string,Value>};
const schema=z.object({id:z.string().min(1).max(100),tool:z.enum(recordToolIds),createdAt:z.iso.datetime(),updatedAt:z.iso.datetime(),fields:z.record(z.string(),z.union([z.string(),z.number().finite(),z.boolean(),z.array(z.string())]))}).strict();
const backupSchema=z.object({format:z.literal('personal-life-extra-tools-v1'),exportedAt:z.iso.datetime(),layout:z.array(z.object({id:z.string(),enabled:z.boolean()})),records:z.array(schema)}).strict();
let dbPromise:Promise<IDBDatabase>|undefined;
function getDb(){
  if(!dbPromise)dbPromise=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('personal-life-extra-tools-v1',1);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('records'))request.result.createObjectStore('records',{keyPath:'id'});};
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();dbPromise=undefined;};resolve(db);};
    request.onerror=()=>{dbPromise=undefined;reject(request.error||Error('無法讀取工具資料'));};
    request.onblocked=()=>{dbPromise=undefined;reject(Error('請關閉其他正在使用此 APP 的分頁後重試'));};
  });
  return dbPromise;
}
async function allRecords():Promise<ToolRecord[]>{
  const db=await getDb();
  return new Promise((resolve,reject)=>{const req=db.transaction('records','readonly').objectStore('records').getAll();req.onsuccess=()=>resolve((req.result as ToolRecord[]).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));req.onerror=()=>reject(req.error);});
}
async function writeRecords(action:(s:IDBObjectStore)=>void){
  const db=await getDb();
  await new Promise<void>((resolve,reject)=>{const tx=db.transaction('records','readwrite');tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||Error('工具儲存失敗'));tx.onabort=()=>reject(tx.error||Error('工具儲存已取消'));try{action(tx.objectStore('records'));}catch(e){try{tx.abort();}catch{}reject(e);}});
}
type ContextType={layout:ToolOption[];changeLayout:(layout:ToolOption[])=>void;records:ToolRecord[];ready:boolean;error:string;save:(tool:RecordTool,fields:Record<string,Value>,previous?:ToolRecord,id?:string)=>Promise<ToolRecord>;remove:(id:string)=>Promise<void>;exportBackup:()=>Promise<void>;restoreBackup:(file:File)=>Promise<void>;clearExtra:()=>Promise<void>};
const Context=createContext<ContextType|null>(null);
export function useTools(){const v=useContext(Context);if(!v)throw Error('工具資料尚未載入');return v;}
function broadcast(){try{const b=new BroadcastChannel('personal-life-extra-tools');b.postMessage('changed');b.close();}catch{}}
function download(value:unknown,name:string){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);}
export function ToolWorkspaceProvider({children}:{children:ReactNode}){
  const [layout,setLayout]=useState(readLayout),[records,setRecords]=useState<ToolRecord[]>([]),[error,setError]=useState(''),[ready,setReady]=useState(false);
  async function refresh(){try{setRecords(await allRecords());setReady(true);setError('');}catch(e){setReady(false);setError('無法讀取新增工具資料：'+(e as Error).message);}}
  useEffect(()=>{void refresh();let bus:BroadcastChannel|undefined;try{bus=new BroadcastChannel('personal-life-extra-tools');bus.onmessage=()=>void refresh();}catch{}const onStorage=(e:StorageEvent)=>{if(e.key===layoutKey)setLayout(readLayout());};window.addEventListener('storage',onStorage);return()=>{bus?.close();window.removeEventListener('storage',onStorage);};},[]);
  function changeLayout(next:ToolOption[]){const clean=normalizeLayout(next);try{localStorage.setItem(layoutKey,JSON.stringify(clean));setLayout(clean);setError('');}catch{setError('目前無法儲存工具排序，請確認瀏覽器儲存空間。');}}
  async function save(tool:RecordTool,fields:Record<string,Value>,previous?:ToolRecord,id?:string){const now=new Date().toISOString();const row=schema.parse({id:previous?.id||id||crypto.randomUUID(),tool,fields,createdAt:previous?.createdAt||now,updatedAt:now});await writeRecords(store=>store.put(row));await refresh();broadcast();return row;}
  async function remove(id:string){await writeRecords(store=>store.delete(id));await refresh();broadcast();}
  async function exportBackup(){download({format:'personal-life-extra-tools-v1',exportedAt:new Date().toISOString(),layout:readLayout(),records:await allRecords()},'日常之間-新增工具備份.json');}
  async function restoreBackup(file:File){const value=backupSchema.parse(JSON.parse(await file.text()));const seen=new Set<string>();for(const r of value.records){if(seen.has(r.id))throw Error('備份中有重複識別碼');seen.add(r.id);if(r.tool==='album'&&typeof r.fields.image==='string'&&!/^data:image\/(jpeg|png|webp);base64,/.test(r.fields.image))throw Error('照片格式不受支援');}
    await writeRecords(store=>{store.clear();for(const row of value.records)store.put(row);});changeLayout(normalizeLayout(value.layout));await refresh();broadcast();}
  async function clearExtra(){await writeRecords(store=>store.clear());changeLayout(defaultLayout());await refresh();broadcast();}
  return <Context.Provider value={{layout,changeLayout,records,ready,error,save,remove,exportBackup,restoreBackup,clearExtra}}>{children}</Context.Provider>;
}
export const fieldText=(row:ToolRecord,key:string)=>String(row.fields[key]??'');
export const fieldNumber=(row:ToolRecord,key:string)=>Number(row.fields[key]??0);
export const fieldChecks=(row:ToolRecord,key:string):string[]=>Array.isArray(row.fields[key])?row.fields[key] as string[]:[];
