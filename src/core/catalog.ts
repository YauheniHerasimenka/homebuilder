import type { BlockType, LayoutSettings } from './types';

const THICKNESSES = [100, 150, 200, 250, 300, 375, 400];

function series(length: number, height: number, thicknesses: number[]): BlockType[] {
  return thicknesses.map((t) => ({
    id: `${length}x${height}x${t}`,
    name: `${length}×${height}×${t}`,
    length,
    height,
    thickness: t,
  }));
}

/** Стандартные стеновые блоки (Д×В×Т, мм). */
export const STANDARD_BLOCKS: BlockType[] = [
  ...series(625, 250, THICKNESSES),
  ...series(600, 250, THICKNESSES),
  ...series(600, 200, [200, 250, 300, 375, 400]),
];

export const CUSTOM_BLOCK_ID = 'custom';

export function findBlock(id: string): BlockType | undefined {
  return STANDARD_BLOCKS.find((b) => b.id === id);
}

export const DEFAULT_SETTINGS: LayoutSettings = {
  joint: 2,
  bondOffset: 313,
  minPiece: 100,
  reservePct: 5,
  glueKgPerM2PerMm: 1.6,
  glueBagKg: 25,
  lintelBearing: 250,
  uBlockLength: 500,
};
