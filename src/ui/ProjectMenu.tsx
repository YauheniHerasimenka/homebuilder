import { useRef, useState } from 'react';
import type { ProjectMeta } from '../storage/projects';
import { ContextMenu } from './ContextMenu';

interface Props {
  projects: ProjectMeta[];
  current: ProjectMeta;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onDuplicate: () => void;
  onRename: () => void;
  onDelete: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
}

const when = (t: number) =>
  new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function ProjectMenu(props: Props) {
  const { projects, current } = props;
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const close = () => setPos(null);
  const run = (fn: () => void) => () => {
    close();
    fn();
  };

  return (
    <div className="project-menu">
      <button
        type="button"
        className="project-button"
        onClick={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          setPos(pos ? null : { x: r.left, y: r.bottom + 4 });
        }}
        title="Проекты"
      >
        <span className="project-name">{current.name}</span>
        <span className="chevron">▾</span>
      </button>
      <span className="muted autosave">автосохранение в браузере</span>

      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) props.onImport(f);
        }}
      />

      {pos && (
        <ContextMenu x={pos.x} y={pos.y} onClose={close}>
          <div className="project-list">
            <h2>Проекты</h2>
            <ul>
              {[...projects]
                .sort((a, b) => b.updatedAt - a.updatedAt)
                .map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className={p.id === current.id ? 'on' : ''}
                      onClick={run(() => props.onOpen(p.id))}
                    >
                      <span>{p.name}</span>
                      <small>{when(p.updatedAt)}</small>
                    </button>
                  </li>
                ))}
            </ul>
            <div className="menu-actions">
              <button type="button" onClick={run(props.onCreate)}>
                + Новый проект
              </button>
              <button type="button" onClick={run(props.onDuplicate)}>
                Дублировать «{current.name}»
              </button>
              <button type="button" onClick={run(props.onRename)}>
                Переименовать
              </button>
              <button type="button" className="danger-text" onClick={run(props.onDelete)}>
                Удалить проект
              </button>
            </div>
            <div className="menu-actions">
              <button type="button" onClick={run(props.onExport)}>
                Сохранить в файл…
              </button>
              <button type="button" onClick={run(() => fileRef.current?.click())}>
                Открыть из файла…
              </button>
            </div>
            <p className="muted small">
              Файл проекта (.json) переносит дом на другой компьютер или в версию сайта на GitHub — вместе с вашими
              шаблонами проёмов.
            </p>
          </div>
        </ContextMenu>
      )}
    </div>
  );
}
