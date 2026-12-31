import type { CanvasEdge, CanvasNode, Project, SpaceGroup, SpacePage } from './project';

/** Páginas de um Space. Sem `pages`, ou com uma página que não existe mais, o bloco aparece na primeira:
 *  Spaces antigos abrem iguais e nenhum bloco some. */
type Paged = { nodes: CanvasNode[]; pages?: SpacePage[]; groups?: SpaceGroup[] };
export const FIRST_PAGE: SpacePage = { id: 'pagina-1', name: 'Página 1' };
export const pageList = (project: Paged): SpacePage[] => project.pages?.length ? project.pages : [FIRST_PAGE];
export const pageOf = (project: Paged, node: CanvasNode) => project.pages?.some(page => page.id === node.page) ? node.page! : pageList(project)[0].id;
export const nodesOnPage = (project: Paged, id: string) => project.nodes.filter(node => pageOf(project, node) === id);
/** Marca o bloco com a página. Space de uma página só continua no formato de antes. */
export const onPage = <T extends CanvasNode>(project: Paged, node: T, id: string): T => project.pages?.length ? { ...node, page: id } : node;

/** Grava a página de cada bloco antes de mexer na lista: quem não tinha página não muda de lugar quando a ordem muda. */
export const setPages = (project: Project, pages: SpacePage[]): Project => ({ ...project, nodes: project.nodes.map(node => ({ ...node, page: pageOf(project, node) })), pages });
export function removePage(project: Project, id: string): Project {
  const pages = pageList(project).filter(page => page.id !== id); if (!pages.length) return project;
  return setPages(removeNodes(project, new Set(nodesOnPage(project, id).map(node => node.id))), pages);
}
/** Um grupo sem blocos deixa de existir. */
const usedGroups = (project: Project): Project => project.groups ? { ...project, groups: project.groups.filter(group => project.nodes.some(node => node.group === group.id)) } : project;
export function removeNodes(project: Project, ids: Set<string>): Project {
  return usedGroups({ ...project, nodes: project.nodes.filter(node => !ids.has(node.id)), edges: project.edges.filter(edge => !ids.has(edge.source) && !ids.has(edge.target)) });
}
export function groupNodes(project: Project, ids: Set<string>, group: SpaceGroup): Project {
  return usedGroups({ ...project, nodes: project.nodes.map(node => ids.has(node.id) ? { ...node, group: group.id } : node), groups: [...project.groups ?? [], group] });
}
export const ungroupNodes = (project: Project, ids: Set<string>): Project => usedGroups({ ...project, nodes: project.nodes.map(node => ids.has(node.id) ? { ...node, group: undefined } : node) });
/** Grupos inteiros dentro da seleção. */
const wholeGroups = (project: Project, ids: Set<string>) => (project.groups ?? []).filter(group => { const members = project.nodes.filter(node => node.group === group.id); return members.length > 0 && members.every(node => ids.has(node.id)); });

/** Leva blocos para outra página. As ligações ficam: um bloco pode usar uma referência de outra página. */
export function moveToPage(project: Project, ids: Set<string>, page: string, shift = { x: 0, y: 0 }): Project {
  const whole = new Set(wholeGroups(project, ids).map(group => group.id));
  return usedGroups({ ...project, nodes: project.nodes.map(node => ids.has(node.id) ? { ...node, page, x: node.x + shift.x, y: node.y + shift.y, group: node.group && whole.has(node.group) ? node.group : undefined } : node) });
}
/** Copia blocos com as ligações e os grupos que estão inteiros na seleção. A cópia não herda uma geração em andamento. */
export function duplicateNodes(project: Project, ids: Set<string>, options: { title?: (title: string) => string; shift?: { x: number; y: number }; page?: string } = {}): { project: Project; created: string[] } {
  const { title = value => value, shift = { x: 0, y: 0 }, page } = options, names = new Map([...ids].map(id => [id, crypto.randomUUID() as string])), groups = new Map(wholeGroups(project, ids).map(group => [group.id, { ...group, id: crypto.randomUUID() as string }]));
  const nodes = project.nodes.filter(node => ids.has(node.id)).map((node): CanvasNode => ({ ...structuredClone(node), id: names.get(node.id)!, title: title(node.title).slice(0, 200), x: node.x + shift.x, y: node.y + shift.y, generationStatus: 'idle', error: undefined, group: node.group ? groups.get(node.group)?.id : undefined, ...(node.generatedFrom ? { generatedFrom: names.get(node.generatedFrom) ?? node.generatedFrom } : {}), ...(page ? { page } : {}) }));
  const edges = project.edges.filter(edge => ids.has(edge.target)).map((edge): CanvasEdge => ({ id: crypto.randomUUID(), source: names.get(edge.source) ?? edge.source, target: names.get(edge.target)! }));
  return { project: { ...project, nodes: [...project.nodes, ...nodes], edges: [...project.edges, ...edges], ...(groups.size ? { groups: [...project.groups ?? [], ...groups.values()] } : {}) }, created: nodes.map(node => node.id) };
}
