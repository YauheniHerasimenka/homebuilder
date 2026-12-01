import { useCallback, useState } from 'react';

interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

const LIMIT = 200;

/** Состояние с отменой/повтором. */
export function useHistory<T>(initial: () => T) {
  const [h, setH] = useState<History<T>>(() => ({ past: [], present: initial(), future: [] }));

  const set = useCallback((update: (prev: T) => T) => {
    setH((h) => {
      const next = update(h.present);
      if (next === h.present) return h;
      return { past: [...h.past.slice(-LIMIT), h.present], present: next, future: [] };
    });
  }, []);

  const undo = useCallback(() => {
    setH((h) =>
      h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h,
    );
  }, []);

  const redo = useCallback(() => {
    setH((h) =>
      h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h,
    );
  }, []);

  return { value: h.present, set, undo, redo, canUndo: h.past.length > 0, canRedo: h.future.length > 0 };
}
