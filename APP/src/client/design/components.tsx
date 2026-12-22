import { useEffect, useState, useRef, type ReactNode, type CSSProperties, type ComponentPropsWithoutRef, type HTMLAttributes, type PointerEvent, type MouseEvent } from 'react';
import { Home, List, Search, MoonStar, Sun, X } from 'lucide-react';
import { flushSync } from 'react-dom';
import { rangeGeometry, starField } from './geometry';

export type Scene = 'night' | 'day';
export const scenes = [{ id: 'night', label: '夜空', icon: MoonStar }, { id: 'day', label: '晴朗', icon: Sun }] as const;

export function GlassCard({ as: Tag = 'section', className = '', children, ...props }: { as?: 'section' | 'article' | 'div' | 'button'; children?: ReactNode; type?: 'button' | 'submit' | 'reset'; disabled?: boolean } & HTMLAttributes<HTMLElement>) {
  return <Tag className={`panel glass-card ${className}`} {...props}>{children}</Tag>;
}

export function BackgroundScene({ scene = 'night' }: { scene?: Scene }) {
  const [count, setCount] = useState(0);
  useEffect(() => { setCount(Number(getComputedStyle(document.documentElement).getPropertyValue('--scene-star-count'))); }, []);
  return <div className="background-scene" aria-hidden="true" data-active-scene={scene}>{scenes.map(({ id }) => <div key={id} className={`scene-layer scene-${id}`} data-visible={id === scene}>
    <div className="scene-halo"/>{id === 'night' && <><div className="stars">{starField(count).map((star, index) => <i key={index} className={star.large ? 'star large' : 'star'} style={{ left: `${star.x}%`, top: `${star.y}%`, '--star-phase': `${star.phase}s`, '--star-brightness': star.brightness } as CSSProperties}/>)}</div><div className="moon"/></>}
    {id === 'day' && <div className="sun"/>}<div className="cloud cloud-one"/><div className="cloud cloud-two"/>
  </div>)}</div>;
}

export function RangeBar({ min, max, low, high, current, label }: { min: number; max: number; low: number; high: number; current?: number; label: string }) {
  const geometry = rangeGeometry(min, max, low, high, current);
  return <div className="range-bar" role="img" aria-label={label} style={{ '--range-start': `${geometry.start}%`, '--range-width': `${geometry.width}%`, '--range-marker': `${geometry.marker ?? 0}%` } as CSSProperties}><i className="range-fill"/>{geometry.marker !== undefined && <i className="range-marker"/>}</div>;
}

export type ToolbarItem = { id: string; title: string; icon: React.ComponentType<{ className?: string }> };
export function FloatingToolbar({ items, active, onSelect }: { items: readonly ToolbarItem[]; active: string; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [dragPosition, setDragPosition] = useState<number | null>(null);
  const gesture = useRef<{ pointerId: number; x: number; y: number; dragging: boolean } | null>(null);
  const suppressClick = useRef(false);
  const activeIndex = Math.max(0, items.findIndex(item => item.id === active));
  const position = dragPosition ?? activeIndex;
  const highlightedIndex = Math.max(0, Math.min(items.length - 1, Math.round(position)));
  const current = items[highlightedIndex];
  const dragging = dragPosition !== null;
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); gesture.current = null; setDragPosition(null); }
    };
    window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close);
  }, []);
  function select(id: string) {
    if (id !== active) onSelect(id);
  }
  function positionAt(event: PointerEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !items.length) return activeIndex;
    const normal = (event.clientX - rect.left) / rect.width * items.length - 0.5;
    return Math.max(0, Math.min(items.length - 1, normal));
  }
  function startGesture(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    gesture.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  }
  function moveGesture(event: PointerEvent<HTMLElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    const dx = Math.abs(event.clientX - g.x), dy = Math.abs(event.clientY - g.y);
    if (!g.dragging) {
      if (dy >= 10 && dy > dx) { gesture.current = null; return; }
      if (dx < 6 || dx <= dy) return;
      g.dragging = true;
      setOpen(false);
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* optional on older browsers */ }
    }
    event.preventDefault();
    setDragPosition(positionAt(event));
  }
  function endGesture(event: PointerEvent<HTMLElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    gesture.current = null;
    if (!g.dragging) return; // Normal taps retain the button's native click.
    suppressClick.current = true;
    event.preventDefault();
    const target = items[Math.round(positionAt(event))];
    setDragPosition(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (target) select(target.id);
  }
  function cancelGesture(event: PointerEvent<HTMLElement>) {
    if (gesture.current?.pointerId !== event.pointerId) return;
    gesture.current = null; setDragPosition(null);
  }
  function interceptClick(event: MouseEvent<HTMLElement>) {
    if (suppressClick.current && event.detail !== 0) {
      suppressClick.current = false; event.preventDefault(); event.stopPropagation();
    }
  }
  return <div className="floating-toolbar">
    <button className="glass-orb toolbar-home-orb" aria-label="返回首頁" onClick={() => select(items[0].id)}><Home/></button>
    <div className="toolbar-capsule">
      <div className="toolbar-current"><span>{current?.title}</span></div>
      <nav className="toolbar-scrubber" aria-label="主要導覽" data-dragging={dragging} style={{ '--toolbar-count': items.length, '--toolbar-position': position } as CSSProperties}
        onPointerDown={startGesture} onPointerMove={moveGesture} onPointerUp={endGesture}
        onPointerCancel={cancelGesture} onLostPointerCapture={cancelGesture}
        onPointerLeave={event => { if (!gesture.current?.dragging) cancelGesture(event); }}
        onClickCapture={interceptClick}>
        {dragging && <span className="toolbar-drag-label" aria-hidden="true">{current?.title}</span>}
        {items.map(({ id, title, icon: Icon }, index) => <button key={id} type="button" className={`toolbar-item ${id === active ? 'active' : ''} ${index === highlightedIndex ? 'highlighted' : ''}`} aria-label={title} title={title} aria-current={id === active ? 'page' : undefined} onClick={() => select(id)}><Icon/><span className="page-dot"/></button>)}
      </nav>
    </div>
    <button className="glass-orb" aria-label="頁面清單" aria-expanded={open} aria-controls="page-menu" onClick={() => setOpen(!open)}>{open ? <X/> : <List/>}</button>
    {open && <div id="page-menu" className="page-menu glass-card" role="menu" aria-label="所有頁面">{items.map(({ id, title, icon: Icon }) => <button key={id} role="menuitem" onClick={() => { setOpen(false); select(id); }}><Icon/>{title}</button>)}</div>}
  </div>;
}

export type StripItem = { id: string; label: string; value: ReactNode; icon: ReactNode; description?: string; selected?: boolean; checked?: boolean; onSelect?: () => void };
export function HourlyStrip({ summary, items, className = '', label }: { summary?: string; items: StripItem[]; className?: string; label: string }) {
  return <div className={`hourly-strip ${className}`} aria-label={label}>{summary && <p className="strip-summary">{summary}</p>}<div className="hourly-scroll">{items.map(item => <button type="button" key={item.id} disabled={!item.onSelect} aria-label={item.description || item.label} aria-pressed={item.selected} className={`hourly-item ${item.selected ? 'selected' : ''} ${item.checked ? 'checked' : ''}`} onClick={item.onSelect}><span>{item.label}</span><i>{item.icon}</i><strong>{item.value}</strong></button>)}</div></div>;
}

export function ListCard({ scene = 'night', children, className = '', transitionName, ...props }: { scene?: Scene; children: ReactNode; transitionName?: string } & ComponentPropsWithoutRef<'article'>) {
  return <article {...props} className={`panel glass-card list-card ${className}`} style={{ viewTransitionName: transitionName }}><div className={`list-card-backdrop scene-${scene}`} aria-hidden="true"/>{children}</article>;
}

export function SearchCapsule({ label, value, onChange, placeholder = '搜尋…' }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  return <div className="search-capsule"><Search aria-hidden="true"/><input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)}/></div>;
}

export function heroTransition(update: () => void) {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) void document.startViewTransition(() => flushSync(update)).finished.catch(() => undefined);
  else update();
}

export function useVisualLayout() {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const update = () => {
      const styles = getComputedStyle(document.documentElement), unit = parseFloat(styles.fontSize);
      const narrow = innerWidth < Number(styles.getPropertyValue('--narrow-breakpoint')) * unit;
      const small = innerWidth < Number(styles.getPropertyValue('--compact-breakpoint')) * unit;
      document.documentElement.dataset.layout = narrow ? 'narrow' : small ? 'compact' : 'wide';
      setCompact(small);
    };
    update(); const observer = new ResizeObserver(update); observer.observe(document.documentElement);
    window.addEventListener('resize', update); return () => { observer.disconnect(); window.removeEventListener('resize', update); };
  }, []);
  return compact;
}
