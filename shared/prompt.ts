import type { CanvasNode, Project } from './project.js';

/** Blocos de texto com alguma coisa escrita, na ordem em que foram ligados. */
export const textsIn = (sources: CanvasNode[]) => sources.filter(source => source.kind === 'text' && !source.form && !!source.prompt.trim());
/** Linhas das listas ligadas: cada uma vira uma geração. */
export const MAX_LINES = 20;
export const linesIn = (sources: CanvasNode[]) => sources.filter(source => source.form === 'list').flatMap(list => list.prompt.split('\n').map(line => line.trim()).filter(Boolean));
/** Blocos que podem gerar: sem prompt próprio, uma lista ligada basta. */
export const hasPrompt = (project: Project, node: CanvasNode) => !!promptOf(project, node) || linesIn(sourcesOf(project, node.id)).length > 0;
/** O que vai para o modelo: o prompt do bloco e, depois, os textos ligados nele. */
export const fullPrompt = (node: CanvasNode, sources: CanvasNode[]) => [node.prompt, ...textsIn(sources).map(source => source.prompt)].map(text => text.trim()).filter(Boolean).join('\n\n');
/** Blocos ligados na entrada, de qualquer página. */
export const sourcesOf = (project: Project, id: string) => project.edges.filter(edge => edge.target === id).map(edge => project.nodes.find(node => node.id === edge.source)).filter((node): node is CanvasNode => !!node);
export const promptOf = (project: Project, node: CanvasNode) => fullPrompt(node, sourcesOf(project, node.id));

/** Troca cada bloco ligado a uma lista por uma cópia por linha, com as mesmas referências. Nada muda no projeto até alguém confirmar. */
export function expandLists(project: Project, nodes: CanvasNode[], place: (node: CanvasNode, others: CanvasNode[]) => CanvasNode) {
  const added: CanvasNode[] = [], edges: Project['edges'] = [], runs: CanvasNode[] = [];
  for (const node of nodes) {
    const lines = linesIn(sourcesOf(project, node.id)); if (!lines.length) { runs.push(node); continue; }
    const inputs = project.edges.filter(edge => edge.target === node.id && project.nodes.find(item => item.id === edge.source)?.form !== 'list');
    for (const [index, line] of lines.entries()) {
      const { media: _media, outputs: _outputs, error: _error, generatedFrom: _from, ...rest } = node;
      const copy = place({ ...rest, id: crypto.randomUUID(), title: `${index + 1}. ${line.slice(0, 60)}`, prompt: [node.prompt.trim(), line].filter(Boolean).join('\n\n').slice(0, 20000), status: 'none', generationStatus: 'idle' }, [...project.nodes, ...added]);
      added.push(copy); runs.push(copy); edges.push(...inputs.map(edge => ({ id: crypto.randomUUID(), source: edge.source, target: copy.id })));
    }
  }
  return { runs, added, edges, project: added.length ? { ...project, nodes: [...project.nodes, ...added], edges: [...project.edges, ...edges] } : project };
}
