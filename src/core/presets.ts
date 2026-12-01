import type { OpeningPreset } from './types';

/**
 * Типовые проёмы (размеры проёма в кладке, мм).
 * Окна — распространённые в частном строительстве РБ размеры ПВХ-окон, низ — от чистого пола.
 * Двери — проём под полотно: полотно + ~100 мм на коробку и монтажный шов, высота 2070–2100.
 */
export const STANDARD_PRESETS: OpeningPreset[] = [
  { id: 'w-600x600', kind: 'window', name: 'Окно 600×600 (санузел, котельная)', width: 600, height: 600, sill: 1400 },
  { id: 'w-900x1200', kind: 'window', name: 'Окно 900×1200', width: 900, height: 1200, sill: 900 },
  { id: 'w-1200x1400', kind: 'window', name: 'Окно 1200×1400', width: 1200, height: 1400, sill: 800 },
  { id: 'w-1200x1500', kind: 'window', name: 'Окно 1200×1500', width: 1200, height: 1500, sill: 800 },
  { id: 'w-1500x1500', kind: 'window', name: 'Окно 1500×1500', width: 1500, height: 1500, sill: 800 },
  { id: 'w-1800x1500', kind: 'window', name: 'Окно 1800×1500', width: 1800, height: 1500, sill: 800 },
  { id: 'w-2100x1500', kind: 'window', name: 'Окно 2100×1500', width: 2100, height: 1500, sill: 800 },
  { id: 'd-700', kind: 'door', name: 'Межкомнатная 600 (проём 700×2070)', width: 700, height: 2070, sill: 0 },
  { id: 'd-800', kind: 'door', name: 'Межкомнатная 700 (проём 800×2070)', width: 800, height: 2070, sill: 0 },
  { id: 'd-900', kind: 'door', name: 'Межкомнатная 800 (проём 900×2070)', width: 900, height: 2070, sill: 0 },
  { id: 'd-1000', kind: 'door', name: 'Межкомнатная 900 (проём 1000×2070)', width: 1000, height: 2070, sill: 0 },
  { id: 'd-entry', kind: 'door', name: 'Входная (проём 1000×2100)', width: 1000, height: 2100, sill: 0 },
  { id: 'd-balcony', kind: 'door', name: 'Балконная / на террасу (900×2100)', width: 900, height: 2100, sill: 0 },
  { id: 'd-double', kind: 'door', name: 'Двустворчатая (проём 1300×2100)', width: 1300, height: 2100, sill: 0 },
];
