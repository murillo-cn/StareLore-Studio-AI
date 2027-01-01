import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LIBRARY_KINDS, MAIN_SPACE, PERSONAL_PROJECT, PROJECT_COLORS, type FileStatus, type LibraryKind, type StudioFile, type StudioProject, type StudioSpace, type TrashItem } from '../../../shared/studio';
import { Icon, type IconName } from '../../components/Icon';
import { IconButton, Menu, type MenuItem } from '../../components/ui';
import { Composer, loadDraft, storeDraft, type Draft } from './Composer';
import { Costs } from './Costs';
import { Files, LIBRARY_LABELS, StatusMenu, statusItems, Toolbar, groupLabel, plain, useDropFiles, useFilter } from './Files';
import { useFiles, useStudio } from './context';
import { STATUS, money } from './options';
import { message, studio } from './studioApi';
import { BROWSE, MODES, VIEW_NAMES, type Place, type Section } from './tabs';

const dark = (color: string) => { const [red, green, blue] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16)); return red * .299 + green * .587 + blue * .114 < 118; };
const relative = (iso: string) => { const days = Math.floor((Date.now() - Date.parse(iso)) / 86400000); return days < 1 ? 'hoje' : days === 1 ? 'ontem' : days < 30 ? `há ${days} dias` : days < 60 ? 'mês passado' : `há ${Math.floor(days / 30)} meses`; };
const moment = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const newTab = (event: React.MouseEvent) => event.ctrlKey || event.metaKey || event.button === 1;
const Cover = ({ cover, icon = 'folder' }: { cover?: { url: string; kind: 'image' | 'video' }; icon?: IconName }) => cover ? cover.kind === 'image' ? <img src={cover.url} alt="" loading="lazy" draggable={false}/> : <video src={`${cover.url}#t=0.1`} muted preload="metadata"/> : <Icon name={icon} size={26}/>;

function useProjectMenu() {
  const { open, dialog, attempt, notify } = useStudio();
  const items = (project: StudioProject): MenuItem[] => [{ label: 'Abrir em nova aba', value: 'tab', icon: 'plus' }, { label: project.pinned ? 'Desafixar' : 'Fixar no topo', value: 'pin', icon: 'pin' }, { label: 'Cor', value: 'color', icon: 'circle', children: PROJECT_COLORS.map((color, index) => ({ label: `Cor ${index + 1}`, value: `color:${color}`, className: `st-color-${index}` })) }, { label: 'Nome, cliente e arquivos', value: 'edit', icon: 'sliders' }, { label: 'Abrir pasta no computador', value: 'folder', icon: 'folder' }, { label: 'Ver informações', value: 'info', icon: 'eye' }, ...(project.id === PERSONAL_PROJECT ? [] : [{ label: 'Mandar para a Lixeira', value: 'delete', icon: 'trash' as const, danger: true, separator: true }])];
  const run = (project: StudioProject, value: string) => {
    if (value === 'tab') open({ view: 'projeto', projectId: project.id }, true);
    else if (value === 'pin') void attempt(() => studio(`/projects/${project.id}`, 'PATCH', { pinned: !project.pinned }));
    else if (value.startsWith('color:')) void attempt(() => studio(`/projects/${project.id}`, 'PATCH', { color: value.slice(6) }));
    else if (value === 'folder') void studio('/open-folder', 'POST', { projectId: project.id }).catch(cause => notify(message(cause)));
    else if (value === 'info') dialog({ type: 'info', title: project.name, rows: [['Cliente', project.client], ['Imagens', String(project.images)], ['Vídeos', String(project.videos)], ['Áudios', String(project.audios)], ['Spaces', String(spacesOf([project]).length)], ['Pastas', String(project.folders.length)], ['Gasto', money(project) || 'nada ainda'], ['Atualizado', moment(project.updatedAt)], ['Pasta', project.folder]] });
    else dialog({ type: value as 'edit' | 'delete', project });
  };
  return { items, run };
}
function useSorted(query = '') {
  const { data, preferences: { sort } } = useStudio(), term = plain(query.trim());
  return useMemo(() => data.projects.filter(item => !term || plain(`${item.client} ${item.name}`).includes(term)).sort((a, b) => Number(b.id === PERSONAL_PROJECT) - Number(a.id === PERSONAL_PROJECT) || Number(b.pinned) - Number(a.pinned) || (sort === 'recentes' ? b.updatedAt.localeCompare(a.updatedAt) : (sort === 'cliente' ? a.client.localeCompare(b.client, 'pt-BR') : 0) || a.name.localeCompare(b.name, 'pt-BR'))), [data, sort, term]);
}
const SORTS = [{ value: 'nome', label: 'A a Z' }, { value: 'recentes', label: 'Últimos editados' }, { value: 'cliente', label: 'Por cliente' }] as const;
function SortMenu({ className, children }: { className: string; children: ReactNode }) { const { preferences, prefer } = useStudio(); return <Menu label="Ordenar projetos" className={className} align="end" trigger={children} items={SORTS.map(item => ({ ...item, selected: preferences.sort === item.value }))} onSelect={sort => prefer({ sort: sort as typeof preferences.sort })}/>; }

// ------------------------------------------------------------ barra lateral
const LINKS: { view: Place['view']; icon: IconName }[] = [{ view: 'projetos', icon: 'tiles' }, { view: 'arquivos', icon: 'clock' }, { view: 'spaces', icon: 'space' }, { view: 'favoritos', icon: 'heart' }, { view: 'uploads', icon: 'upload' }, { view: 'lixeira', icon: 'trash' }, { view: 'gastos', icon: 'wallet' }];
function SideProject({ project, on, onOpen }: { project: StudioProject; on: boolean; onOpen: (fresh: boolean) => void }) {
  const { actions } = useStudio(), { over, handlers } = useDropFiles(files => actions.move(files.filter(file => file.projectId !== project.id), { projectId: project.id, folder: '' })), menu = useProjectMenu();
  const { menu: context } = useStudio();
  return <div className={`st-side-project ${on ? 'on' : ''} ${over ? 'over' : ''}`} {...handlers} onContextMenu={event => context(event, project.name, menu.items(project), value => menu.run(project, value))}><button className="st-row" aria-current={on ? 'page' : undefined} title={`${project.client} › ${project.name}`} onClick={event => onOpen(newTab(event))} onAuxClick={event => event.button === 1 && onOpen(true)}><i className="st-square" style={{ background: project.color }}/><span>{project.name}</span>{project.pinned && <Icon name="pin" size={12}/>}</button><Menu label={`Ações de ${project.name}`} className="st-side-more" trigger={<Icon name="more" size={14}/>} items={menu.items(project)} onSelect={value => menu.run(project, value)}/></div>;
}
function Sidebar({ place, onPick }: { place: Place; onPick: () => void }) {
  const { data, open, dialog, preferences: { sort } } = useStudio(), [query, setQuery] = useState<string | null>(null), projects = useSorted(query ?? '');
  const row = (project: StudioProject) => <SideProject key={project.id} project={project} on={place.view === 'projeto' && place.projectId === project.id} onOpen={fresh => { onPick(); open({ view: 'projeto', projectId: project.id }, fresh); }}/>;
  return <nav className="st-side" aria-label="Projetos">
    {LINKS.map(item => <button key={item.view} className={`st-row ${place.view === item.view ? 'on' : ''}`} aria-current={place.view === item.view ? 'page' : undefined} onClick={() => { onPick(); open({ view: item.view }); }}><Icon name={item.icon} size={16}/><span>{VIEW_NAMES[item.view]}</span></button>)}
    <div className="st-side-title"><span>Projetos</span><SortMenu className="icon-button"><Icon name="sort" size={15}/></SortMenu><IconButton icon="search" label="Buscar projeto" active={query !== null} onClick={() => setQuery(query === null ? '' : null)}/><Menu label="Novo" className="icon-button" align="end" trigger={<Icon name="plus" size={15}/>} items={[{ label: 'Novo projeto', value: 'project', icon: 'folder-plus' }, { label: 'Novo cliente', value: 'client', icon: 'user' }]} onSelect={value => dialog({ type: value as 'project' | 'client' })}/></div>
    {query !== null && <label className="st-search"><Icon name="search" size={14}/><input autoFocus aria-label="Buscar projeto" placeholder="Buscar projeto" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => event.key === 'Escape' && setQuery(null)}/></label>}
    <div className="st-side-list">{sort === 'cliente' && !query ? <>{projects.filter(item => item.pinned).map(row)}{data.clients.map(client => <div key={client} className="st-client"><small><span>{client}</span><button aria-label={`Novo projeto em ${client}`} title={`Novo projeto em ${client}`} onClick={() => dialog({ type: 'project', client })}><Icon name="plus" size={12}/></button></small>{projects.filter(item => item.client === client && !item.pinned).map(row)}</div>)}</> : projects.map(row)}</div>
  </nav>;
}

// --------------------------------------------------------- peças em comum
function Section({ title, count, onAll, children }: { title: string; count?: number; onAll?: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return <section className="st-block"><h2><button aria-expanded={open} onClick={() => setOpen(!open)}>{title}{count !== undefined && <span>({count})</span>}<Icon name={open ? 'chevron-down' : 'chevron-right'} size={13}/></button>{onAll && <button className="st-link" onClick={onAll}>Ver todos</button>}</h2>{open && children}</section>;
}
function ProjectCard({ project }: { project: StudioProject }) {
  const { open, menu: context } = useStudio(), menu = useProjectMenu(), light = dark(project.color);
  return <article className={`st-project ${light ? 'light' : ''}`} onContextMenu={event => context(event, project.name, menu.items(project), value => menu.run(project, value))} style={{ background: project.color }}><button className="st-project-open" aria-label={`Abrir ${project.name}`} title={`${project.client} › ${project.name}`} onClick={event => open({ view: 'projeto', projectId: project.id }, newTab(event))} onAuxClick={event => event.button === 1 && open({ view: 'projeto', projectId: project.id }, true)}/>{project.pinned && <span className="st-pinned"><Icon name="pin" size={13}/></span>}{project.cover && <span className="st-cover"><Cover cover={project.cover}/></span>}<footer><strong>{project.name}<small>{[project.images && `${project.images} img`, project.videos && `${project.videos} víd`].filter(Boolean).join(' · ') || project.client}</small></strong><Menu label={`Ações de ${project.name}`} className="st-more" align="end" trigger={<Icon name="more" size={17}/>} items={menu.items(project)} onSelect={value => menu.run(project, value)}/></footer></article>;
}
const NewProject = () => { const { dialog } = useStudio(); return <button className="st-project new" onClick={() => dialog({ type: 'project' })}><i><Icon name="plus" size={17}/></i><strong>Novo projeto</strong><span>Vira uma pasta no seu computador</span></button>; };
type OwnedSpace = StudioSpace & { owner: StudioProject };
function useSpaceMenu() {
  const { open, dialog, attempt, notify, editing } = useStudio();
  const items = (space: OwnedSpace): MenuItem[] => [{ label: 'Abrir', value: 'open', icon: 'space' }, { label: 'Renomear', value: 'rename', icon: 'text' }, { label: 'Duplicar', value: 'copy', icon: 'copy' }, { label: 'Mover para outro projeto', value: 'move', icon: 'folders' }, { label: 'Status', value: 'status', icon: 'status-none', children: statusItems(space.status).map(item => ({ ...item, value: `status:${item.value}` })) }, { label: 'Ver informações', value: 'info', icon: 'eye' }, { label: 'Mandar para a Lixeira', value: 'trash', icon: 'trash', danger: true, separator: true }];
  const run = (space: OwnedSpace, value: string) => {
    const path = `/projects/${space.owner.id}/spaces`;
    if (value === 'open') return open({ view: 'space', projectId: space.owner.id, spaceId: space.id });
    if (value.startsWith('status:')) return void attempt(() => studio(path, 'PATCH', { spaceId: space.id, status: value.slice(7) }));
    if (value === 'copy') return void attempt(() => studio(path, 'POST', { from: space.id }), 'Space duplicado.');
    if (value === 'info') return dialog({ type: 'info', title: space.name, rows: [['Projeto', space.owner.name], ['Cliente', space.owner.client], ['Blocos', String(space.nodes)], ['Status', STATUS[space.status].label], ['Atualizado', moment(space.updatedAt)]] });
    if (editing(space.id)) return notify('Feche a aba deste Space (ou do Motion dele) e tente de novo.');
    if (value === 'rename' || value === 'move') return dialog({ type: value === 'move' ? 'space-move' : 'space-rename', space, project: space.owner });
    let gone = '';
    void attempt(async () => { gone = (await studio<{ id: string }>(`${path}?id=${encodeURIComponent(space.id)}`, 'DELETE')).id; }).then(ok => ok && notify('O Space foi para a Lixeira.', () => void attempt(() => studio('/trash/restore', 'POST', { id: gone }), 'Restaurado.')));
  };
  return { items, run };
}
function SpaceCard({ space, showProject }: { space: OwnedSpace; showProject?: boolean }) {
  const { open, attempt, menu: context } = useStudio(), menu = useSpaceMenu(), go = () => open({ view: 'space', projectId: space.owner.id, spaceId: space.id });
  return <article className="st-space" onContextMenu={event => context(event, space.name, menu.items(space), value => menu.run(space, value))}><Menu label={`Ações de ${space.name}`} className="st-more" align="end" trigger={<Icon name="more" size={16}/>} items={menu.items(space)} onSelect={value => menu.run(space, value)}/><button className="st-space-cover" aria-label={`Abrir ${space.name}`} onClick={go}><Cover cover={space.cover} icon="space"/>{!space.cover && <span>{space.nodes ? `${space.nodes} blocos` : 'Canvas vazio'}</span>}</button><footer><div><strong>{space.name}</strong><span>{relative(space.updatedAt)}</span></div><div className="st-marks"><StatusMenu status={space.status} onChange={(status: FileStatus) => void attempt(() => studio(`/projects/${space.owner.id}/spaces`, 'PATCH', { spaceId: space.id, status }))}/>{showProject && <span className="st-facts"><i className="st-square" style={{ background: space.owner.color }}/>{space.owner.name}</span>}</div></footer></article>;
}
/** O principal, vazio e sem nome próprio, nasce com o projeto: só aparece quando tem alguma coisa. */
const spacesOf = (projects: StudioProject[]): OwnedSpace[] => projects.flatMap(owner => owner.spaces.filter(space => space.nodes || space.id !== owner.id || space.name !== MAIN_SPACE).map(space => ({ ...space, owner }))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
function FolderCard({ project, path }: { project: StudioProject; path: string }) {
  const { go, dialog, actions, menu } = useStudio(), items: MenuItem[] = [{ label: 'Abrir', value: 'open', icon: 'folder' }, { label: 'Renomear', value: 'folder-rename', icon: 'text' }, { label: 'Mandar para a Lixeira', value: 'folder-delete', icon: 'trash', danger: true, separator: true }], run = (value: string) => value === 'open' ? go({ view: 'projeto', projectId: project.id, folder: path }) : dialog({ type: value as 'folder-rename' | 'folder-delete', projectId: project.id, folder: path }), { over, handlers } = useDropFiles(files => actions.move(files, { projectId: project.id, folder: path }));
  return <article className={`st-folder ${over ? 'over' : ''}`} {...handlers} onContextMenu={event => menu(event, path, items, run)}><button onClick={() => go({ view: 'projeto', projectId: project.id, folder: path })}><Icon name="folder" size={26}/><strong>{path.split('/').at(-1)}</strong></button><Menu label={`Ações da pasta ${path}`} className="st-more" align="end" trigger={<Icon name="more" size={16}/>} items={items} onSelect={run}/></article>;
}
export function Empty({ icon, children }: { icon: IconName; children: ReactNode }) { return <><Icon name={icon} size={28}/><div>{children}</div></>; }
function Header({ title, before, children }: { title: ReactNode; before?: ReactNode; children?: ReactNode }) { return <header className="st-head"><div className="st-title"><h1 className="brand-title">{title}</h1>{before}</div><div className="st-head-actions">{children}</div></header>; }

const TOOLS: { id: string; label: string; hint: string; icon: IconName; color: string }[] = [
  { id: 'imagem', label: 'Imagem', hint: 'Keyframes, personagens e cenários', icon: 'image', color: '#60A5FA' }, { id: 'video', label: 'Vídeo', hint: 'De texto ou imagem, com movimento de câmera', icon: 'video', color: '#4ADE80' },
  { id: 'cinema', label: 'Cinema', hint: 'Gênero, câmera, lente, luz e movimento', icon: 'clapper', color: 'var(--accent-text)' }, { id: 'space', label: 'Space', hint: 'Canvas de blocos conectados', icon: 'space', color: '#A78BFA' },
  { id: 'motion', label: 'Motion', hint: 'Texto e gráficos animados', icon: 'motion', color: '#FACC15' }, { id: 'biblioteca', label: 'Biblioteca', hint: 'Personagens, estilos, produtos e locais', icon: 'book', color: '#17C3B2' },
];
/** Sem projeto escolhido, cria no projeto pessoal. */
function useTool(projectId?: string) {
  const { open, dialog, data } = useStudio();
  return (id: string) => {
    if (id === 'biblioteca') return open({ view: 'biblioteca' });
    const owner = data.projects.find(item => item.id === (projectId ?? PERSONAL_PROJECT)) ?? data.projects[0];
    if (!owner) return dialog({ type: 'project' });
    if (id === 'space') return open({ view: 'spaces', ...(projectId ? { projectId } : {}) }, true);
    if (id === 'motion') return open({ view: 'motion', projectId: owner.id, spaceId: owner.id });
    open({ view: 'criar', projectId: owner.id, mode: id as (typeof MODES)[number]['id'] });
  };
}

// ----------------------------------------------------------------- páginas
type PageProps = { place: Place; active: boolean; lastProject: string; onSearch: () => void };
export function Home({ active, onSearch }: PageProps) {
  const { data, open, dialog, menu } = useStudio(), projects = useProjectMenu(), tool = useTool(), { files } = useFiles(undefined, active), hour = new Date().getHours();
  const recent = useMemo(() => [...data.projects].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 7), [data]), spaces = spacesOf(data.projects).slice(0, 8), latest = useMemo(() => files.slice(0, 24), [files]);
  return <div className="st-scroll st-home"><h1 className="brand-title">{hour < 5 ? 'Boa madrugada' : hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'}, bora criar</h1>
    <button className="st-ask" onClick={onSearch}><Icon name="search" size={17}/><span>Buscar projeto, arquivo ou prompt</span><kbd>Ctrl K</kbd></button>
    <div className="st-tiles">{TOOLS.map(item => <button key={item.id} onClick={() => tool(item.id)}><i style={{ color: item.color, background: `color-mix(in srgb, ${item.color} 14%, transparent)` }}><Icon name={item.icon} size={21}/></i>{item.label}</button>)}</div>
    {data.projects.some(item => item.id !== PERSONAL_PROJECT || item.images + item.videos + item.audios > 0) ? <><div className="st-home-row"><section className="st-panel"><h2><button onClick={() => open({ view: 'projetos' })}>Projetos<Icon name="chevron-right" size={13}/></button><IconButton icon="plus" label="Novo projeto" onClick={() => dialog({ type: 'project' })}/></h2>{recent.map(item => <button key={item.id} className="st-row" onContextMenu={event => menu(event, item.name, projects.items(item), value => projects.run(item, value))} onClick={event => open({ view: 'projeto', projectId: item.id }, newTab(event))}><i className="st-square" style={{ background: item.color }}/><span>{item.name}</span>{item.pinned && <Icon name="pin" size={12}/>}</button>)}</section>
      <section className="st-panel"><h2><button onClick={() => open({ view: 'spaces' })}>Spaces<Icon name="chevron-right" size={13}/></button><IconButton icon="plus" label="Novo Space" onClick={() => dialog({ type: 'space', projectId: PERSONAL_PROJECT })}/></h2><div className="st-strip">{spaces.map(space => <SpaceCard key={space.id} space={space} showProject/>)}{!spaces.length && <p className="muted st-note">Nenhum Space ainda. Crie um no +.</p>}</div></section></div>
      {latest.length > 0 && <Section title="Arquivos recentes" onAll={() => open({ view: 'arquivos' })}><Files files={latest} all={files} active={active} by="none" showProject empty=""/></Section>}</>
      : <div className="st-welcome"><img src="/arte/generos/epic.jpg" alt=""/><h2 className="brand-title">Crie o primeiro projeto</h2><p>Cada projeto é uma pasta no seu computador, com Imagens, Videos, Audios e Referencias.</p><button className="button primary" onClick={() => dialog({ type: 'project' })}>Novo projeto</button></div>}
  </div>;
}
function ProjectPicker({ project, all, onPick }: { project?: StudioProject; all?: boolean; onPick: (id: string) => void }) {
  const projects = useSorted();
  return <Menu label="Trocar de projeto" className="st-tool st-picker" align="end" trigger={<>{project ? <i className="st-square" style={{ background: project.color }}/> : <Icon name="folders" size={15}/>}<span>{project?.name ?? 'Todos os projetos'}</span><Icon name="chevron-down" size={12}/></>} items={[...(all ? [{ label: 'Todos os projetos', value: '', selected: !project }] : []), ...projects.map(item => ({ label: item.name, value: item.id, selected: item.id === project?.id }))]} onSelect={onPick}/>;
}
/** Nova aba: o projeto em que você estava, o que dá para criar nele e o que ele tem de mais novo. */
export function Tools({ place, active, lastProject }: PageProps) {
  const { data, go, open, upload, dialog } = useStudio(), project = data.projects.find(item => item.id === place.projectId) ?? data.projects.find(item => item.id === lastProject) ?? data.projects[0], projectId = project?.id ?? '';
  const tool = useTool(projectId), input = useRef<HTMLInputElement>(null), { files, loaded } = useFiles(projectId || undefined, active && !!projectId), latest = useMemo(() => files.slice(0, 30), [files]);
  return <div className="st-scroll st-tools"><Header title="Criar">{project && <ProjectPicker project={project} onPick={id => go({ view: 'ferramentas', projectId: id })}/>}</Header>
    <div className="st-tool-list">{TOOLS.map(item => <button key={item.id} title={item.hint} onClick={() => tool(item.id)}><i style={{ color: item.color, background: `color-mix(in srgb, ${item.color} 14%, transparent)` }}><Icon name={item.icon} size={20}/></i><strong>{item.label}</strong></button>)}<button title="Importar arquivos do computador para o projeto" onClick={() => project ? input.current?.click() : dialog({ type: 'project' })}><i style={{ background: '#ffffff1f' }}><Icon name="upload" size={20}/></i><strong>Importar</strong></button></div>
    {loaded && <Section title="Arquivos recentes" onAll={files.length ? () => open({ view: 'projeto', projectId, section: 'historico' }, true) : undefined}><Files key={projectId} files={latest} all={files} projectId={projectId} active={active} by="none" empty={<Empty icon="image">{project.name} ainda está vazio. Escolha acima o que criar.</Empty>}/></Section>}
    <input ref={input} type="file" accept="image/*,video/mp4,video/webm,video/quicktime,audio/*" multiple hidden onChange={event => { void upload(projectId, [...event.target.files ?? []]); event.target.value = ''; }}/></div>;
}
function ProjectsPage() {
  const { dialog } = useStudio(), [query, setQuery] = useState(''), projects = useSorted(query);
  return <><Header title={VIEW_NAMES.projetos}><button className="button primary" onClick={() => dialog({ type: 'project' })}><Icon name="plus" size={15}/>Novo projeto</button><SortMenu className="st-tool"><Icon name="sort" size={16}/><span>Ordenar</span></SortMenu><label className="st-search"><Icon name="search" size={14}/><input aria-label="Filtrar projetos" placeholder="Buscar" value={query} onChange={event => setQuery(event.target.value)}/></label></Header><div className="st-projects">{projects.map(item => <ProjectCard key={item.id} project={item}/>)}{!query && <NewProject/>}</div></>;
}
function SpacesPage({ project }: { project?: StudioProject }) {
  const { data, dialog, go } = useStudio(), [query, setQuery] = useState(''), groups = new Map<string, OwnedSpace[]>();
  for (const space of spacesOf(project ? [project] : data.projects)) if (plain(`${space.name} ${space.owner.name}`).includes(plain(query))) { const label = groupLabel(space.updatedAt, 'month'); groups.set(label, [...groups.get(label) ?? [], space]); }
  return <><Header title={VIEW_NAMES.spaces}><ProjectPicker project={project} all onPick={id => go({ view: 'spaces', ...(id ? { projectId: id } : {}) })}/><button className="button primary" onClick={() => dialog(data.projects.length ? { type: 'space', projectId: project?.id ?? PERSONAL_PROJECT } : { type: 'project' })}><Icon name="plus" size={15}/>Novo Space</button><label className="st-search"><Icon name="search" size={14}/><input aria-label="Filtrar Spaces" placeholder="Buscar" value={query} onChange={event => setQuery(event.target.value)}/></label></Header>
    {[...groups].map(([label, spaces]) => <section key={label} className="st-group"><h3>{label}</h3><div className="st-spaces">{spaces.map(space => <SpaceCard key={space.id} space={space} showProject/>)}</div></section>)}{!groups.size && <div className="st-empty"><Empty icon="space">{query ? 'Nenhum Space com esse nome.' : 'Nenhum Space aqui. Clique em Novo Space para criar o primeiro.'}</Empty></div>}</>;
}
function FilesPage({ view, active }: { view: 'arquivos' | 'favoritos' | 'uploads'; active: boolean }) {
  const { files, loaded } = useFiles(undefined, active), scoped = useMemo(() => files.filter(file => view === 'favoritos' ? file.favorite : view === 'uploads' ? !file.generation : true), [files, view]), state = useFilter(scoped);
  return <><Header title={VIEW_NAMES[view]}><Toolbar state={state} favorites={view !== 'favoritos'}/></Header>{loaded && <Files files={state.visible} all={files} active={active} showProject empty={<Empty icon={view === 'favoritos' ? 'heart' : 'image'}>{state.on ? 'Nada com esse filtro.' : view === 'favoritos' ? 'Clique no coração de um arquivo para ele aparecer aqui.' : view === 'uploads' ? 'O que você importar aparece aqui.' : 'Nada por aqui ainda.'}</Empty>}/>}</>;
}
function TrashPage({ active }: { active: boolean }) {
  const { revision, attempt, notify, menu } = useStudio(), [items, setItems] = useState<TrashItem[] | null>(null), [query, setQuery] = useState(''), groups = new Map<string, TrashItem[]>();
  useEffect(() => { if (active) void studio<{ items: TrashItem[] }>('/trash').then(result => setItems(result.items)).catch(cause => notify(message(cause))); }, [active, revision, notify]);
  const shown = (items ?? []).filter(item => plain(`${item.name} ${item.project} ${item.client}`).includes(plain(query))), sections = [['Projetos', 'project', 'folders'], ['Spaces', 'space', 'space']] as const, act = (item: TrashItem) => (event: React.MouseEvent) => menu(event, item.name, [{ label: 'Restaurar', value: 'restore', icon: 'undo' }], () => restore(item));
  for (const item of shown) if (item.kind === 'file') { const label = groupLabel(item.deletedAt, 'month'); groups.set(label, [...groups.get(label) ?? [], item]); }
  const restore = (item: TrashItem) => void attempt(() => studio('/trash/restore', 'POST', { id: item.id }), item.kind === 'project' ? 'Projeto restaurado.' : item.kind === 'space' ? `Space de volta em ${item.project}.` : `De volta em ${item.project}.`);
  return <><Header title={VIEW_NAMES.lixeira}><button className="button" onClick={() => void studio('/open-folder', 'POST', { trash: true }).catch(cause => notify(message(cause)))}><Icon name="folder" size={15}/>Abrir pasta</button><label className="st-search"><Icon name="search" size={14}/><input aria-label="Buscar na Lixeira" placeholder="Buscar" value={query} onChange={event => setQuery(event.target.value)}/></label></Header>
    <p className="muted st-note">Nada é apagado sozinho. Para liberar espaço, apague pela pasta no computador.</p>
    {sections.map(([title, kind, icon]) => { const list = shown.filter(item => item.kind === kind); return list.length > 0 && <Section key={kind} title={title} count={list.length}><div className="st-folders">{list.map(item => <article key={item.id} className="st-folder" onContextMenu={act(item)}><button onClick={() => restore(item)}><Icon name={icon} size={26}/><strong>{item.name}<small>{kind === 'space' ? item.project : item.client} · {relative(item.deletedAt)}</small></strong><span className="st-link">Restaurar</span></button></article>)}</div></Section>; })}
    {[...groups].map(([label, list]) => <section key={label} className="st-group"><h3>{label}</h3><div className="st-spaces">{list.map(item => <article key={item.id} className="st-space st-trashed" onContextMenu={act(item)}><div className="st-space-cover"><Cover cover={item.url && item.media !== 'audio' ? { url: item.url, kind: item.media === 'video' ? 'video' : 'image' } : undefined} icon="volume"/></div><footer><div><strong title={item.name}>{item.name}</strong></div><div className="st-marks"><span className="st-facts">{item.project}</span><button className="st-link" onClick={() => restore(item)}>Restaurar</button></div></footer></article>)}</div></section>)}
    {items && !shown.length && <div className="st-empty"><Empty icon="trash">{query ? 'Nada com esse nome.' : 'A Lixeira está vazia.'}</Empty></div>}</>;
}
function LibraryFiles({ files, active, showProject, references }: { files: StudioFile[]; active: boolean; showProject?: boolean; references?: boolean }) {
  const shown = useMemo(() => [...LIBRARY_KINDS.flatMap(kind => files.filter(file => file.library === kind)), ...(references ? files.filter(file => !file.library && file.category === 'Referencias') : [])], [files, references]);
  return <Files files={shown} all={files} active={active} by="library" showProject={showProject} empty={<Empty icon="book">Marque um arquivo como personagem, estilo, produto ou local pelo menu dele, em Biblioteca.</Empty>}/>;
}
export function LibraryPage({ active }: PageProps) {
  const { dialog, data } = useStudio(), { files, loaded } = useFiles(undefined, active), [kind, setKind] = useState<LibraryKind | ''>(''), scoped = useMemo(() => files.filter(file => file.library && (!kind || file.library === kind)), [files, kind]), state = useFilter(scoped);
  return <div className="st-scroll"><Header title="Biblioteca"><button className="button primary" onClick={() => dialog({ type: data.projects.length ? 'library' : 'project' })}><Icon name="plus" size={15}/>Adicionar</button><Toolbar state={state}/></Header><nav className="st-sections" aria-label="Tipos">{(['', ...LIBRARY_KINDS] as const).map(item => <button key={item} className={kind === item ? 'on' : ''} aria-pressed={kind === item} onClick={() => setKind(item)}>{item ? LIBRARY_LABELS[item] : 'Tudo'}</button>)}</nav>{loaded && <LibraryFiles files={state.visible} active={active} showProject/>}</div>;
}

const SECTIONS: { id: Section; label: string; icon: IconName }[] = [{ id: 'organizado', label: 'Organizado', icon: 'folder' }, { id: 'historico', label: 'Histórico', icon: 'clock' }, { id: 'biblioteca', label: 'Biblioteca', icon: 'book' }, { id: 'gastos', label: 'Gastos', icon: 'wallet' }];
function ProjectPage({ project, place, active }: { project: StudioProject; place: Place; active: boolean }) {
  const { open, go, dialog, upload } = useStudio(), menu = useProjectMenu(), { files, records, loaded } = useFiles(project.id, active), section = place.section ?? 'organizado', folder = section === 'organizado' ? place.folder ?? '' : '', input = useRef<HTMLInputElement>(null);
  const inside = useMemo(() => folder ? files.filter(file => `${file.folder ?? ''}/`.startsWith(`${folder}/`)) : files, [files, folder]), state = useFilter(inside);
  // Sem filtro, cada pasta mostra só o que está nela. Buscando, procura também nas de dentro.
  const visible = section === 'organizado' && !state.on ? state.visible.filter(file => (file.folder ?? '') === folder) : state.visible;
  const children = project.folders.filter(item => folder ? item.startsWith(`${folder}/`) && !item.slice(folder.length + 1).includes('/') : !item.includes('/')), spaces = spacesOf([project]), organized = section === 'organizado' && !state.on;
  const create = (value: string) => { if (value === 'folder') dialog({ type: 'folder', projectId: project.id, parent: folder || undefined }); else if (value === 'import') input.current?.click(); else if (value === 'space') dialog({ type: 'space', projectId: project.id }); else if (value === 'motion') open({ view: 'motion', projectId: project.id, spaceId: project.id }); else open({ view: 'criar', projectId: project.id, mode: value as (typeof MODES)[number]['id'], ...(folder ? { folder } : {}) }); };
  const [dropping, setDropping] = useState(false), outside = (event: React.DragEvent) => event.dataTransfer.types.includes('Files') && !event.dataTransfer.types.includes('application/x-starelore');
  return <div className="st-drop-zone" onDragOver={event => { if (outside(event)) { event.preventDefault(); setDropping(true); } }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false); }} onDrop={event => { if (!outside(event)) return; event.preventDefault(); setDropping(false); void upload(project.id, [...event.dataTransfer.files], { folder }); }}>
    <Header title={folder ? folder.split('/').at(-1) : project.name} before={folder ? <Menu label="Ações da pasta" className="icon-button" trigger={<Icon name="more"/>} items={[{ label: 'Renomear', value: 'folder-rename', icon: 'text' }, { label: 'Mandar para a Lixeira', value: 'folder-delete', icon: 'trash', danger: true, separator: true }]} onSelect={value => dialog({ type: value as 'folder-rename' | 'folder-delete', projectId: project.id, folder })}/> : <Menu label="Ações do projeto" className="icon-button" trigger={<Icon name="more"/>} items={menu.items(project)} onSelect={value => menu.run(project, value)}/>}>
      <Menu label="Criar no projeto" className="button primary" align="end" trigger={<><Icon name="plus" size={15}/>Criar</>} items={[...MODES.map(item => ({ label: item.label, value: item.id, icon: item.icon })), { label: 'Novo Space', value: 'space', icon: 'space' }, { label: 'Motion', value: 'motion', icon: 'motion' }, { label: 'Nova pasta', value: 'folder', icon: 'folder-plus', separator: true }, { label: 'Importar arquivos', value: 'import', icon: 'upload' }]} onSelect={create}/>
      {section !== 'gastos' && <Toolbar state={state}/>}</Header>
    <nav className="st-sections" aria-label="Seções do projeto">{SECTIONS.map(item => <button key={item.id} className={section === item.id ? 'on' : ''} aria-current={section === item.id ? 'page' : undefined} onClick={() => go({ view: 'projeto', projectId: project.id, section: item.id })}><Icon name={item.icon} size={15}/>{item.label}</button>)}</nav>
    {section === 'gastos' ? <Costs projectId={project.id}/> : section === 'biblioteca' ? loaded && <LibraryFiles files={state.visible} active={active} references/> : <>
      {organized && children.length > 0 && <Section title="Pastas" count={children.length}><div className="st-folders">{children.map(path => <FolderCard key={path} project={project} path={path}/>)}</div></Section>}
      {organized && !folder && spaces.length > 0 && <Section title="Spaces" count={spaces.length}><div className="st-spaces">{spaces.map(space => <SpaceCard key={space.id} space={space}/>)}</div></Section>}
      {loaded && <Section key={section} title={section === 'historico' ? 'Tudo, do mais novo ao mais antigo' : 'Arquivos'} count={visible.length}><Files key={section + folder} files={visible} all={files} records={state.on ? [] : records.filter(record => section === 'historico' || (record.folder ?? '') === folder)} projectId={project.id} active={active} by={section === 'historico' ? 'day' : 'month'} folders={project.folders} empty={<Empty icon="image">{state.on ? 'Nada com esse filtro.' : folder ? 'Pasta vazia. Arraste arquivos para cá.' : children.length ? 'Tudo está dentro das pastas.' : 'Projeto vazio. Clique em Criar ou arraste arquivos para cá.'}</Empty>}/></Section>}</>}
    {dropping && <div className="st-drop">Solte para importar em {folder || project.name}</div>}
    <input ref={input} type="file" accept="image/*,video/mp4,video/webm,video/quicktime,audio/*" multiple hidden onChange={event => { void upload(project.id, [...event.target.files ?? []], { folder }); event.target.value = ''; }}/>
  </div>;
}

function Crumbs({ place, project, onMenu }: { place: Place; project?: StudioProject; onMenu: () => void }) {
  const { go, open } = useStudio(), parts = place.folder?.split('/') ?? [];
  return <nav className="st-crumbs" aria-label="Caminho"><IconButton icon="lines" label="Projetos e telas" className="st-side-open" onClick={onMenu}/><button onClick={() => open({ view: 'projetos' })}>Projetos</button><Icon name="chevron-right" size={12}/>{project ? <button onClick={() => go({ view: 'projeto', projectId: project.id })}><i className="st-square" style={{ background: project.color }}/>{project.name}</button> : <span>{VIEW_NAMES[place.view]}</span>}{parts.map((part, index) => <span key={index}><Icon name="chevron-right" size={12}/><button onClick={() => go({ view: 'projeto', projectId: place.projectId, folder: parts.slice(0, index + 1).join('/') })}>{part}</button></span>)}</nav>;
}
export function Browse({ place, active }: PageProps) {
  const { data } = useStudio(), [side, setSide] = useState(false), project = data.projects.find(item => item.id === place.projectId || item.spaces.some(space => space.id === place.projectId)), scroll = useRef<HTMLDivElement>(null);
  useEffect(() => { scroll.current?.scrollTo(0, 0); }, [place]);
  return <div className={`st-browse ${side ? 'side' : ''}`}><Crumbs place={place} project={place.view === 'projeto' ? project : undefined} onMenu={() => setSide(!side)}/><Sidebar place={place} onPick={() => setSide(false)}/><button className="st-side-close" aria-label="Fechar menu" onClick={() => setSide(false)}/>
    <main className="st-scroll" ref={scroll}>{place.view === 'projeto' ? project ? <ProjectPage key={project.id} project={project} place={place} active={active}/> : <div className="st-empty"><Empty icon="folder">Esse projeto não está mais na pasta de trabalho.</Empty></div> : place.view === 'spaces' ? <SpacesPage project={project}/> : place.view === 'lixeira' ? <TrashPage active={active}/> : place.view === 'gastos' ? <><Header title="Gastos"/>{active && <Costs/>}</> : place.view === 'arquivos' || place.view === 'favoritos' || place.view === 'uploads' ? <FilesPage key={place.view} view={place.view} active={active}/> : <ProjectsPage/>}</main></div>;
}

export function Create({ place, active }: PageProps) {
  const { data, models, configured, accounts, using, go, open, settings, notify, watch, draftRevision, dialog, preferences } = useStudio(), project = data.projects.find(item => item.id === place.projectId), projectId = project?.id ?? '', mode = place.mode ?? 'imagem', folder = place.folder;
  const { files, records, loaded, load } = useFiles(projectId || undefined, active && !!projectId), [draft, setDraftState] = useState<Draft | null>(null);
  useEffect(() => { if (!projectId) return setDraftState(null); const saved = loadDraft(projectId, mode); setDraftState(folder === undefined ? saved : { ...saved, folder }); }, [projectId, mode, folder, draftRevision]);
  const paying = draft?.provider; useEffect(() => { if (active && paying) using(paying); }, [active, paying, using]);
  const setDraft = (next: Draft) => { setDraftState(next); storeDraft(projectId, mode, next); };
  const scoped = useMemo(() => projectId ? files.filter(file => mode === 'cinema' ? file.generation?.mode === 'cinema' : file.kind === (mode === 'imagem' ? 'image' : 'video') && file.category !== 'Referencias') : [], [files, mode, projectId]), state = useFilter(scoped);
  if (!project) return <div className="st-scroll"><div className="st-empty"><Empty icon="folder">{data.projects.length ? 'Esse projeto não está mais na pasta de trabalho.' : 'Crie um projeto para começar.'}</Empty><button className="button primary" onClick={() => data.projects.length ? go({ ...place, projectId: data.projects[0].id }) : dialog({ type: 'project' })}>{data.projects.length ? `Usar ${data.projects[0].name}` : 'Novo projeto'}</button></div></div>;
  return <div className="st-create"><header className="st-create-top"><Menu label="Trocar de projeto" className="st-tool" trigger={<><i className="st-square" style={{ background: project.color }}/><span>{project.name}</span><Icon name="chevron-down" size={12}/></>} items={data.projects.map(item => ({ label: item.name, value: item.id, selected: item.id === project.id }))} onSelect={id => go({ view: 'criar', projectId: id, mode })}/>
      <nav className="st-tabs" aria-label="Modos">{MODES.map(item => <button key={item.id} className={mode === item.id ? 'on' : ''} aria-current={mode === item.id ? 'page' : undefined} onClick={() => go({ view: 'criar', projectId, mode: item.id })}><Icon name={item.icon} size={15}/>{item.label}</button>)}</nav>
      <Toolbar state={state} composer/><button className="button" onClick={() => open({ view: 'projeto', projectId })}><Icon name="folder" size={15}/>Ver projeto</button></header>
    <div className={`st-create-body side-${preferences.side}`}><div className="st-scroll">{loaded && <Files key={mode} files={state.visible} all={files} records={state.on ? [] : records.filter(record => mode === 'cinema' ? record.mode === 'cinema' : record.kind === (mode === 'imagem' ? 'image' : 'video'))} projectId={projectId} active={active} by="day" mode={mode} folders={project.folders} empty={state.on ? <Empty icon="image">Nada com esse filtro.</Empty> : <Empty icon={MODES.find(item => item.id === mode)!.icon}>O que você gerar aparece aqui e na pasta do projeto.</Empty>}/>}</div>
    {draft && <Composer key={projectId + mode} projectId={projectId} folders={project.folders} mode={mode} models={models} configured={configured} accounts={accounts} draft={draft} onDraft={setDraft} onStarted={() => { watch(projectId); void load().catch(() => undefined); }} onConnect={() => settings(draft.provider)} notify={notify}/>}</div></div>;
}
export function Page(props: PageProps) {
  const { view } = props.place;
  if (BROWSE.includes(view)) return <Browse {...props}/>;
  if (view === 'criar') return <Create {...props}/>;
  if (view === 'biblioteca') return <LibraryPage {...props}/>;
  if (view === 'ferramentas') return <Tools {...props}/>;
  return <Home {...props}/>;
}
