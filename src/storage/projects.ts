import type { OpeningPreset, Project } from '../core/types';

/** Проекты в браузере: оглавление + данные и настройки каждого проекта под своими ключами. */

export interface ProjectMeta {
  id: string;
  name: string;
  updatedAt: number;
}

export interface ProjectIndex {
  currentId: string;
  list: ProjectMeta[];
}

const INDEX_KEY = 'homebuilder.projects';
const dataKey = (id: string) => `homebuilder.data.${id}`;
export const cfgKey = (id: string) => `homebuilder.cfg.${id}`;
export const PRESETS_KEY = 'homebuilder.presets';

// ключи до появления проектов — переносятся в первый проект
const LEGACY_DATA = 'homebuilder.project.v3';
const LEGACY_WALLS = 'homebuilder.walls.v2';
const LEGACY_CFG = 'homebuilder.settings.v2';

export const EMPTY_PROJECT: Project = { walls: [], openings: [], slabs: [], lines: [] };

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function set(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* хранилище недоступно или переполнено */
  }
}
function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export const newProjectId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function loadIndex(): ProjectIndex {
  const raw = get(INDEX_KEY);
  if (raw) {
    try {
      const idx = JSON.parse(raw) as ProjectIndex;
      if (idx.list?.length) {
        if (!idx.list.some((p) => p.id === idx.currentId)) idx.currentId = idx.list[0].id;
        return idx;
      }
    } catch {
      /* битое оглавление — создадим заново */
    }
  }
  // Первый запуск: текущий дом (если был) становится проектом «Мой дом»
  const id = newProjectId();
  const legacy = get(LEGACY_DATA);
  const legacyWalls = get(LEGACY_WALLS);
  if (legacy) set(dataKey(id), legacy);
  else if (legacyWalls) set(dataKey(id), JSON.stringify({ walls: JSON.parse(legacyWalls), openings: [], slabs: [] }));
  const legacyCfg = get(LEGACY_CFG);
  if (legacyCfg) set(cfgKey(id), legacyCfg);
  const idx: ProjectIndex = { currentId: id, list: [{ id, name: 'Мой дом', updatedAt: Date.now() }] };
  saveIndex(idx);
  return idx;
}

export function saveIndex(idx: ProjectIndex) {
  set(INDEX_KEY, JSON.stringify(idx));
}

export function readProject(id: string): Project | null {
  const raw = get(dataKey(id));
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    return { walls: p.walls ?? [], openings: p.openings ?? [], slabs: p.slabs ?? [], lines: p.lines ?? [], collector: p.collector ?? null, noHeating: p.noHeating ?? [], columns: p.columns ?? [], colors: p.colors ?? {}, mauerlatSegs: p.mauerlatSegs ?? [] };
  } catch {
    return null;
  }
}

export function writeProject(id: string, p: Project) {
  set(dataKey(id), JSON.stringify(p));
}

export function readCfgRaw(id: string): unknown {
  const raw = get(cfgKey(id));
  try {
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

export function writeCfgRaw(id: string, cfg: unknown) {
  if (cfg !== undefined) set(cfgKey(id), JSON.stringify(cfg));
}

export function copyProjectStorage(from: string, to: string) {
  const d = get(dataKey(from));
  const c = get(cfgKey(from));
  if (d) set(dataKey(to), d);
  if (c) set(cfgKey(to), c);
}

export function deleteProjectStorage(id: string) {
  remove(dataKey(id));
  remove(cfgKey(id));
}

export function readPresets(): OpeningPreset[] {
  try {
    return (JSON.parse(get(PRESETS_KEY) ?? '{}').list as OpeningPreset[]) ?? [];
  } catch {
    return [];
  }
}

/** Добавить шаблоны проёмов из файла к своим (без дублей по id). */
export function mergePresets(incoming: OpeningPreset[]) {
  const own = readPresets();
  const ids = new Set(own.map((p) => p.id));
  set(PRESETS_KEY, JSON.stringify({ list: [...own, ...incoming.filter((p) => !ids.has(p.id))] }));
}

// ---------------------------------------------------------------- файл проекта

export interface ProjectFile {
  app: 'homebuilder';
  version: 1;
  name: string;
  savedAt: string;
  project: Project;
  cfg?: unknown;
  presets?: OpeningPreset[];
}

export function buildProjectFile(id: string, name: string): ProjectFile {
  const usedPresets = readPresets();
  return {
    app: 'homebuilder',
    version: 1,
    name,
    savedAt: new Date().toISOString(),
    project: readProject(id) ?? EMPTY_PROJECT,
    cfg: readCfgRaw(id),
    presets: usedPresets,
  };
}

export function parseProjectFile(text: string): ProjectFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Файл не похож на проект HomeBuilder (это не JSON).');
  }
  const f = data as Partial<ProjectFile>;
  if (f.app !== 'homebuilder' || !f.project || !Array.isArray(f.project.walls)) {
    throw new Error('Файл не похож на проект HomeBuilder.');
  }
  return {
    app: 'homebuilder',
    version: 1,
    name: typeof f.name === 'string' && f.name.trim() ? f.name.trim() : 'Проект из файла',
    savedAt: f.savedAt ?? '',
    project: { walls: f.project.walls, openings: f.project.openings ?? [], slabs: f.project.slabs ?? [], lines: f.project.lines ?? [], collector: f.project.collector ?? null, noHeating: f.project.noHeating ?? [], columns: f.project.columns ?? [], colors: f.project.colors ?? {}, mauerlatSegs: f.project.mauerlatSegs ?? [] },
    cfg: f.cfg,
    presets: Array.isArray(f.presets) ? f.presets : [],
  };
}

/** Имя, которого ещё нет в списке: «Дом», «Дом (2)», … */
export function uniqueName(name: string, list: ProjectMeta[]) {
  const names = new Set(list.map((p) => p.name));
  if (!names.has(name)) return name;
  for (let i = 2; ; i++) if (!names.has(`${name} (${i})`)) return `${name} (${i})`;
}

export function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Имя файла без запрещённых в Windows символов. */
export const safeFileName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'проект';
