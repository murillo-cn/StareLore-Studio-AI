import assert from 'node:assert/strict';
import test from 'node:test';
import type { CanvasNode, Project } from '../shared/project.js';
import { promptOf } from '../shared/prompt.js';

test('Texto ligado entra no prompt depois do texto do bloco, na ordem das ligações', () => {
  const node = (id: string, kind: CanvasNode['kind'], prompt = '') => ({ id, kind, prompt, title: id }) as CanvasNode, edge = (source: string, target: string) => ({ id: source + target, source, target });
  const project = { nodes: [node('luz', 'text', ' Luz de neon \n'), node('vazio', 'text', '  '), node('estilo', 'text', 'Filme 35mm'), node('solto', 'text', 'Lembrete'), node('foto', 'reference', 'prompt antigo'), node('a', 'video', 'Carro na ponte'), node('b', 'image')], edges: [edge('estilo', 'a'), edge('foto', 'a'), edge('vazio', 'a'), edge('luz', 'a'), edge('luz', 'b')] } as unknown as Project;
  assert.equal(promptOf(project, project.nodes[5]), 'Carro na ponte\n\nFilme 35mm\n\nLuz de neon');
  assert.equal(promptOf(project, project.nodes[6]), 'Luz de neon');
  assert.equal(promptOf({ ...project, edges: [] }, project.nodes[6]), '');
});
