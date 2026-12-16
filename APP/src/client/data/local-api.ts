import { z } from 'zod';
import { entities, emptyTables, fields, schemas, settingsSchema, defaults, idSchema, type Tables, type Row, type Settings } from '../../shared/domain';
import { IndexedDeviceStore } from './offline-store';
export type Backup = { formatVersion: 1; exportedAt: string; appVersion: string; tables: Tables; settings: Settings };
const header = z.object({ formatVersion: z.literal(1), exportedAt: z.iso.datetime(), appVersion: z.string().min(1).max(40), tables: z.record(z.string(), z.array(z.unknown())), settings: settingsSchema }).strict();
const metadata = z.object({ id: idSchema, created_at: z.iso.datetime(), updated_at: z.iso.datetime(), revision: z.number().int().min(1) }).strict();
export function validateBackup(input: unknown): Backup {
  try {
    const parsed = header.parse(input);
    if (Object.keys(parsed.tables).length !== entities.length || Object.keys(parsed.tables).some(k => !(entities as readonly string[]).includes(k))) throw new Error('備份資料表缺漏或不支援');
    const tables = emptyTables();
    for (const table of entities) {
      if (!Array.isArray(parsed.tables[table])) throw new Error('備份資料表缺漏');
      const seen = new Set<string>();
      for (const value of parsed.tables[table]) {
        const raw = z.record(z.string(), z.unknown()).parse(value);
        const allKeys = ['id', 'created_at', 'updated_at', 'revision', ...fields[table]];
        if (Object.keys(raw).length !== allKeys.length || allKeys.some(k => !(k in raw))) throw new Error(`${table} 欄位不完整或包含未知欄位`);
        const meta = metadata.parse(Object.fromEntries(['id', 'created_at', 'updated_at', 'revision'].map(k => [k, raw[k]])));
        if (seen.has(meta.id)) throw new Error('備份含重複識別資料'); seen.add(meta.id);
        const data = schemas[table].parse(Object.fromEntries(fields[table].map(k => [k, raw[k]])));
        tables[table].push({ ...data, ...meta } as Row);
      }
    }
    if (new Set(tables.diary_entries.map(r => r.date)).size !== tables.diary_entries.length) throw new Error('同日含多篇日記');
    const games = new Set(tables.games.map(r => r.id));
    if (tables.game_sessions.some(r => !games.has(String(r.game_id)))) throw new Error('遊玩紀錄缺少所屬遊戲');
    return { ...parsed, tables };
  } catch (error) {
    throw new Error( `無法匯入備份：${error instanceof z.ZodError ? error.issues[0].message : (error as Error).message}`);
  }
}


const store = new IndexedDeviceStore('personal-life-public-v1');
const previews = new Map<string, {backup: Backup; generation: string; revision: number; expires: number}>();
export async function localApi(path: string, input: unknown): Promise<unknown> {
  const data = input as Record<string, unknown>;
  if (path === '/api/restore/preview') {
    const backup = validateBackup(data.backup), current = await store.read();
    if (!current) throw Error('資料尚未載入');
    const token = crypto.randomUUID(); previews.clear();
    const {generation,datasetRevision} = current.snapshot;
    previews.set(token,{backup,generation,revision:datasetRevision,expires:Date.now()+600000});
    return {token,exportedAt:backup.exportedAt,counts:Object.fromEntries(entities.map(e=>[e,backup.tables[e].length])),generation,datasetRevision};
  }
  if (path !== '/api/restore/commit' && path !== '/api/clear') throw Error('公開版不提供遠端服務');
  await store.change(current=>{
    if (!current || current.snapshot.generation !== data.generation) throw Error('資料已變動，請重新確認');
    const snapshot = current.snapshot;
    if (path === '/api/clear') {
      if(data.confirmation !== '清空全部資料' || data.datasetRevision !== snapshot.datasetRevision) throw Error('請重新確認清空範圍');
      snapshot.tables=emptyTables();snapshot.settings={...defaults};
    } else {
      const preview=previews.get(String(data.token));
      if(!preview || preview.expires<Date.now() || preview.generation!==snapshot.generation || preview.revision!==snapshot.datasetRevision) throw Error('備份預覽已失效，請重新選取');
      snapshot.tables=preview.backup.tables;snapshot.settings=preview.backup.settings;
    }
    snapshot.generation=crypto.randomUUID();snapshot.datasetRevision++;return {...current,queue:[],archives:[]};
  });
  previews.clear();return {};
}
