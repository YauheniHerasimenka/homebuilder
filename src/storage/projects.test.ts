import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildProjectFile,
  loadIndex,
  parseProjectFile,
  readProject,
  uniqueName,
  writeProject,
} from './projects';

// простая замена localStorage для тестов
class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  clear() {
    this.m.clear();
  }
}

beforeEach(() => {
  (globalThis as unknown as { localStorage: MemStorage }).localStorage = new MemStorage();
});

const walls = [{ id: 1, a: { x: 0, y: 0 }, b: { x: 6000, y: 0 }, block: { length: 625, height: 250, thickness: 300 } }];

describe('проекты в браузере', () => {
  it('первый запуск переносит старый дом в проект «Мой дом»', () => {
    localStorage.setItem('homebuilder.project.v3', JSON.stringify({ walls, openings: [] }));
    localStorage.setItem('homebuilder.settings.v2', JSON.stringify({ height: 2770 }));
    const idx = loadIndex();
    expect(idx.list).toHaveLength(1);
    expect(idx.list[0].name).toBe('Мой дом');
    expect(readProject(idx.currentId)!.walls).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(`homebuilder.cfg.${idx.currentId}`)!).height).toBe(2770);
    // повторная загрузка — то же оглавление
    expect(loadIndex().currentId).toBe(idx.currentId);
  });

  it('файл проекта: сохранение и разбор', () => {
    const idx = loadIndex();
    writeProject(idx.currentId, { walls, openings: [], slabs: [] });
    const file = buildProjectFile(idx.currentId, 'Дача');
    const back = parseProjectFile(JSON.stringify(file));
    expect(back.name).toBe('Дача');
    expect(back.project.walls).toHaveLength(1);
  });

  it('чужой файл не принимается', () => {
    expect(() => parseProjectFile('{"a":1}')).toThrow();
    expect(() => parseProjectFile('не json')).toThrow();
  });

  it('уникальные имена', () => {
    const list = [{ id: 'a', name: 'Дом', updatedAt: 0 }, { id: 'b', name: 'Дом (2)', updatedAt: 0 }];
    expect(uniqueName('Дом', list)).toBe('Дом (3)');
    expect(uniqueName('Баня', list)).toBe('Баня');
  });
});
