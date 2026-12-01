import { useCallback, useRef, useState } from 'react';
import App from './App';
import {
  buildProjectFile,
  copyProjectStorage,
  deleteProjectStorage,
  downloadText,
  EMPTY_PROJECT,
  loadIndex,
  mergePresets,
  newProjectId,
  parseProjectFile,
  safeFileName,
  saveIndex,
  uniqueName,
  writeCfgRaw,
  writeProject,
  type ProjectIndex,
} from './storage/projects';
import { ProjectMenu } from './ui/ProjectMenu';

/** Список проектов и переключение между ними; сам редактор — App (пересоздаётся при смене проекта). */
export default function Root() {
  const [idx, setIdx] = useState<ProjectIndex>(loadIndex);
  const current = idx.list.find((p) => p.id === idx.currentId) ?? idx.list[0];

  const update = useCallback((f: (i: ProjectIndex) => ProjectIndex) => {
    setIdx((i) => {
      const n = f(i);
      saveIndex(n);
      return n;
    });
  }, []);

  // Отметка «изменён» — не чаще раза в 5 секунд, чтобы не перерисовывать на каждый клик
  const lastTouch = useRef(0);
  const touch = useCallback(() => {
    const now = Date.now();
    if (now - lastTouch.current < 5000) return;
    lastTouch.current = now;
    update((i) => ({ ...i, list: i.list.map((p) => (p.id === i.currentId ? { ...p, updatedAt: now } : p)) }));
  }, [update]);

  function addProject(name: string, prepare: (id: string) => void) {
    const id = newProjectId();
    prepare(id);
    update((i) => ({
      currentId: id,
      list: [...i.list, { id, name: uniqueName(name, i.list), updatedAt: Date.now() }],
    }));
  }

  function create() {
    const name = prompt('Название нового проекта', 'Новый дом');
    if (name === null) return;
    addProject(name.trim() || 'Новый дом', (id) => writeProject(id, EMPTY_PROJECT));
  }

  function duplicate() {
    addProject(`${current.name} (копия)`, (id) => copyProjectStorage(current.id, id));
  }

  function rename() {
    const name = prompt('Новое название проекта', current.name);
    if (!name?.trim()) return;
    update((i) => ({ ...i, list: i.list.map((p) => (p.id === current.id ? { ...p, name: name.trim() } : p)) }));
  }

  function remove() {
    if (!confirm(`Удалить проект «${current.name}»? Это не отменить (если нужен — сначала сохраните в файл).`)) return;
    deleteProjectStorage(current.id);
    update((i) => {
      const list = i.list.filter((p) => p.id !== current.id);
      if (list.length) return { currentId: [...list].sort((a, b) => b.updatedAt - a.updatedAt)[0].id, list };
      const id = newProjectId();
      writeProject(id, EMPTY_PROJECT);
      return { currentId: id, list: [{ id, name: 'Новый дом', updatedAt: Date.now() }] };
    });
  }

  function exportFile() {
    const file = buildProjectFile(current.id, current.name);
    downloadText(`${safeFileName(current.name)}.homebuilder.json`, JSON.stringify(file, null, 1));
  }

  async function importFile(f: File) {
    try {
      const data = parseProjectFile(await f.text());
      mergePresets(data.presets ?? []);
      addProject(data.name, (id) => {
        writeProject(id, data.project);
        writeCfgRaw(id, data.cfg);
      });
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <App
      key={current.id}
      projectId={current.id}
      projectName={current.name}
      onSaved={touch}
      projectMenu={
        <ProjectMenu
          projects={idx.list}
          current={current}
          onOpen={(id) => update((i) => ({ ...i, currentId: id }))}
          onCreate={create}
          onDuplicate={duplicate}
          onRename={rename}
          onDelete={remove}
          onExport={exportFile}
          onImport={importFile}
        />
      }
    />
  );
}
