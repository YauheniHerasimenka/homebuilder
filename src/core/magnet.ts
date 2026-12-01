/** «Магнит»: длины стен кратны половине блока по наружному размеру. */

export interface MagnetBlock {
  /** Длина блока, мм */
  length: number;
  /** Толщина стены, мм */
  thickness: number;
  /** Шов, мм */
  joint: number;
}

/**
 * Ближайшая к raw длина по оси, при которой наружный размер (ось + толщина стены — стена от угла до угла)
 * укладывается целыми блоками и половинкой: n половин → n·(L + шов)/2 − шов.
 */
export function magnetAxisLength(raw: number, b: MagnetBlock): { length: number; halves: number } {
  const half = (b.length + b.joint) / 2;
  let n = Math.max(1, Math.round((Math.abs(raw) + b.thickness + b.joint) / half));
  let length = Math.round(n * half - b.joint - b.thickness);
  while (length < 100) {
    n++;
    length = Math.round(n * half - b.joint - b.thickness);
  }
  return { length, halves: n };
}

/** Сколько половин блока в наружном размере при данной длине по оси. */
export const halvesFor = (axis: number, b: MagnetBlock) =>
  Math.round((axis + b.thickness + b.joint) / ((b.length + b.joint) / 2));

/** «9½ бл.», «10 бл.», «½ бл.» */
export function halvesLabel(n: number) {
  const whole = Math.floor(n / 2);
  return `${whole > 0 || n % 2 === 0 ? whole : ''}${n % 2 ? '½' : ''} бл.`;
}
