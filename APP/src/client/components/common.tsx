import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type ComponentPropsWithoutRef } from 'react';
import { X, ChevronLeft, ChevronRight, Plus, AlertCircle, Check, LoaderCircle, Save } from 'lucide-react';
import { localDate, shiftDate } from '../../shared/domain';
import type { AutoSaver } from './AutoSaver';
import { useData } from '../data/context';

export function Modal({ title, children, onClose, drawer = false, transitionName }: { title: string; children: ReactNode; onClose: () => void; drawer?: boolean; transitionName?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const viewport = window.visualViewport;
    // iPhone Safari may shrink or pan the visual viewport when its keyboard opens.
    // Keep a centered dialog inside the actual visible area without changing page data.
    const updateViewport = () => {
      if (drawer) return;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      el.style.setProperty('--modal-view-width', `${width}px`);
      el.style.setProperty('--modal-view-height', `${height}px`);
      el.style.setProperty('--modal-center-x', `${(viewport?.offsetLeft ?? 0) + width / 2}px`);
      el.style.setProperty('--modal-center-y', `${(viewport?.offsetTop ?? 0) + height / 2}px`);
    };
    updateViewport();
    el.showModal();
    viewport?.addEventListener('resize', updateViewport);
    viewport?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    return () => {
      viewport?.removeEventListener('resize', updateViewport);
      viewport?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
      if (el.open) el.close();
    };
  }, [drawer]);
  return <dialog ref={ref} className={drawer ? 'modal drawer' : 'modal'} style={{ viewTransitionName: transitionName }} onCancel={e => { e.preventDefault(); onClose(); }} aria-label={title}>
    <div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label="關閉" onClick={onClose}><X/></button></div>{children}
  </dialog>;
}
type AskOptions = { title: string; message: string; confirm?: string; danger?: boolean };
const AskContext = createContext<(options: AskOptions) => Promise<boolean>>(async () => false);
export const useAsk = () => useContext(AskContext);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<(AskOptions & { resolve: (answer: boolean) => void }) | null>(null);
  function answer(value: boolean) { pending?.resolve(value); setPending(null); }
  return <AskContext.Provider value={options => new Promise(resolve => setPending({ ...options, resolve }))}>{children}{pending && <Modal title={pending.title} onClose={() => answer(false)}><div className="modal-body"><p>{pending.message}</p></div><div className="modal-actions"><button onClick={() => answer(false)}>取消</button><button className={pending.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>{pending.confirm || '確認'}</button></div></Modal>}</AskContext.Provider>;
}
export type DraftHandle = { dirty: () => boolean; flush?: () => Promise<void>; discard: () => void };
type DraftContextValue = { register: (id: string, handle: DraftHandle) => () => void; leave: () => Promise<boolean>; dirty: () => boolean };
const DraftContext = createContext<DraftContextValue | null>(null);
export const useDrafts = () => useContext(DraftContext)!;
export function DraftProvider({ children }: { children: ReactNode }) {
  const handles = useRef(new Map<string, DraftHandle>()), ask = useAsk();
  const dirty = () => [...handles.current.values()].some(h => h.dirty());
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => { if (dirty()) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', unload); return () => window.removeEventListener('beforeunload', unload);
  }, []);
  async function leave() {
    for (const handle of [...handles.current.values()]) {
      if (!handle.dirty()) continue;
      if (handle.flush) { try { await handle.flush(); continue; } catch { /* 保留草稿並提供放棄選擇 */ } }
      if (!(await ask({ title: '有尚未儲存的內容', message: '目前內容尚未成功儲存。選擇取消可留在原處繼續編輯或重試；放棄修改後才會離開。', confirm: '放棄修改', danger: true }))) return false;
      handle.discard();
    }
    return true;
  }
  return <DraftContext.Provider value={{ register(id, handle) { handles.current.set(id, handle); return () => { handles.current.delete(id); }; }, leave, dirty }}>{children}</DraftContext.Provider>;
}
export function useDraft(id: string, handle: DraftHandle) {
  const drafts = useDrafts(), ref = useRef(handle); ref.current = handle;
  useEffect(() => drafts.register(id, { dirty: () => ref.current.dirty(), flush: handle.flush ? () => ref.current.flush!() : undefined, discard: () => ref.current.discard() }), [id, drafts.register, Boolean(handle.flush)]);
}
export function SaveIndicator<T>({ saver }: { saver: AutoSaver<T> }) {
  const { sync } = useData();
  return <div className={`save-status ${saver.status}`} role="status">{saver.status === 'saving' ? <LoaderCircle className="spin"/> : saver.status === 'saved' ? <Check/> : saver.status === 'error' ? <AlertCircle/> : null}{({ saved: sync ? '已存此裝置' : '已儲存', pending: '等待儲存', saving: '儲存中', error: '儲存失敗' })[saver.status]}{saver.status === 'error' && <button className="text-button" onClick={() => void saver.flush().catch(() => undefined)}>重試</button>}</div>;
}
export function SaveControls<T>({ saver, emptyText }: { saver: AutoSaver<T>; emptyText?: string }) {
  return <div className="save-controls">{emptyText ? <span className="subtle">{emptyText}</span> : <SaveIndicator saver={saver}/>}<button type="button" className="manual-save" disabled={!saver.dirty || saver.status === 'saving'} onClick={() => void saver.flush().catch(() => undefined)}><Save/>{saver.status === 'saving' ? '儲存中…' : '立即儲存'}</button></div>;
}
// Keep the native date/time picker, but separate its border and padding from
// WebKit's internally sized picker so it cannot stretch the surrounding field.
export function FormInput(props: ComponentPropsWithoutRef<'input'>) {
  if (props.type === 'date' || props.type === 'month' || props.type === 'time' || props.type === 'datetime-local') {
    return <span className="temporal-control"><input {...props}/></span>;
  }
  return <input {...props}/>;
}
export function DateNav({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [year, month, day] = value.split('-');
  const displayDate = year && month && day ? `${year}年${Number(month)}月${Number(day)}日` : value;
  return <div className="date-nav">
    <button type="button" className="icon-button" aria-label="前一天" onClick={() => onChange(shiftDate(value, -1))}><ChevronLeft/></button>
    <span className="date-nav-value">
      <span className="date-nav-label" aria-hidden="true">{displayDate}</span>
      <input className="date-nav-native" aria-label="查看日期" type="date" min="1900-01-01" max="2200-12-31" value={value}
        onChange={e => { if (e.target.value) onChange(e.target.value); }}
        onClick={e => { try { e.currentTarget.showPicker?.(); } catch { /* allow the native picker on iOS and older browsers */ } }}/>
    </span>
    <button type="button" className="icon-button" aria-label="後一天" onClick={() => onChange(shiftDate(value, 1))}><ChevronRight/></button>
    <button type="button" className="text-button" onClick={() => onChange(localDate())}>今天</button>
  </div>;
}
export function Empty({ title, text, action, onAction }: { title: string; text?: string; action?: string; onAction?: () => void }) { return <div className="empty"><div className="empty-symbol"><Plus/></div><h3>{title}</h3>{text && <p>{text}</p>}{action && <button onClick={onAction}>{action}</button>}</div>; }
export function PageHeading({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) { return <div className="page-heading"><div><div className="eyebrow">YOUR PERSONAL SPACE</div><h1>{title}</h1><p>{subtitle}</p></div><div className="heading-actions">{children}</div></div>; }
export function ErrorNotice({ error }: { error: string }) { return error ? <p className="error-notice" role="alert"><AlertCircle/>{error}</p> : null; }
export function useToday() {
  const [today, setToday] = useState(localDate());
  useEffect(() => { const update = () => setToday(localDate()); const timer = setInterval(update, 1000); window.addEventListener('focus', update); document.addEventListener('visibilitychange', update); return () => { clearInterval(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); }; }, []);
  return today;
}
