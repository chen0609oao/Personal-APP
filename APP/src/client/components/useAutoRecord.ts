import { useEffect, useReducer, useRef, useState } from 'react';
import { AutoSaver } from './AutoSaver';
import { useData } from '../data/context';
import { useDraft } from './common';
import type { Entity, Row } from '../../shared/domain';
export function useAutoRecord<T extends Record<string, string>>(entity: Entity, id: string, initial: T, row?: Row, draftScope?: string) {
  const data = useData(), dataRef = useRef(data), rowRef = useRef(row); dataRef.current = data;
  const [, notify] = useReducer(n => n + 1, 0);
  const [generation] = useState(data.state.generation);
  const [saver] = useState(() => new AutoSaver<T>(initial, async value => { rowRef.current = await dataRef.current.save(entity, value, rowRef.current, id, generation); }, notify));
  useEffect(() => { saver.disposed = false; return () => saver.dispose(); }, [saver]);
  useEffect(() => {
    if (row && row.revision !== rowRef.current?.revision && !saver.dirty && !saver.running) {
      rowRef.current = row; saver.value = initial; saver.saved = initial; notify();
    }
  }, [row?.revision, initial, row, saver]);
  useDraft(`${entity}-${id}${draftScope ? `-${draftScope}` : ''}`, { dirty: () => saver.unsettled, flush: () => saver.flush(), discard: () => saver.discard() });
  return { saver, rowRef };
}
