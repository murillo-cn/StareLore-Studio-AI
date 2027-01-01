import type { StudioOverview } from '../../../shared/studio';
import type { IconName } from '../../components/Icon';
import type { ComposerMode } from './Composer';

export type View = 'inicio' | 'projetos' | 'arquivos' | 'spaces' | 'favoritos' | 'uploads' | 'lixeira' | 'gastos' | 'biblioteca' | 'ferramentas' | 'projeto' | 'criar' | 'space' | 'motion';
export type Section = 'organizado' | 'historico' | 'biblioteca' | 'gastos';
export interface Place { view: View; projectId?: string; section?: Section; folder?: string; mode?: ComposerMode; spaceId?: string }
export interface Tab { id: string; place: Place; back: Place[] }
export interface TabState { tabs: Tab[]; active: string }

/** Os ícones fixos também são abas: cada um guarda onde você parou. */
export const PINNED: { id: string; view: View; label: string; icon: IconName }[] = [
  { id: 'inicio', view: 'inicio', label: 'Início', icon: 'home' }, { id: 'projetos', view: 'projetos', label: 'Projetos', icon: 'folders' },
  { id: 'biblioteca', view: 'biblioteca', label: 'Biblioteca', icon: 'book' }, { id: 'ferramentas', view: 'ferramentas', label: 'Criar', icon: 'tools' },
];
export const isPinned = (id: string) => PINNED.some(item => item.id === id);
/** Telas que vivem com a barra lateral de projetos. */
export const BROWSE: View[] = ['projetos', 'arquivos', 'spaces', 'favoritos', 'uploads', 'lixeira', 'gastos', 'projeto'];
export const VIEW_NAMES: Record<View, string> = { inicio: 'Início', projetos: 'Todos os projetos', arquivos: 'Todos os arquivos', spaces: 'Todos os Spaces', favoritos: 'Favoritos', uploads: 'Uploads', lixeira: 'Lixeira', gastos: 'Gastos', biblioteca: 'Biblioteca', ferramentas: 'Nova aba', projeto: 'Projeto', criar: 'Criar', space: 'Space', motion: 'Motion' };
export const MODES: { id: ComposerMode; label: string; icon: IconName }[] = [{ id: 'imagem', label: 'Imagem', icon: 'image' }, { id: 'video', label: 'Vídeo', icon: 'video' }, { id: 'cinema', label: 'Cinema', icon: 'clapper' }];
const SECTIONS: Section[] = ['organizado', 'historico', 'biblioteca', 'gastos'];

export function toUrl(place: Place) {
  const query = new URLSearchParams();
  if (place.view !== 'inicio') query.set('tela', place.view);
  if (place.projectId) query.set('projeto', place.projectId);
  if (place.section && place.section !== 'organizado') query.set('aba', place.section);
  if (place.mode) query.set('aba', place.mode);
  if (place.folder) query.set('pasta', place.folder);
  if (place.spaceId) query.set('space', place.spaceId);
  return `/${query.size ? `?${query}` : ''}`;
}
/** Também entende os endereços das versões 1.0 e 1.1 (`?projeto=…&aba=cinema`). */
export function fromUrl(search: string): Place | null {
  const query = new URLSearchParams(search), view = query.get('tela') as View | null, projectId = query.get('projeto') ?? undefined, tab = query.get('aba') ?? '', folder = query.get('pasta') ?? undefined, spaceId = query.get('space') ?? undefined;
  const mode = MODES.find(item => item.id === tab)?.id, section = SECTIONS.find(item => item === (tab === 'custos' ? 'gastos' : tab));
  if (view === 'criar' || !view && projectId && mode) return { view: 'criar', projectId, mode: mode ?? 'imagem', ...(folder ? { folder } : {}) };
  if ((view === 'space' || view === 'motion') && spaceId) return { view, projectId, spaceId };
  if (projectId && (!view || view === 'projeto')) return { view: 'projeto', projectId, ...(section ? { section } : {}), ...(folder ? { folder } : {}) };
  if ((view === 'spaces' || view === 'ferramentas') && projectId) return { view, projectId };
  if (view && view in VIEW_NAMES && !['projeto', 'space', 'motion'].includes(view)) return { view };
  return tab === 'custos' ? { view: 'gastos' } : null;
}
/** Duas abas com a mesma chave seriam a mesma coisa aberta duas vezes. */
export const tabKey = (place: Place) => place.view === 'criar' ? `criar:${place.projectId ?? ''}:${place.mode ?? 'imagem'}` : place.view === 'space' || place.view === 'motion' ? `${place.view}:${place.spaceId}` : place.view === 'projeto' ? `projeto:${place.projectId}` : place.view;

const KEY = 'starelore-abas';
export function loadTabs(): TabState {
  let saved: Tab[] = [];
  try { const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Tab[]; if (Array.isArray(raw)) saved = raw.filter(tab => typeof tab?.id === 'string' && tab.place?.view in VIEW_NAMES).map(tab => ({ id: tab.id, place: tab.place, back: [] })); } catch { /* Começa só com as fixas. */ }
  const tabs = [...PINNED.map(item => ({ id: item.id, place: { view: item.view }, back: [] })), ...saved.filter(tab => !isPinned(tab.id))], start = fromUrl(location.search);
  return start ? openIn({ tabs, active: 'inicio' }, start) : { tabs, active: 'inicio' };
}
export function storeTabs(state: TabState) { try { localStorage.setItem(KEY, JSON.stringify(state.tabs.filter(tab => !isPinned(tab.id)).map(({ id, place }) => ({ id, place })))); } catch { /* As abas continuam na tela. */ } }

const move = (state: TabState, id: string, place: Place): TabState => ({ active: id, tabs: state.tabs.map(tab => tab.id !== id || toUrl(tab.place) === toUrl(place) ? tab : { ...tab, place, back: [...tab.back.slice(-30), tab.place] }) });
/** Navega na aba atual ou, para ferramentas e a pedido, numa aba própria. Nunca abre a mesma coisa duas vezes. */
export function openIn(state: TabState, place: Place, fresh = false): TabState {
  const current = state.tabs.find(tab => tab.id === state.active)!, own = fresh || ['criar', 'space', 'motion'].includes(place.view);
  if (own) {
    const same = state.tabs.find(tab => !isPinned(tab.id) && tabKey(tab.place) === tabKey(place));
    if (same) return move(state, same.id, place);
    if (!isPinned(current.id) && current.place.view === 'ferramentas') return move(state, current.id, place);
    const id = crypto.randomUUID();
    return { active: id, tabs: [...state.tabs, { id, place, back: [] }] };
  }
  const pinned = PINNED.find(item => item.view === place.view && item.id !== 'projetos');
  if (pinned) return move(state, pinned.id, place);
  return move(state, current.id === 'projetos' || !isPinned(current.id) && BROWSE.includes(current.place.view) ? current.id : 'projetos', place);
}
export const goIn = move;
export function backIn(state: TabState): TabState { return { ...state, tabs: state.tabs.map(tab => tab.id === state.active && tab.back.length ? { ...tab, place: tab.back.at(-1)!, back: tab.back.slice(0, -1) } : tab) }; }
export function closeIn(state: TabState, id: string): TabState {
  const index = state.tabs.findIndex(tab => tab.id === id); if (index < 0 || isPinned(id)) return state;
  const tabs = state.tabs.filter(tab => tab.id !== id), next = tabs[index] ?? tabs[index - 1];
  return { tabs, active: state.active === id ? next && !isPinned(next.id) ? next.id : 'projetos' : state.active };
}
export function describe(place: Place, data: StudioOverview, withProject: boolean): { title: string; icon: IconName; color?: string } {
  const project = data.projects.find(item => item.id === place.projectId), name = project?.name ?? 'Projeto removido', of = (title: string) => project && withProject ? `${project.name} · ${title}` : title;
  if (place.view === 'projeto') return { title: name, icon: 'folder', color: project?.color };
  if (place.view === 'criar') { const mode = MODES.find(item => item.id === place.mode) ?? MODES[0]; return { title: of(mode.label), icon: mode.icon, color: project?.color }; }
  if (place.view === 'space' || place.view === 'motion') return { title: place.view === 'motion' ? of('Motion') : of(project?.spaces.find(space => space.id === place.spaceId)?.name ?? 'Space'), icon: place.view, color: project?.color };
  return { title: VIEW_NAMES[place.view], icon: place.view === 'spaces' ? 'space' : PINNED.find(item => item.view === place.view)?.icon ?? 'folders' };
}
