import type { CanvasEdge } from '../../../shared/project';

export type Box = { id: string; x: number; y: number; width: number; height: number };
export type Point = { x: number; y: number };
export type Arrange = 'grid' | 'masonry' | 'flow' | 'column' | 'row';
export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
/** Espaço entre blocos: cabe a bolinha de ligação dos dois lados. */
const GAP = 100;
export const GROUP_PAD = 48, GROUP_HEAD = 40;

export function bounds(boxes: Omit<Box, 'id'>[]) {
  const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x, height: Math.max(...boxes.map(box => box.y + box.height)) - y };
}
export const groupFrame = (boxes: Omit<Box, 'id'>[]) => { const box = bounds(boxes); return { x: box.x - GROUP_PAD, y: box.y - GROUP_PAD - GROUP_HEAD + 20, width: box.width + GROUP_PAD * 2, height: box.height + GROUP_PAD * 2 + GROUP_HEAD - 20 }; };
export const touches = (a: Omit<Box, 'id'>, b: Omit<Box, 'id'>, gap = 0) => a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;

/** Ordem de leitura: linhas de cima para baixo, cada uma da esquerda para a direita. */
export function readingOrder<T extends Omit<Box, 'id'>>(boxes: T[]): T[] {
  const rows: T[][] = [];
  for (const box of [...boxes].sort((a, b) => a.y - b.y)) { const row = rows.at(-1); if (row && box.y < row[0].y + Math.min(row[0].height, box.height) / 2) row.push(box); else rows.push([box]); }
  return rows.flatMap(row => row.sort((a, b) => a.x - b.x));
}
/** Colunas do fluxo: cada bloco vem depois de tudo que o alimenta. Um ciclo não trava. */
function depths(boxes: Box[], edges: Pick<CanvasEdge, 'source' | 'target'>[]) {
  const ids = new Set(boxes.map(box => box.id)), inner = edges.filter(edge => ids.has(edge.source) && ids.has(edge.target) && edge.source !== edge.target), depth = new Map(boxes.map(box => [box.id, 0]));
  for (let round = 0; round < boxes.length; round++) { let changed = false; for (const edge of inner) { const next = depth.get(edge.source)! + 1; if (next > depth.get(edge.target)! && next < boxes.length) { depth.set(edge.target, next); changed = true; } } if (!changed) break; }
  return depth;
}
function stack(columns: Box[][], x: number, y: number, middle: boolean) {
  const result = new Map<string, Point>(), tall = columns.map(column => column.reduce((sum, box) => sum + box.height + GAP, -GAP)), most = Math.max(...tall); let left = x;
  columns.forEach((column, index) => { let top = y + (middle ? (most - tall[index]) / 2 : 0); for (const box of column) { result.set(box.id, { x: left, y: top }); top += box.height + GAP; } left += Math.max(...column.map(box => box.width)) + GAP; });
  return result;
}
/** Novas posições, a partir do canto de cima da seleção. */
export function arrange(boxes: Box[], mode: Arrange, edges: Pick<CanvasEdge, 'source' | 'target'>[] = []): Map<string, Point> {
  if (!boxes.length) return new Map();
  const { x, y } = bounds(boxes), list = readingOrder(boxes), side = Math.ceil(Math.sqrt(list.length));
  if (mode === 'column') return stack([list], x, y, false);
  if (mode === 'row') return stack(list.map(box => [box]), x, y, false);
  if (mode === 'flow') { const depth = depths(list, edges), columns: Box[][] = []; for (const box of list) (columns[depth.get(box.id)!] ??= []).push(box); return stack(columns.filter(Boolean), x, y, true); }
  if (mode === 'masonry') { const columns: { boxes: Box[]; height: number }[] = Array.from({ length: side }, () => ({ boxes: [], height: 0 })); for (const box of list) { const target = columns.reduce((a, b) => b.height < a.height ? b : a); target.boxes.push(box); target.height += box.height + GAP; } return stack(columns.map(column => column.boxes).filter(column => column.length), x, y, false); }
  const widths = Array.from({ length: side }, (_, column) => Math.max(0, ...list.filter((_, index) => index % side === column).map(box => box.width))), result = new Map<string, Point>(); let top = y;
  for (let start = 0; start < list.length; start += side) { const row = list.slice(start, start + side); let left = x; row.forEach((box, column) => { result.set(box.id, { x: left, y: top }); left += widths[column] + GAP; }); top += Math.max(...row.map(box => box.height)) + GAP; }
  return result;
}
export function align(boxes: Box[], mode: Align): Map<string, Point> {
  if (!boxes.length) return new Map();
  const all = bounds(boxes);
  return new Map(boxes.map(box => [box.id, { x: mode === 'left' ? all.x : mode === 'center' ? all.x + (all.width - box.width) / 2 : mode === 'right' ? all.x + all.width - box.width : box.x, y: mode === 'top' ? all.y : mode === 'middle' ? all.y + (all.height - box.height) / 2 : mode === 'bottom' ? all.y + all.height - box.height : box.y }]));
}
/** Um grupo inteiro anda como uma peça só, para não se misturar com o resto. Selecionou só ele? Aí arruma os blocos de dentro. */
export function moveUnits(boxes: (Box & { group?: string })[], place: (units: Box[], unitOf: (id: string) => string | undefined) => Map<string, Point>): Map<string, Point> {
  const names = new Set(boxes.map(box => box.group)), alone = names.size === 1, unitOf = new Map<string, string>(), units: Box[] = [];
  for (const box of boxes) if (alone || !box.group) { units.push(box); unitOf.set(box.id, box.id); }
  if (!alone) for (const group of names) { if (!group) continue; const members = boxes.filter(box => box.group === group), id = `group:${group}`; units.push({ id, ...groupFrame(members) }); for (const box of members) unitOf.set(box.id, id); }
  const next = place(units, id => unitOf.get(id)), result = new Map<string, Point>();
  for (const box of boxes) { const id = unitOf.get(box.id)!, unit = units.find(item => item.id === id)!, to = next.get(id); if (to) result.set(box.id, { x: box.x + to.x - unit.x, y: box.y + to.y - unit.y }); }
  return result;
}
/** Junta a moldura de cada grupo, para o espaço livre contar a partir dela. */
export function withFrames(boxes: (Box & { group?: string })[]): Omit<Box, 'id'>[] { return [...boxes, ...[...new Set(boxes.flatMap(box => box.group ?? []))].map(group => groupFrame(boxes.filter(box => box.group === group)))]; }
/** Quanto andar para a seleção caber sem ficar em cima de outros blocos: o lugar livre mais perto. */
export function freeShift(selection: Omit<Box, 'id'>[], others: Omit<Box, 'id'>[], start: Point = { x: 0, y: 0 }): Point {
  if (!selection.length || !others.length) return start;
  const own = bounds(selection), at = { x: own.x + start.x, y: own.y + start.y }, clear = (point: Point) => !others.some(box => touches({ ...own, ...point }, box, GAP / 2));
  const spots = [at, ...others.flatMap(box => [{ x: box.x + box.width + GAP, y: at.y }, { x: at.x, y: box.y + box.height + GAP }, { x: box.x - own.width - GAP, y: at.y }, { x: box.x + box.width + GAP, y: box.y }, { x: box.x, y: box.y + box.height + GAP }])];
  const best = spots.filter(clear).sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0] ?? { x: at.x, y: bounds(others).y + bounds(others).height + GAP };
  return { x: best.x - own.x, y: best.y - own.y };
}
