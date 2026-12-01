import { describe, expect, it } from 'vitest';
import { computeBaseCourse, DEFAULT_BASE_COURSE } from '../core/baseCourse';
import { DEFAULT_SETTINGS } from '../core/catalog';
import { estimateProject } from '../core/estimate';
import { computeFormwork, DEFAULT_FORMWORK, DEFAULT_RING_FORMWORK } from '../core/formwork';
import { computeFoundation, DEFAULT_FOUNDATION } from '../core/foundation';
import { computeMasonryRebar, DEFAULT_MASONRY_REBAR } from '../core/masonryRebar';
import { computeRebar, DEFAULT_REBAR } from '../core/rebar';
import { computeRing, DEFAULT_RING } from '../core/ring';
import { findRooms } from '../core/rooms';
import type { Opening, Wall } from '../core/types';
import { buildEstimateDoc, type EstimateBundle } from './estimatePdf';

const mk = (id: number, ax: number, ay: number, bx: number, by: number): Wall => ({
  id,
  a: { x: ax, y: ay },
  b: { x: bx, y: by },
  block: { length: 625, height: 250, thickness: 300 },
});

function sampleBundle(): EstimateBundle {
  const walls = [mk(1, 0, 0, 9000, 0), mk(2, 9000, 0, 9000, 8000), mk(3, 9000, 8000, 0, 8000), mk(4, 0, 8000, 0, 0)];
  const openings: Opening[] = [{ id: 1, wallId: 1, kind: 'window', offset: 1400, width: 1500, height: 1500, sill: 800 }];
  const estimate = estimateProject(
    { walls, openings, height: 3000, floorOffset: 0, ring: { enabled: true, kind: 'u', height: 250 } },
    DEFAULT_SETTINGS,
  );
  const foundation = computeFoundation(walls, estimate.geometry, DEFAULT_FOUNDATION);
  return {
    height: 3000,
    floorOffset: 0,
    reservePct: 5,
    glueBagKg: 25,
    estimate,
    rooms: findRooms(walls, estimate.geometry),
    foundation: { settings: DEFAULT_FOUNDATION, result: foundation },
    formwork: { settings: DEFAULT_FORMWORK, result: computeFormwork(foundation!, 300, DEFAULT_FORMWORK) },
    slabRebar: {
      settings: DEFAULT_REBAR,
      result: computeRebar(foundation!.slab, foundation!.perimeterM, 300, foundation!.bottom, DEFAULT_REBAR),
    },
    baseCourse: { settings: DEFAULT_BASE_COURSE, result: computeBaseCourse(estimate, walls, DEFAULT_BASE_COURSE) },
    masonryRebar: { settings: DEFAULT_MASONRY_REBAR, result: computeMasonryRebar(estimate, walls, 2, DEFAULT_MASONRY_REBAR) },
    ring: { settings: DEFAULT_RING, result: computeRing(estimate, walls, DEFAULT_RING) },
    ringFormwork: { settings: DEFAULT_RING_FORMWORK, result: null },
  };
}

describe('смета PDF', () => {
  it('сводная ведомость содержит все материалы', () => {
    const doc = buildEstimateDoc(sampleBundle());
    const text = JSON.stringify(doc.content);
    for (const s of ['Помещение 1', 'Итого площадь комнат', 'Блок 625×250×300', 'U-блок', 'Клей', 'Бетон', 'Арматура Ø12', 'Арматура Ø8', 'Пиломатериал', 'Гидроизоляция', 'Цементно-песчаная']) {
      expect(text).toContain(s);
    }
  });

  it('pdfmake собирает валидный PDF с кириллицей', async () => {
    const [{ default: pdfMake }, fonts] = await Promise.all([
      import('pdfmake/build/pdfmake'),
      import('pdfmake/build/vfs_fonts'),
    ]);
    const f = fonts as unknown as { default?: Record<string, string> };
    (pdfMake as unknown as { vfs: Record<string, string> }).vfs = (f.default ?? fonts) as Record<string, string>;
    const buf: Buffer = await new Promise((resolve) =>
      pdfMake.createPdf(buildEstimateDoc(sampleBundle())).getBuffer((b: Buffer) => resolve(b)),
    );
    // для ручной проверки: PDF_OUT=путь npx vitest run src/export
    if (process.env.PDF_OUT) (await import('node:fs')).writeFileSync(process.env.PDF_OUT, buf);
    expect(buf.length).toBeGreaterThan(5000);
    expect(Buffer.from(buf).subarray(0, 4).toString()).toBe('%PDF');
  }, 30000);
});
