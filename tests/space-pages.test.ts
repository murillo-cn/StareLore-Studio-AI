import assert from 'node:assert/strict';
import test from 'node:test';
import type { CanvasNode, Project } from '../shared/project';
import { duplicateNodes, groupNodes, moveToPage, nodesOnPage, pageList, removeNodes, removePage, setPages } from '../shared/pages';
import { align, arrange, bounds, freeShift, moveUnits, touches, type Arrange } from '../src/features/canvas/arrange';
import { projectSchema } from '../server/store';

const node = (id: string, extra: Partial<CanvasNode> = {}): CanvasNode => ({ id, kind: 'image', title: id, x: 0, y: 0, width: 200, prompt: '', model: 'm', provider: 'openrouter', aspectRatio: '1:1', resolution: '1K', count: 1, status: 'none', ...extra });
const project = (nodes: CanvasNode[], extra: Partial<Project> = {}) => ({ id: 'p', name: 'P', revision: 0, updatedAt: new Date().toISOString(), nodes, edges: [], motion: {}, ...extra }) as unknown as Project;
const two = [{ id: 'um', name: 'Um' }, { id: 'dois', name: 'Dois' }];

test('Space antigo tem uma página e todos os blocos nela', () => {
  const old = project([node('a'), node('b')]);
  assert.equal(pageList(old).length, 1); assert.equal(nodesOnPage(old, pageList(old)[0].id).length, 2);
});
test('reordenar páginas não muda blocos de página, e página perdida cai na primeira', () => {
  const before = project([node('a'), node('b', { page: 'dois' }), node('c', { page: 'sumiu' })], { pages: two }), after = setPages(before, [...two].reverse());
  assert.deepEqual(nodesOnPage(before, 'um').map(item => item.id), ['a', 'c']); assert.deepEqual(nodesOnPage(after, 'um').map(item => item.id), ['a', 'c']); assert.deepEqual(nodesOnPage(after, 'dois').map(item => item.id), ['b']);
});
test('mover mantém ligações e só leva o grupo quando ele vai inteiro', () => {
  const base = groupNodes(project([node('a'), node('b'), node('c')], { pages: two, edges: [{ id: 'e', source: 'a', target: 'c' }] }), new Set(['a', 'b']), { id: 'g', title: 'G' });
  const part = moveToPage(base, new Set(['a']), 'dois'), all = moveToPage(base, new Set(['a', 'b']), 'dois', { x: 10, y: 5 });
  assert.equal(part.edges.length, 1); assert.equal(part.nodes[0].group, undefined); assert.equal(part.nodes[1].group, 'g'); assert.equal(all.nodes[0].group, 'g'); assert.equal(all.nodes[1].x, 10);
  assert.deepEqual(removeNodes(all, new Set(['a', 'b'])).groups, [], 'grupo vazio some');
});
test('duplicar copia ligações de dentro e mantém a referência de fora', () => {
  const base = project([node('fora'), node('a', { generationStatus: 'running' }), node('b')], { edges: [{ id: '1', source: 'fora', target: 'a' }, { id: '2', source: 'a', target: 'b' }] }), { project: next, created } = duplicateNodes(base, new Set(['a', 'b']), { shift: { x: 50, y: 0 } });
  assert.equal(next.nodes.length, 5); assert.deepEqual(next.edges.slice(2).map(edge => [edge.source, edge.target]), [['fora', created[0]], [created[0], created[1]]]); assert.equal(next.nodes[3].generationStatus, 'idle'); assert.equal(next.nodes[3].x, 50);
});
test('a última página não pode ser excluída', () => {
  const base = project([node('a'), node('b', { page: 'dois' })], { pages: two }), one = removePage(base, 'dois');
  assert.deepEqual(one.nodes.map(item => item.id), ['a']); assert.equal(removePage(one, 'um').pages!.length, 1);
});
test('o arquivo salvo guarda páginas e grupos e continua lendo o formato antigo', () => {
  const shape = projectSchema.shape;
  assert.deepEqual(shape.pages.parse(two), two); assert.equal(shape.pages.parse(undefined), undefined); assert.throws(() => shape.pages.parse([{ id: 'x', name: ' ' }]));
  const saved = shape.nodes.parse([node('a', { page: 'um', group: 'g' })])[0]; assert.equal(saved.page, 'um'); assert.equal(saved.group, 'g');
});

const boxes = Array.from({ length: 7 }, (_, index) => ({ id: String(index), x: index * 37, y: (index * 53) % 90, width: 150 + index * 20, height: 100 + (index * 67) % 240 }));
for (const mode of ['grid', 'masonry', 'flow', 'column', 'row'] as Arrange[]) test(`organizar em ${mode} não sobrepõe e fica no canto da seleção`, () => {
  const next = arrange(boxes, mode, [{ source: '0', target: '1' }, { source: '1', target: '2' }, { source: '2', target: '0' }, { source: '3', target: '4' }]), placed = boxes.map(box => ({ ...box, ...next.get(box.id)! }));
  assert.equal(next.size, boxes.length); for (const [index, box] of placed.entries()) for (const other of placed.slice(index + 1)) assert.ok(!touches(box, other), `${box.id} em cima de ${other.id}`);
  assert.equal(bounds(placed).x, bounds(boxes).x); if (mode !== 'flow') assert.equal(bounds(placed).y, bounds(boxes).y);
});
test('fluxo põe cada bloco depois de quem o alimenta', () => { const next = arrange(boxes.slice(0, 3), 'flow', [{ source: '2', target: '0' }, { source: '0', target: '1' }]); assert.ok(next.get('2')!.x < next.get('0')!.x && next.get('0')!.x < next.get('1')!.x); });
test('alinhar encosta na borda pedida', () => { const all = bounds(boxes), right = align(boxes, 'right'); for (const box of boxes) { assert.equal(right.get(box.id)!.x + box.width, all.x + all.width); assert.equal(right.get(box.id)!.y, box.y); } });
test('grupo inteiro anda como uma peça só', () => {
  const list = [{ id: 'a', group: 'g', x: 0, y: 0, width: 100, height: 100 }, { id: 'b', group: 'g', x: 150, y: 30, width: 100, height: 100 }, { id: 'c', x: 20, y: 20, width: 100, height: 100 }], next = moveUnits(list, units => arrange(units, 'row'));
  assert.equal(next.get('b')!.x - next.get('a')!.x, 150); assert.equal(next.get('b')!.y - next.get('a')!.y, 30);
});
test('a cópia procura lugar livre', () => { const shift = freeShift([boxes[0]], boxes), moved = { ...boxes[0], x: boxes[0].x + shift.x, y: boxes[0].y + shift.y }; assert.ok(!boxes.some(box => touches(moved, box))); });
