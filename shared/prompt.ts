import type { CanvasNode, Project } from './project.js';

/** Blocos de texto com alguma coisa escrita, na ordem em que foram ligados. */
export const textsIn = (sources: CanvasNode[]) => sources.filter(source => source.kind === 'text' && !!source.prompt.trim());
/** O que vai para o modelo: o prompt do bloco e, depois, os textos ligados nele. */
export const fullPrompt = (node: CanvasNode, sources: CanvasNode[]) => [node.prompt, ...textsIn(sources).map(source => source.prompt)].map(text => text.trim()).filter(Boolean).join('\n\n');
/** Blocos ligados na entrada, de qualquer página. */
export const sourcesOf = (project: Project, id: string) => project.edges.filter(edge => edge.target === id).map(edge => project.nodes.find(node => node.id === edge.source)).filter((node): node is CanvasNode => !!node);
export const promptOf = (project: Project, node: CanvasNode) => fullPrompt(node, sourcesOf(project, node.id));
