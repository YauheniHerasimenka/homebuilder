export interface CutNeed {
  id: number;
  length: number;
  height: number;
}

export interface Offcut {
  length: number;
  height: number;
  stock: number;
}

export interface CutAssignment {
  stock: number;
  fromOffcut: boolean;
}

export interface CutPlan {
  assignments: Map<number, CutAssignment>;
  /** Сколько новых блоков ушло на резку */
  stockUsed: number;
  /** Неиспользованные полезные обрезки */
  leftovers: Offcut[];
}

/** Обрезок ниже этой высоты считается отходом, мм */
export const MIN_OFFCUT_HEIGHT = 50;

/**
 * Подбор блоков под резаные куски с повторным использованием обрезков.
 * Жадно: крупные куски первыми, из обрезков выбирается наименьший подходящий.
 * Рез «гильотинный»: остаток по длине (на полную высоту исходника) и остаток по высоте над куском.
 */
export function planCuts(
  needs: CutNeed[],
  block: { length: number; height: number },
  minLength: number,
  firstStockId = 0,
): CutPlan {
  const sorted = [...needs].sort((a, b) => b.length - a.length || b.height - a.height);
  const offcuts: Offcut[] = [];
  const assignments = new Map<number, CutAssignment>();
  let next = firstStockId;

  for (const n of sorted) {
    let best = -1;
    for (let i = 0; i < offcuts.length; i++) {
      const o = offcuts[i];
      if (o.length < n.length || o.height < n.height) continue;
      if (best < 0 || o.length * o.height < offcuts[best].length * offcuts[best].height) best = i;
    }

    let base: Offcut;
    let fromOffcut: boolean;
    if (best >= 0) {
      base = offcuts.splice(best, 1)[0];
      fromOffcut = true;
    } else {
      base = { length: block.length, height: block.height, stock: next++ };
      fromOffcut = false;
    }
    assignments.set(n.id, { stock: base.stock, fromOffcut });

    const restLength = base.length - n.length;
    if (restLength >= minLength) {
      offcuts.push({ length: restLength, height: base.height, stock: base.stock });
    }
    const restHeight = base.height - n.height;
    if (restHeight >= MIN_OFFCUT_HEIGHT && n.length >= minLength) {
      offcuts.push({ length: n.length, height: restHeight, stock: base.stock });
    }
  }

  return { assignments, stockUsed: next - firstStockId, leftovers: offcuts };
}
