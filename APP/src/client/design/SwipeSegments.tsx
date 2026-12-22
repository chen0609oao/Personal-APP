import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';

type Segment<T extends string> = { value: T; label: string };
type Gesture = { kind: 'pointer' | 'touch'; id: number; x: number; y: number; dragging: boolean };

/** A two-way (or multi-way) segmented switch with a pill that follows the finger. */
export function SwipeSegments<T extends string>({ options, value, onChange, label, className = '' }: {
  options: readonly Segment<T>[];
  value: T;
  onChange: (value: T) => void | Promise<void>;
  label: string;
  className?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const selectionTicket = useRef(0);
  const [dragPosition, setDragPosition] = useState<number | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const active = Math.max(0, options.findIndex(option => option.value === value));
  const position = dragPosition ?? pending ?? active;
  const highlighted = Math.round(position);
  const slot = 100 / Math.max(1, options.length);

  function select(index: number) {
    const option = options[index];
    if (!option || option.value === value) { setPending(null); return; }
    const ticket = ++selectionTicket.current;
    setPending(index);
    // A settings change may wait for the existing unsaved-draft confirmation.
    void (async () => {
      try { await onChange(option.value); }
      finally { if (selectionTicket.current === ticket) setPending(null); }
    })().catch(() => undefined);
  }
  function positionAt(clientX: number) {
    const rect = track.current?.getBoundingClientRect();
    if (!rect?.width) return active;
    return Math.max(0, Math.min(options.length - 1, (clientX - rect.left) / rect.width * options.length - 0.5));
  }
  function reset() {
    gesture.current = null;
    setDragPosition(null);
  }
  function finish(clientX: number) {
    const next = Math.round(positionAt(clientX));
    suppressClick.current = true;
    reset();
    select(next);
  }
  function startPointer(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || (event.pointerType === 'touch' && gesture.current?.kind === 'touch')) return;
    suppressClick.current = false;
    gesture.current = { kind: 'pointer', id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  }
  function movePointer(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (g?.kind !== 'pointer' || g.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX - g.x), dy = Math.abs(event.clientY - g.y);
    if (!g.dragging) {
      if (dy >= 10 && dy > dx) { reset(); return; }
      if (dx < 5 || dx <= dy) return;
      g.dragging = true;
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* older browsers */ }
    }
    event.preventDefault();
    setDragPosition(positionAt(event.clientX));
  }
  function endPointer(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (g?.kind !== 'pointer' || g.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX - g.x), dy = Math.abs(event.clientY - g.y);
    if (!g.dragging && !(dx >= 5 && dx > dy)) { reset(); return; }
    event.preventDefault();
    finish(event.clientX);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function cancelPointer(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (g?.kind !== 'pointer' || g.id !== event.pointerId) return;
    if (event.type === 'lostpointercapture' && event.target !== event.currentTarget) return;
    reset();
  }

  // Use non-passive horizontal touch movement in Safari, as in the main toolbar.
  // A vertical gesture is deliberately left alone so the page can scroll normally.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const findTouch = (list: TouchList, id: number) => Array.from(list).find(touch => touch.identifier === id);
    const touchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) { reset(); return; }
      const touch = event.changedTouches[0];
      if (!touch) return;
      suppressClick.current = false;
      gesture.current = { kind: 'touch', id: touch.identifier, x: touch.clientX, y: touch.clientY, dragging: false };
    };
    const touchMove = (event: TouchEvent) => {
      const g = gesture.current;
      if (g?.kind !== 'touch') return;
      const touch = findTouch(event.touches, g.id);
      if (!touch) return;
      const dx = Math.abs(touch.clientX - g.x), dy = Math.abs(touch.clientY - g.y);
      if (!g.dragging) {
        if (dy >= 10 && dy > dx) { reset(); return; }
        if (dx < 5 || dx <= dy) return;
        g.dragging = true;
      }
      if (event.cancelable) event.preventDefault();
      setDragPosition(positionAt(touch.clientX));
    };
    const touchEnd = (event: TouchEvent) => {
      const g = gesture.current;
      if (g?.kind !== 'touch') return;
      const touch = findTouch(event.changedTouches, g.id);
      if (!touch) return;
      const dx = Math.abs(touch.clientX - g.x), dy = Math.abs(touch.clientY - g.y);
      if (!g.dragging && !(dx >= 5 && dx > dy)) { reset(); return; }
      if (event.cancelable) event.preventDefault();
      finish(touch.clientX);
    };
    const touchCancel = (event: TouchEvent) => {
      if (gesture.current?.kind === 'touch' && findTouch(event.changedTouches, gesture.current.id)) reset();
    };
    el.addEventListener('touchstart', touchStart, { passive: true });
    el.addEventListener('touchmove', touchMove, { passive: false });
    el.addEventListener('touchend', touchEnd, { passive: false });
    el.addEventListener('touchcancel', touchCancel, { passive: true });
    return () => {
      el.removeEventListener('touchstart', touchStart);
      el.removeEventListener('touchmove', touchMove);
      el.removeEventListener('touchend', touchEnd);
      el.removeEventListener('touchcancel', touchCancel);
    };
  }, [options, value, onChange]);

  function captureClick(event: MouseEvent<HTMLDivElement>) {
    if (suppressClick.current && event.detail !== 0) {
      suppressClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    }
  }
  return <div className={`segmented swipe-segmented ${className}`} role="group" aria-label={label}>
    <div className="segment-track" ref={track} data-dragging={dragPosition !== null}
      style={{ '--segment-count': options.length, '--segment-slot': `${slot}%`, '--segment-left': `${slot * position}%` } as CSSProperties}
      onPointerDown={startPointer} onPointerMove={movePointer} onPointerUp={endPointer}
      onPointerCancel={cancelPointer} onLostPointerCapture={cancelPointer}
      onPointerLeave={event => { if (event.pointerType !== 'touch' && gesture.current?.kind === 'pointer' && !gesture.current.dragging) reset(); }}
      onClickCapture={captureClick}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          const next = Math.max(0, Math.min(options.length - 1, active + (event.key === 'ArrowRight' ? 1 : -1)));
          track.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
          select(next);
        } else if (event.key === 'Escape') reset();
      }}>
      {options.map((option, index) => <button type="button" key={option.value} className="segment-button" aria-pressed={option.value === value} data-highlighted={highlighted === index} onClick={() => select(index)}>{option.label}</button>)}
    </div>
  </div>;
}
