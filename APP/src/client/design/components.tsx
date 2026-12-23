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
export function FloatingToolbar({ items, active, onSelect }: { items: readonly ToolbarItem[]; active: string; onSelect: (id: string) => void | Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [dragPosition, setDragPosition] = useState<number | null>(null);
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const edgeFrame = useRef<number | null>(null);
  const dragX = useRef<number | null>(null);
  const lastFrameTime = useRef<number>(0);
  const gesture = useRef<{ kind: 'pointer' | 'touch'; mode: 'select' | 'pan'; id: number; x: number; y: number; startScroll: number; dragging: boolean } | null>(null);
  const suppressClick = useRef(false);
  const selectionVersion = useRef(0);
  const activeIndex = Math.max(0, items.findIndex(item => item.id === active));
  const position = dragPosition ?? pendingIndex ?? activeIndex;
  const highlightedIndex = Math.max(0, Math.min(items.length - 1, Math.round(position)));
  const current = items[highlightedIndex];
  const dragging = dragPosition !== null;

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); gesture.current = null; stopEdgeScroll(); setDragPosition(null); }
    };
    window.addEventListener('keydown', close); return () => { window.removeEventListener('keydown', close); stopEdgeScroll(); };
  }, []);

  // Dismiss the page list when the next interaction happens elsewhere. Do not
  // intercept or cancel that interaction: the tapped control still runs normally.
  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target) || menuTriggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside, true);
    document.addEventListener('click', dismissOutside, true);
    document.addEventListener('focusin', dismissOutside, true);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true);
      document.removeEventListener('click', dismissOutside, true);
      document.removeEventListener('focusin', dismissOutside, true);
    };
  }, [open]);
  useEffect(() => { setOpen(false); }, [active]);

  function revealIndex(index: number, behavior: ScrollBehavior = 'smooth') {
    const viewport = viewportRef.current;
    const button = navRef.current?.querySelectorAll<HTMLButtonElement>('.toolbar-item')[index];
    if (!viewport || !button) return;
    const visible = viewport.getBoundingClientRect(), target = button.getBoundingClientRect();
    let next = viewport.scrollLeft;
    if (target.left < visible.left) next += target.left - visible.left;
    else if (target.right > visible.right) next += target.right - visible.right;
    const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    next = Math.max(0, Math.min(max, next));
    if (Math.abs(next - viewport.scrollLeft) > 0.5) viewport.scrollTo({ left: next, behavior });
  }
  useEffect(() => {
    if (!dragging && pendingIndex === null) revealIndex(activeIndex);
  }, [activeIndex, pendingIndex, dragging]);
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let lastWidth = viewport.clientWidth;
    const observer = new ResizeObserver(() => {
      if (lastWidth === viewport.clientWidth) return;
      lastWidth = viewport.clientWidth;
      if (!gesture.current?.dragging) revealIndex(activeIndex, 'auto');
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [activeIndex]);

  function select(id: string) {
    setOpen(false);
    const ticket = ++selectionVersion.current;
    if (id === active) { setPendingIndex(null); revealIndex(activeIndex); return; }
    setPendingIndex(items.findIndex(item => item.id === id));
    // Hold the indicator on the chosen item until navigation (including a draft guard) finishes.
    void Promise.resolve(onSelect(id)).catch(() => {}).finally(() => {
      if (selectionVersion.current === ticket) setPendingIndex(null);
    });
  }
  function positionAt(clientX: number) {
    const rect = navRef.current?.getBoundingClientRect();
    if (!rect?.width || !items.length) return activeIndex;
    const visible = viewportRef.current?.getBoundingClientRect();
    const x = visible ? Math.max(visible.left, Math.min(visible.right, clientX)) : clientX;
    const normal = (x - rect.left) / rect.width * items.length - 0.5;
    return Math.max(0, Math.min(items.length - 1, normal));
  }
  function stopEdgeScroll() {
    dragX.current = null;
    if (edgeFrame.current !== null) cancelAnimationFrame(edgeFrame.current);
    edgeFrame.current = null;
    lastFrameTime.current = 0;
  }
  function updateDrag(clientX: number) {
    dragX.current = clientX;
    setDragPosition(positionAt(clientX));
    if (edgeFrame.current !== null) return;
    const tick = (now: number) => {
      const viewport = viewportRef.current;
      const x = dragX.current;
      if (!viewport || x === null || !gesture.current?.dragging) {
        stopEdgeScroll();
        return;
      }
      const rect = viewport.getBoundingClientRect();
      const zone = Math.min(28, rect.width / 4);
      const maximum = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      const dt = lastFrameTime.current ? Math.min(32, now - lastFrameTime.current) / 16.67 : 1;
      lastFrameTime.current = now;
      // When held against either edge, slowly reveal hidden icons without a native scrollbar.
      let pressure = 0;
      if (zone > 0 && x < rect.left + zone) pressure = -Math.min(1, (rect.left + zone - x) / zone);
      else if (zone > 0 && x > rect.right - zone) pressure = Math.min(1, (x - rect.right + zone) / zone);
      if (maximum > 0 && pressure !== 0) {
        const before = viewport.scrollLeft;
        const delta = Math.sign(pressure) * (0.9 + Math.abs(pressure) * 2.1) * dt;
        viewport.scrollLeft = Math.max(0, Math.min(maximum, before + delta));
        if (viewport.scrollLeft !== before) setDragPosition(positionAt(x));
      }
      edgeFrame.current = requestAnimationFrame(tick);
    };
    edgeFrame.current = requestAnimationFrame(tick);
  }
  function finishAt(clientX: number) {
    gesture.current = null;
    stopEdgeScroll();
    suppressClick.current = true;
    const target = items[Math.round(positionAt(clientX))];
    setDragPosition(null);
    if (target) select(target.id);
  }
  // The selected pill is a scrubber; the rest of an overflowing rail can be
  // swiped freely to reveal more tools, without changing the current page.
  function gestureMode(target: EventTarget | null): 'select' | 'pan' {
    const viewport = viewportRef.current;
    const overflow = viewport && viewport.scrollWidth > viewport.clientWidth + 1;
    const selected = target instanceof Element && target.closest('.toolbar-item.highlighted');
    return overflow && !selected ? 'pan' : 'select';
  }
  function startGesture(event: PointerEvent<HTMLElement>) {
    // Native touch events take priority, while touch pointer events also provide a fallback.
    if (!event.isPrimary || event.button !== 0 || (event.pointerType === 'touch' && gesture.current?.kind === 'touch')) return;
    stopEdgeScroll();
    const vp = viewportRef.current;
    suppressClick.current = false;
    const mode = gestureMode(event.target);
    // Native touch scrolling supplies momentum and works with iOS Safari.
    if (event.pointerType === 'touch' && mode === 'pan') { gesture.current = null; return; }
    if (vp) vp.scrollTo({left: vp.scrollLeft, behavior: 'auto'});
    gesture.current = { kind: 'pointer', mode, id: event.pointerId, x: event.clientX, y: event.clientY, startScroll: vp?.scrollLeft ?? 0, dragging: false };
  }
  function moveGesture(event: PointerEvent<HTMLElement>) {
    const g = gesture.current;
    if (g?.kind !== 'pointer' || g.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX - g.x), dy = Math.abs(event.clientY - g.y);
    if (!g.dragging) {
      if (dy >= 10 && dy > dx) { gesture.current = null; return; }
      if (dx < 5 || dx <= dy) return;
      g.dragging = true;
      setOpen(false);
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* optional on older browsers */ }
    }
    event.preventDefault();
    if (g.mode === 'pan') {
      const vp = viewportRef.current;
      if (vp) vp.scrollLeft = g.startScroll + g.x - event.clientX;
    } else updateDrag(event.clientX);
  }
  function endGesture(event: PointerEvent<HTMLElement>) {
    const g = gesture.current;
    if (g?.kind !== 'pointer' || g.id !== event.pointerId) return;
    if (!g.dragging) { gesture.current = null; return; } // A tap uses the native button click.
    event.preventDefault();
    if (g.mode === 'pan') {
      gesture.current = null;
      suppressClick.current = true;
    } else finishAt(event.clientX);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function cancelGesture(event: PointerEvent<HTMLElement>) {
    const g = gesture.current;
    if (g?.kind !== 'pointer' || g.id !== event.pointerId) return;
    // A child button can lose its implicit capture when capture is transferred to the nav.
    if (event.type === 'lostpointercapture' && event.target !== event.currentTarget) return;
    gesture.current = null; stopEdgeScroll(); setDragPosition(null);
  }

  // Native non-passive touchmove makes dragging reliable on iOS Safari as well as Android.
  // Touch events remain associated with the original surface even when the finger leaves it.
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const findTouch = (list: TouchList, id: number) => Array.from(list).find(touch => touch.identifier === id);
    const touchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) { gesture.current = null; stopEdgeScroll(); setDragPosition(null); return; }
      const touch = event.changedTouches[0];
      if (!touch) return;
      stopEdgeScroll();
      const vp = viewportRef.current;
      suppressClick.current = false;
      // Do not preventDefault for a swipe outside the selected pill. The
      // overflow viewport handles the gesture and decelerates naturally.
      if (gestureMode(event.target) === 'pan') { gesture.current = null; return; }
      if (vp) vp.scrollTo({left: vp.scrollLeft, behavior: 'auto'});
      gesture.current = { kind: 'touch', mode: 'select', id: touch.identifier, x: touch.clientX, y: touch.clientY, startScroll: vp?.scrollLeft ?? 0, dragging: false };
    };
    const touchMove = (event: TouchEvent) => {
      const g = gesture.current;
      if (g?.kind !== 'touch') return;
      const touch = findTouch(event.touches, g.id);
      if (!touch) return;
      const dx = Math.abs(touch.clientX - g.x), dy = Math.abs(touch.clientY - g.y);
      if (!g.dragging) {
        if (dy >= 12 && dy > dx) { gesture.current = null; setDragPosition(null); return; }
        if (dx < 5 || dx <= dy) return;
        g.dragging = true;
        setOpen(false);
      }
      if (event.cancelable) event.preventDefault();
      updateDrag(touch.clientX);
    };
    const touchEnd = (event: TouchEvent) => {
      const g = gesture.current;
      if (g?.kind !== 'touch') return;
      const touch = findTouch(event.changedTouches, g.id);
      if (!touch) return;
      const dx = Math.abs(touch.clientX - g.x), dy = Math.abs(touch.clientY - g.y);
      if (!g.dragging && !(dx >= 5 && dx > dy)) { gesture.current = null; return; }
      if (event.cancelable) event.preventDefault();
      finishAt(touch.clientX);
    };
    const touchCancel = (event: TouchEvent) => {
      const g = gesture.current;
      if (g?.kind !== 'touch' || !findTouch(event.changedTouches, g.id)) return;
      gesture.current = null; stopEdgeScroll(); setDragPosition(null);
    };
    nav.addEventListener('touchstart', touchStart, { passive: true });
    nav.addEventListener('touchmove', touchMove, { passive: false });
    nav.addEventListener('touchend', touchEnd, { passive: false });
    nav.addEventListener('touchcancel', touchCancel, { passive: true });
    return () => {
      nav.removeEventListener('touchstart', touchStart);
      nav.removeEventListener('touchmove', touchMove);
      nav.removeEventListener('touchend', touchEnd);
      nav.removeEventListener('touchcancel', touchCancel);
    };
  }, [items, active, onSelect]);

  function interceptClick(event: MouseEvent<HTMLElement>) {
    if (suppressClick.current && event.detail !== 0) {
      suppressClick.current = false; event.preventDefault(); event.stopPropagation();
    }
  }
  const slotPercent = 100 / Math.max(1, items.length);
  return <div className="floating-toolbar">
    {dragging && <span className="toolbar-drag-label" aria-hidden="true">{current?.title}</span>}
    <button className="glass-orb toolbar-home-orb" aria-label="返回首頁" onClick={() => select(items[0].id)}><Home/></button>
    <div className="toolbar-capsule">
      <div className="toolbar-current"><span>{current?.title}</span></div>
      <div ref={viewportRef} className="toolbar-viewport">
      <nav ref={navRef} className="toolbar-scrubber" aria-label="主要導覽" data-dragging={dragging} style={{ '--toolbar-count': items.length, '--toolbar-slot': `${slotPercent}%`, '--toolbar-left': `${slotPercent * position}%` } as CSSProperties}
        onPointerDown={startGesture} onPointerMove={moveGesture} onPointerUp={endGesture}
        onPointerCancel={cancelGesture} onLostPointerCapture={cancelGesture}
        onPointerLeave={event => { if (event.pointerType !== 'touch' && gesture.current?.kind === 'pointer' && !gesture.current.dragging) cancelGesture(event); }}
        onClickCapture={interceptClick}>
        {items.map(({ id, title, icon: Icon }, index) => <button key={id} type="button" className={`toolbar-item ${id === active ? 'active' : ''} ${index === highlightedIndex ? 'highlighted' : ''}`} aria-label={title} title={title} aria-current={id === active ? 'page' : undefined} onClick={() => select(id)}><Icon/><span className="page-dot"/></button>)}
      </nav>
      </div>
    </div>
    <button ref={menuTriggerRef} className="glass-orb" aria-label="頁面清單" aria-expanded={open} aria-controls="page-menu" onClick={() => setOpen(!open)}>{open ? <X/> : <List/>}</button>
    {open && <div ref={menuRef} id="page-menu" className="page-menu glass-card" role="menu" aria-label="所有頁面">{items.map(({ id, title, icon: Icon }) => <button key={id} role="menuitem" onClick={() => { setOpen(false); select(id); }}><Icon/>{title}</button>)}</div>}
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
