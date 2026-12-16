import { z } from 'zod';

export const entities = ['plans', 'memos', 'expenses', 'diary_entries', 'workouts', 'games', 'game_sessions'] as const;
export type Entity = typeof entities[number];
export const categories = ['餐飲', '交通', '購物', '娛樂', '生活', '其他'] as const;
export const gameStatuses = ['想玩', '正在玩', '已完成', '暫停'] as const;
export const moods = ['愉快', '平靜', '普通', '低落', '疲憊'] as const;
export const workoutTypes = ['重量訓練', '有氧運動', '伸展或其他'] as const;
export type Cell = string | number | null;
export type Row = { id: string; created_at: string; updated_at: string; revision: number } & Record<string, Cell>;
export type Tables = Record<Entity, Row[]>;
export type Settings = { display_name: string; theme: 'light' | 'dark' };
export type Snapshot = { tables: Tables; settings: Settings; generation: string; datasetRevision: number; dbPath: string; token: string };

export const defaults: Settings = { display_name: '', theme: 'light' };
export const idSchema = z.string().min(1).max(80).regex(/^[\w-]+$/, '紀錄識別格式無效');
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '請填寫日期').refine(value => {
  const date = new Date(`${value}T12:00:00`);
  return !Number.isNaN(date.valueOf()) && localDate(date) === value && value >= '1900-01-01' && value <= '2200-12-31';
}, '日期不存在或超出 1900–2200 年範圍');
const note = z.string().max(100000, '文字不可超過 100000 字');
const name = z.string().trim().min(1, '請填寫名稱').max(200, '名稱不可超過 200 字');
const integer = (min: number, max: number) => z.number({ error: '請輸入有效數字' }).int({ error: '請輸入整數' }).min(min, { error: `數值至少為 ${min}` }).max(max, { error: `數值不可超過 ${max}` });

export const schemas = {
  plans: z.object({ title: name, date: dateSchema, planned_time: z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/, '時間格式不正確'), priority: z.enum(['一般', '重要']), completed: z.union([z.literal(0), z.literal(1)]), note }).strict(),
  memos: z.object({ content: note.refine(v => v.trim().length > 0, '備忘不能空白') }).strict(),
  expenses: z.object({ date: dateSchema, amount_minor: integer(1, 100000000000), category: z.enum(categories), note }).strict(),
  diary_entries: z.object({ date: dateSchema, title: z.string().max(200), mood: z.union([z.enum(moods), z.literal('')]), body: note }).strict().refine(v => Boolean(v.title.trim() || v.mood || v.body.trim()), '日記不能全空白，若要刪除請使用刪除功能'),
  workouts: z.object({
    date: dateSchema, type: z.enum(workoutTypes), name,
    duration_seconds: integer(1, 604800).nullable(), sets: integer(1, 1000).nullable(), reps: integer(1, 10000).nullable(),
    weight_grams: integer(0, 10000000).nullable(), distance_meters: integer(1, 10000000).nullable(), note
  }).strict().superRefine((v, ctx) => {
    if (v.type === '重量訓練' && [v.sets, v.reps, v.weight_grams].some(n => n === null)) ctx.addIssue({ code: 'custom', message: '重量訓練請填組數、次數與重量（自體重量可填 0）', path: ['sets'] });
    if (v.type !== '重量訓練' && v.duration_seconds === null) ctx.addIssue({ code: 'custom', message: '請填運動時間', path: ['duration_seconds'] });
    if (v.type !== '重量訓練' && [v.sets, v.reps, v.weight_grams].some(n => n !== null)) ctx.addIssue({ code: 'custom', message: '此類型不使用重量訓練欄位' });
    if (v.type === '重量訓練' && v.distance_meters !== null) ctx.addIssue({ code: 'custom', message: '重量訓練不使用距離欄位' });
  }),
  games: z.object({ name, platform: z.string().max(100), status: z.enum(gameStatuses), progress: z.string().max(2000) }).strict(),
  game_sessions: z.object({ game_id: idSchema, date: dateSchema, duration_minutes: integer(1, 10080), note }).strict()
};
export const fields: Record<Entity, string[]> = {
  plans: ['title', 'date', 'planned_time', 'priority', 'completed', 'note'], memos: ['content'], expenses: ['date', 'amount_minor', 'category', 'note'],
  diary_entries: ['date', 'title', 'mood', 'body'], workouts: ['date', 'type', 'name', 'duration_seconds', 'sets', 'reps', 'weight_grams', 'distance_meters', 'note'],
  games: ['name', 'platform', 'status', 'progress'], game_sessions: ['game_id', 'date', 'duration_minutes', 'note']
};
export const settingsSchema = z.object({ display_name: z.string().trim().max(60), theme: z.enum(['light', 'dark']) }).strict();
export function emptyTables(): Tables { return { plans: [], memos: [], expenses: [], diary_entries: [], workouts: [], games: [], game_sessions: [] }; }
export function str(row: Row, key: string): string { return String(row[key] ?? ''); }
export function num(row: Row, key: string): number { return Number(row[key] ?? 0); }

export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function shiftDate(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00`); date.setDate(date.getDate() + days); return localDate(date);
}
export function period(date: string, type: 'week' | 'month'): { start: string; end: string } {
  const value = new Date(`${date}T12:00:00`);
  if (type === 'week') { const start = shiftDate(date, -((value.getDay() + 6) % 7)); return { start, end: shiftDate(start, 6) }; }
  return { start: `${date.slice(0, 7)}-01`, end: localDate(new Date(value.getFullYear(), value.getMonth() + 1, 0, 12)) };
}
export function parseDecimal(value: string, factor: number, decimals: number): number {
  if (!new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`).test(value.trim())) throw new Error(`請輸入有效正數，最多 ${decimals} 位小數`);
  const [whole, fraction = ''] = value.trim().split('.');
  const base = 10 ** decimals;
  const raw = Number(whole) * base + Number(fraction.padEnd(decimals, '0'));
  const scaled = raw * factor / base;
  if (!Number.isSafeInteger(scaled) || scaled < 0) throw new Error('數值超出範圍或精度不支援');
  return scaled;
}
export function money(minor: number): string { return `NT$${(minor / 100).toLocaleString('zh-TW', { maximumFractionDigits: 2 })}`; }
export function duration(minutes: number): string {
  const totalSeconds=Math.round(minutes*60),hours=Math.floor(totalSeconds/3600),wholeMinutes=Math.floor(totalSeconds%3600/60),seconds=totalSeconds%60;
  return [hours?`${hours} 小時`:'',wholeMinutes?`${wholeMinutes} 分鐘`:'',seconds?`${seconds} 秒`:''].filter(Boolean).join(' ')||'0 分鐘';
}
export function stats(tables: Tables, start: string, end: string) {
  const inPeriod = (row: Row) => str(row, 'date') >= start && str(row, 'date') <= end;
  const plans = tables.plans.filter(inPeriod), expenses = tables.expenses.filter(inPeriod), workouts = tables.workouts.filter(inPeriod), sessions = tables.game_sessions.filter(inPeriod);
  return {
    plans: plans.length, completed: plans.filter(row => row.completed === 1).length,
    completion: plans.length ? Math.round(plans.filter(row => row.completed === 1).length / plans.length * 100) : null,
    expense: expenses.reduce((sum, row) => sum + num(row, 'amount_minor'), 0),
    categories: categories.map(category => ({ category, amount: expenses.filter(row => row.category === category).reduce((sum, row) => sum + num(row, 'amount_minor'), 0) })),
    workoutDays: new Set(workouts.map(row => row.date)).size, workoutSeconds: workouts.reduce((sum, row) => sum + num(row, 'duration_seconds'), 0),
    gameMinutes: sessions.reduce((sum, row) => sum + num(row, 'duration_minutes'), 0),
    diaryWritten: tables.diary_entries.some(inPeriod)
  };
}
