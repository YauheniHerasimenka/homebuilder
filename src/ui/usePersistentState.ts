import { useEffect, useState } from 'react';

export function usePersistentState<T extends object>(key: string, defaults: T) {
  const [state, setState] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return { ...defaults, ...JSON.parse(raw) };
    } catch {
      /* нет доступа к хранилищу — работаем со значениями по умолчанию */
    }
    return defaults;
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }, [key, state]);

  return [state, setState] as const;
}
