import { useRef, useState } from 'react';
import { ZodError } from 'zod';
import { useData } from '../data/context';
import { Modal, ErrorNotice, useAsk, useDraft, FormInput } from './common';
import { fields, str, schemas, categories, num, parseDecimal, workoutTypes, gameStatuses, type Entity, type Row } from '../../shared/domain';
export type FormValues = Record<string, string>;
export type FieldDef = { key: string; label: string; type?: string; options?: readonly (string | { value: string; label: string })[]; hint?: string; required?: boolean; min?: string; max?: string; step?: string };
export type FormSpec = { title: string; fields: FieldDef[] | ((values: FormValues) => FieldDef[]); initial: FormValues; payload: (values: FormValues) => Record<string, unknown> };
export function RecordForm({ entity, row, spec, onClose }: { entity: Entity; row?: Row; spec: FormSpec; onClose: () => void }) {
  const data = useData(), ask = useAsk();
  const [values, setValues] = useState(spec.initial), [error, setError] = useState(''), [saving, setSaving] = useState(false);
  const [id] = useState(() => row?.id || crypto.randomUUID()), initial = useRef(JSON.stringify(spec.initial));
  const dirty = JSON.stringify(values) !== initial.current;
  useDraft(`form-${id}`, { dirty: () => dirty, discard: () => setValues(JSON.parse(initial.current)) });
  async function close() { if (saving) return; if (!dirty || await ask({ title: '放棄尚未儲存的修改？', message: '這份表單的變更尚未儲存，放棄後不會建立或修改紀錄。', confirm: '放棄修改', danger: true })) onClose(); }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError('');
    try { const payload = schemas[entity].parse(spec.payload(values)); await data.save(entity, payload, row, id); onClose(); }
    catch (error) { setError(error instanceof ZodError ? error.issues[0].message : (error as Error).message); }
    finally { setSaving(false); }
  }
  const visibleFields = typeof spec.fields === 'function' ? spec.fields(values) : spec.fields;
  return <Modal title={spec.title} onClose={() => void close()}><form className="modal-form record-form" onSubmit={e => void submit(e)} noValidate><div className="modal-body form-stack">{visibleFields.map(field => <label className="field" key={field.key}>{field.label}{field.required ? ' *' : ''}{field.options ? <select aria-label={field.label} value={values[field.key] || ''} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))}>{field.options.map(option => { const value = typeof option === 'string' ? option : option.value; return <option key={value} value={value}>{typeof option === 'string' ? option : option.label}</option>; })}</select> : field.type === 'textarea' ? <textarea aria-label={field.label} value={values[field.key] || ''} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))}/> : <FormInput aria-label={field.label} type={field.type || 'text'} value={values[field.key] || ''} min={field.min} max={field.max} step={field.step} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))}/ >}{field.hint && <small>{field.hint}</small>}</label>)}<ErrorNotice error={error}/></div><div className="modal-actions"><button type="button" onClick={() => void close()} disabled={saving}>取消</button><button type="submit" className="primary" disabled={saving}>{saving ? '儲存中…' : '儲存'}</button></div></form></Modal>;
}
export function rowPayload(entity: Entity, row: Row): Record<string, unknown> { return Object.fromEntries(fields[entity].map(key => [key, row[key]])); }
export function planSpec(date: string, row?: Row): FormSpec {
  return { title: row ? '編輯計劃' : '新增計劃', initial: { title: row ? str(row, 'title') : '', date: row ? str(row, 'date') : date, planned_time: row ? str(row, 'planned_time') : '', priority: row ? str(row, 'priority') : '一般', note: row ? str(row, 'note') : '' },
    fields: [{ key: 'title', label: '計劃名稱', required: true }, { key: 'date', label: '日期', type: 'date', required: true, min: '1900-01-01', max: '2200-12-31' }, { key: 'planned_time', label: '預計時間', type: 'time', hint: '可以留白，沒有時間的計劃會另列。' }, { key: 'priority', label: '優先程度', options: ['一般', '重要'] }, { key: 'note', label: '備註', type: 'textarea' }],
    payload: values => ({ ...values, completed: row?.completed || 0 }) };
}
export function expenseSpec(date: string, row?: Row): FormSpec {
  return { title: row ? '編輯開銷' : '記一筆開銷', initial: { amount: row ? String(num(row, 'amount_minor') / 100) : '', date: row ? str(row, 'date') : date, category: row ? str(row, 'category') : '餐飲', note: row ? str(row, 'note') : '' },
    fields: [{ key: 'amount', label: '金額（NT$）', type: 'number', min: '0.01', max: '1000000000', step: '0.01', required: true, hint: '大於零，最多兩位小數。' }, { key: 'category', label: '分類', options: categories, required: true }, { key: 'date', label: '日期', type: 'date', required: true, min: '1900-01-01', max: '2200-12-31' }, { key: 'note', label: '備註', type: 'textarea' }],
    payload: values => ({ date: values.date, category: values.category, note: values.note, amount_minor: parseDecimal(values.amount, 100, 2) }) };
}
export function workoutSpec(date: string, row?: Row): FormSpec {
  const initial: FormValues = { date: row ? str(row,'date') : date, type: row ? str(row,'type') : '重量訓練', name: row ? str(row,'name') : '', minutes: row?.duration_seconds ? String(num(row,'duration_seconds') / 60) : '', sets: row ? str(row,'sets') : '', reps: row ? str(row,'reps') : '', weight: row?.weight_grams !== null && row?.weight_grams !== undefined ? String(num(row,'weight_grams') / 1000) : '', distance: row?.distance_meters ? String(num(row,'distance_meters') / 1000) : '', note: row ? str(row,'note') : '' };
  return { title: row ? '編輯運動' : '記錄運動', initial,
    fields: values => [{ key:'date',label:'日期',type:'date',required:true,min:'1900-01-01',max:'2200-12-31' },{ key:'type',label:'運動類型',options:workoutTypes,required:true },{ key:'name',label:'運動項目',required:true },{ key:'minutes',label:'時間（分鐘）',type:'number',min:'0.1',step:'0.1',required:values.type!=='重量訓練',hint:values.type==='重量訓練'?'可留白，不會推估時間；最多一位小數。':'必填，最多一位小數。' },...(values.type==='重量訓練' ? [{ key:'sets',label:'組數',type:'number',required:true,min:'1',step:'1' },{ key:'reps',label:'每組次數',type:'number',required:true,min:'1',step:'1' },{ key:'weight',label:'重量（公斤）',type:'number',required:true,min:'0',step:'0.001',hint:'自體重量可填 0，最多三位小數。' }] : [{ key:'distance',label:'距離（公里）',type:'number',min:'0.001',step:'0.001',hint:'可留白，最多三位小數。' }]),{ key:'note',label:'備註',type:'textarea' }],
    payload: values => ({ date:values.date,type:values.type,name:values.name,note:values.note,duration_seconds:values.minutes ? parseDecimal(values.minutes,60,1) : null,sets:values.type==='重量訓練'?Number(values.sets):null,reps:values.type==='重量訓練'?Number(values.reps):null,weight_grams:values.type==='重量訓練'&&values.weight!==''?parseDecimal(values.weight,1000,3):null,distance_meters:values.type!=='重量訓練'&&values.distance?parseDecimal(values.distance,1000,3):null }) };
}
export function gameSpec(row?: Row): FormSpec {
  return { title: row ? '編輯遊戲' : '新增遊戲',initial:{ name:row?str(row,'name'):'',platform:row?str(row,'platform'):'',status:row?str(row,'status'):'想玩',progress:row?str(row,'progress'):'' },
    fields:[{key:'name',label:'遊戲名稱',required:true},{key:'platform',label:'平台',hint:'例如 PC、Switch，可留白。'},{key:'status',label:'遊玩狀態',options:gameStatuses},{key:'progress',label:'目前進度',type:'textarea',hint:'例如第三章、主線完成。'}],payload:values=>({...values}) };
}
export function sessionSpec(date: string, games: Row[], row?: Row, gameId?: string): FormSpec {
  return {title:row?'編輯遊玩紀錄':'記錄遊玩',initial:{game_id:row?str(row,'game_id'):gameId||games[0]?.id||'',date:row?str(row,'date'):date,minutes:row?str(row,'duration_minutes'):'',note:row?str(row,'note'):''},
    fields:[{key:'game_id',label:'所屬遊戲',required:true,options:games.map(g=>({value:g.id,label:str(g,'name')}))},{key:'date',label:'日期',type:'date',required:true,min:'1900-01-01',max:'2200-12-31'},{key:'minutes',label:'遊玩時間（分鐘）',type:'number',required:true,min:'1',max:'10080',step:'1',hint:'手動記錄，1–10080 分鐘的正整數。'},{key:'note',label:'遊玩心得',type:'textarea'}],payload:values=>({game_id:values.game_id,date:values.date,duration_minutes:Number(values.minutes),note:values.note})};
}
