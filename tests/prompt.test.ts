import assert from 'node:assert/strict';
import test from 'node:test';
import type { CanvasNode, Project } from '../shared/project.js';
import { expandLists, hasPrompt, linesIn, promptOf } from '../shared/prompt.js';

test('Texto ligado entra no prompt depois do texto do bloco, na ordem das ligações', () => {
  const node = (id: string, kind: CanvasNode['kind'], prompt = '') => ({ id, kind, prompt, title: id }) as CanvasNode, edge = (source: string, target: string) => ({ id: source + target, source, target });
  const project = { nodes: [node('luz', 'text', ' Luz de neon \n'), node('vazio', 'text', '  '), node('estilo', 'text', 'Filme 35mm'), node('solto', 'text', 'Lembrete'), node('foto', 'reference', 'prompt antigo'), node('a', 'video', 'Carro na ponte'), node('b', 'image')], edges: [edge('estilo', 'a'), edge('foto', 'a'), edge('vazio', 'a'), edge('luz', 'a'), edge('luz', 'b')] } as unknown as Project;
  assert.equal(promptOf(project, project.nodes[5]), 'Carro na ponte\n\nFilme 35mm\n\nLuz de neon');
  assert.equal(promptOf(project, project.nodes[6]), 'Luz de neon');
  assert.equal(promptOf({ ...project, edges: [] }, project.nodes[6]), '');
});

test('Lista ligada vira uma cópia por linha; anotação e título nunca entram no prompt', () => {
  const node = (id: string, kind: CanvasNode['kind'], prompt = '', form?: CanvasNode['form']) => ({ id, kind, prompt, title: id, x: 0, y: 0, ...(form ? { form } : {}) }) as CanvasNode, edge = (source: string, target: string) => ({ id: source + target, source, target });
  const project = { nodes: [node('lista', 'text', 'Praia\n\n  Neve \n', 'list'), node('lembrete', 'text', 'Falar com o cliente', 'note'), node('foto', 'reference'), { ...node('a', 'image', 'Cachorro'), media: 'velha.png' }, node('b', 'image', 'Gato'), node('c', 'image')], edges: [edge('lista', 'a'), edge('lembrete', 'a'), edge('foto', 'a'), edge('lista', 'c'), edge('lembrete', 'b')] } as unknown as Project;
  assert.equal(promptOf(project, project.nodes[3]), 'Cachorro'); assert.equal(promptOf(project, project.nodes[4]), 'Gato'); assert.deepEqual(linesIn([project.nodes[0]]), ['Praia', 'Neve']);
  assert.ok(hasPrompt(project, project.nodes[5])); assert.ok(!hasPrompt({ ...project, edges: [] }, project.nodes[5]));
  const plan = expandLists(project, [project.nodes[3], project.nodes[4]], copy => copy);
  assert.deepEqual(plan.runs.map(item => promptOf(plan.project, item)), ['Cachorro\n\nPraia', 'Cachorro\n\nNeve', 'Gato']);
  assert.deepEqual(plan.added.map(item => item.title), ['1. Praia', '2. Neve']); assert.equal(plan.added.length, 2); assert.ok(plan.added.every(item => !item.media && item.id !== 'a')); assert.deepEqual(plan.edges.map(item => item.source), ['lembrete', 'foto', 'lembrete', 'foto']);
  assert.equal(project.nodes.length, 6, 'o projeto só muda depois do ok'); assert.equal(expandLists(project, [project.nodes[4]], copy => copy).project, project);
});
