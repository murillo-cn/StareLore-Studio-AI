import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LIBRARY_KINDS, PROJECT_COLORS, clientColor, type FileStatus, type GenerationRecord, type LibraryKind, type StudioFile } from '../../../shared/studio';
import { modelDisplayName } from '../../../shared/modelCatalog';
import { Eye } from '../../components/Brand';
import { Icon, type IconName } from '../../components/Icon';
import { ModelLogo } from '../../components/ModelLogo';
import { IconButton, Menu, type MenuItem } from '../../components/ui';
import type { ComposerMode } from './Composer';
import { Detail } from './Detail';
import { Popover } from './Popover';
import { useStudio, type Shape, type StudioContext } from './context';
import { STATUS, money } from './options';

export const keyOf = (file: StudioFile) => `${file.projectId}/${file.path}`;
export const plain = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
export const LIBRARY_LABELS: Record<LibraryKind, string> = { personagem: 'Personagens', estilo: 'Estilos', produto: 'Produtos', local: 'Locais' };
const LIBRARY_ONE: Record<LibraryKind, string> = { personagem: 'Personagem', estilo: 'Estilo', produto: 'Produto', local: 'Local' };
const STATUSES = Object.keys(STATUS) as FileStatus[], STATUS_ICON: Record<FileStatus, IconName> = { none: 'status-none', review: 'status-review', progress: 'clock', approved: 'status-approved', rejected: 'status-rejected' };
export const titleOf = (file: StudioFile) => file.generation ? `${file.generation.title} · v${String(file.generation.version).padStart(2, '0')}` : file.name.replace(/\.[^.]+$/, '');

/** O que está sendo arrastado. O navegador só deixa ler o conteúdo no fim, e aqui interessa durante. */
let dragged: StudioFile[] = [];
const DRAG = 'application/x-starelore';
/** Área que recebe cartões arrastados: pastas e projetos da barra lateral. */
export function useDropFiles(onDrop: (files: StudioFile[]) => void) {
  const [over, setOver] = useState(false);
  return { over, handlers: {
    onDragOver: (event: React.DragEvent) => { if (event.dataTransfer.types.includes(DRAG)) { event.preventDefault(); event.stopPropagation(); setOver(true); } },
    onDragLeave: () => setOver(false),
    onDrop: (event: React.DragEvent) => { setOver(false); if (!event.dataTransfer.types.includes(DRAG)) return; event.preventDefault(); event.stopPropagation(); const files = dragged; dragged = []; if (files.length) onDrop(files); },
  } };
}

export function fileMenu(file: StudioFile, folders: string[], spaces: { id: string; name: string }[]): MenuItem[] {
  const image = file.kind === 'image';
  return [
    { label: 'Ver informações', value: 'info', icon: 'eye' },
    ...(file.generation ? [{ label: 'Recriar', value: 'recreate', icon: 'undo' as const }] : []),
    ...(file.kind === 'audio' ? [] : [{ label: 'Usar como referência', value: 'reference', icon: 'link' as const }]),
    ...(image ? [{ label: 'Animar', value: 'animate', icon: 'video' as const }] : []),
    ...(file.kind === 'audio' ? [] : spaces.length > 1 ? [{ label: 'Enviar ao Space', value: 'space', icon: 'space' as const, children: spaces.map(space => ({ label: space.name, value: `space:${space.id}` })) }] : [{ label: 'Enviar ao Space', value: `space:${spaces[0]?.id ?? file.projectId}`, icon: 'space' as const }]),
    { label: 'Status', value: 'status', icon: STATUS_ICON[file.status], separator: true, children: statusItems(file.status).map(item => ({ ...item, value: `status:${item.value}` })) },
    { label: file.favorite ? 'Tirar dos favoritos' : 'Favoritar', value: 'favorite', icon: 'heart' },
    { label: 'Biblioteca', value: 'library', icon: 'book', children: [...LIBRARY_KINDS.map(kind => ({ label: LIBRARY_ONE[kind], value: `library:${kind}`, selected: file.library === kind })), { label: 'Fora da Biblioteca', value: 'library:', selected: !file.library }] },
    { label: 'Mover para pasta', value: 'folder', icon: 'folder', children: folderItems(folders, file.folder) },
    { label: 'Renomear', value: 'rename', icon: 'text' }, { label: 'Copiar para outro projeto', value: 'copy', icon: 'copy' }, { label: 'Mover para outro projeto', value: 'move', icon: 'folders' },
    { label: 'Baixar', value: 'download', icon: 'export' }, { label: 'Mandar para a Lixeira', value: 'trash', icon: 'trash', danger: true, separator: true },
  ];
}
const folderItems = (folders: string[], current?: string): MenuItem[] => [...(current ? [{ label: 'Fora das pastas', value: 'folder:' }] : []), ...folders.filter(name => name !== current).map(name => ({ label: name, value: `folder:${name}` })), { label: 'Nova pasta', value: 'new-folder', icon: 'folder-plus', separator: folders.length > 0 }];
export function runAction(file: StudioFile, value: string, studio: StudioContext, mode?: ComposerMode) {
  const { actions } = studio, [name, ...rest] = value.split(':'), detail = rest.join(':');
  if (name === 'recreate') return file.generation && actions.recreate(file.generation, file.projectId);
  if (name === 'reference') return actions.reference(file, mode);
  if (name === 'status') return actions.status([file], detail as FileStatus);
  if (name === 'favorite') return actions.favorite([file], !file.favorite);
  if (name === 'info') return studio.focusOn(keyOf(file));
  if (name === 'animate') return actions.animate(file);
  if (name === 'space') return actions.space(file, detail);
  if (name === 'library') return actions.library([file], (detail || null) as LibraryKind | null);
  if (name === 'folder') return actions.move([file], { folder: detail });
  if (name === 'new-folder') return studio.dialog({ type: 'folder', projectId: file.projectId, files: [file] });
  if (name === 'copy' || name === 'move') return actions.transfer([file], name === 'copy');
  if (name === 'rename') return actions.rename(file);
  if (name === 'trash') return actions.trash([file]);
  if (name === 'download') return actions.download([file]);
}
export const statusItems = (current?: FileStatus): MenuItem[] => STATUSES.map(key => ({ label: STATUS[key].label, value: key, icon: STATUS_ICON[key], className: `st-status-${key}`, ...(current ? { selected: key === current } : {}) }));
export function StatusMenu({ status, onChange }: { status: FileStatus; onChange: (status: FileStatus) => void }) {
  return <Menu label="Status" className={`st-mini st-status-${status}`} trigger={<><Icon name={STATUS_ICON[status]} size={14}/>{status === 'none' ? 'Status' : STATUS[status].label}</>} items={statusItems(status)} onSelect={value => onChange(value as FileStatus)}/>;
}

const tagColor = (tag: string) => clientColor(tag);
export function TagEditor({ files, known }: { files: StudioFile[]; known: string[] }) {
  const { actions } = useStudio(), [name, setName] = useState(''), [added, setAdded] = useState<string[]>([]);
  const all = [...new Set([...known, ...files.flatMap(file => file.tags), ...added])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return <><h3>Tags</h3><div className="st-tag-list">{all.map(tag => { const on = files.every(file => file.tags.includes(tag)); return <button key={tag} type="button" role="checkbox" aria-checked={on} onClick={() => actions.tag(files, tag, !on)}><i className="st-square" style={{ background: tagColor(tag) }}/><span>{tag}</span>{on && <Icon name="check" size={14}/>}</button>; })}</div>
    <form onSubmit={event => { event.preventDefault(); const tag = name.trim(); if (!tag) return; setAdded([...added, tag]); actions.tag(files, tag, true); setName(''); }}><input className="text-input" aria-label="Nova tag" placeholder="Nova tag" maxLength={40} value={name} onChange={event => setName(event.target.value)}/><button className="button" disabled={!name.trim()}>Criar</button></form></>;
}
export const knownTags = (files: StudioFile[]) => [...new Set(files.flatMap(file => file.tags))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

// ------------------------------------------------------------------- filtros
type Kind = 'todos' | StudioFile['kind'];
interface Filter { kind: Kind; status: FileStatus[]; days: number; favorite: '' | 'sim' | 'nao'; origin: '' | 'gerado' | 'importado'; ratio: string; model: string; tag: string; query: string }
const EMPTY: Filter = { kind: 'todos', status: [], days: 0, favorite: '', origin: '', ratio: '', model: '', tag: '', query: '' };
const KINDS: { id: Kind; label: string; icon: IconName }[] = [{ id: 'todos', label: 'Tudo', icon: 'tiles' }, { id: 'image', label: 'Imagem', icon: 'image' }, { id: 'video', label: 'Vídeo', icon: 'video' }, { id: 'audio', label: 'Áudio', icon: 'volume' }];
const PERIODS = [[7, '7 dias'], [30, '1 mês'], [90, '3 meses'], [180, '6 meses']] as const;
export function useFilter(files: StudioFile[]) {
  const [filter, setFilter] = useState(EMPTY), set = useCallback((change: Partial<Filter>) => setFilter(current => ({ ...current, ...change })), []);
  const visible = useMemo(() => {
    const term = plain(filter.query.trim()), since = filter.days ? Date.now() - filter.days * 86400000 : 0;
    return files.filter(file => (filter.kind === 'todos' || file.kind === filter.kind) && (!filter.status.length || filter.status.includes(file.status)) && (!since || Date.parse(file.createdAt) >= since)
      && (!filter.favorite || file.favorite === (filter.favorite === 'sim')) && (!filter.origin || !!file.generation === (filter.origin === 'gerado')) && (!filter.ratio || file.generation?.aspectRatio === filter.ratio) && (!filter.model || file.generation?.model === filter.model) && (!filter.tag || file.tags.includes(filter.tag))
      && (!term || plain([file.name, file.projectName, file.client, file.folder, ...file.tags, file.generation?.title, file.generation?.basePrompt, file.generation?.model].join(' ')).includes(term)));
  }, [files, filter]);
  const on = JSON.stringify(filter) !== JSON.stringify(EMPTY);
  return { filter, set, visible, on, clear: () => setFilter(EMPTY), files };
}
type FilterState = ReturnType<typeof useFilter>;

export function Toolbar({ state, favorites = true, composer = false }: { state: FilterState; favorites?: boolean; composer?: boolean }) {
  const { filter, set, files } = state, { preferences, prefer } = useStudio(), [searching, setSearching] = useState(false);
  const options = (values: (string | undefined)[]) => [...new Set(values.filter((value): value is string => !!value))].sort();
  const ratios = options(files.map(file => file.generation?.aspectRatio)), models = options(files.map(file => file.generation?.model)), tags = knownTags(files), extra = filter.kind !== 'todos' || filter.status.length || filter.days || filter.origin || filter.ratio || filter.model || filter.tag || filter.favorite === 'nao';
  const pill = (label: React.ReactNode, on: boolean, change: () => void, key?: string) => <button key={key ?? String(label)} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={change}>{label}</button>;
  const fields: [keyof typeof preferences.fields, string][] = [['title', 'Título'], ['status', 'Status'], ['tags', 'Tags'], ['model', 'Modelo e preço']], shapes: [Shape, string, IconName][] = [['linha', 'Linha', 'rows'], ['original', 'Original', 'canvas'], ['quadrado', 'Quadrado', 'tiles']];
  return <div className="st-toolbar">
    {favorites && <button type="button" className={`st-tool ${filter.favorite === 'sim' ? 'on heart' : ''}`} aria-label="Só favoritos" title="Só favoritos" aria-pressed={filter.favorite === 'sim'} onClick={() => set({ favorite: filter.favorite === 'sim' ? '' : 'sim' })}><Icon name="heart" size={16}/></button>}
    <Popover label="Layout" className="st-tool" width={280} trigger={<><Icon name="tiles" size={16}/><span>Layout</span></>}>{() => <>
      <div className="st-segment">{shapes.map(([id, label, icon]) => <button key={id} type="button" className={preferences.shape === id ? 'on' : ''} aria-pressed={preferences.shape === id} onClick={() => prefer({ shape: id })}><Icon name={icon} size={17}/>{label}</button>)}</div>
      <label className="st-size">Tamanho<input type="range" min={1} max={5} step={1} value={preferences.size} onChange={event => prefer({ size: Number(event.target.value) })}/></label>
      <h3>Mostrar</h3><div className="st-pills">{fields.map(([id, label]) => pill(label, preferences.fields[id], () => prefer({ fields: { ...preferences.fields, [id]: !preferences.fields[id] } })))}</div>
      {composer && <><h3>Painel de criar</h3><div className="st-segment st-sides">{([['esquerda', 'Esquerda'], ['direita', 'Direita'], ['cima', 'Em cima'], ['baixo', 'Embaixo']] as const).map(([id, label]) => <button key={id} type="button" className={preferences.side === id ? 'on' : ''} aria-pressed={preferences.side === id} onClick={() => prefer({ side: id })}><i data-side={id}/>{label}</button>)}</div></>}</>}</Popover>
    <Popover label="Filtros" className={`st-tool ${extra ? 'on' : ''}`} width={440} trigger={<><Icon name="filter" size={16}/><span>Filtros</span></>}>{() => <>
      <h3>Tipo</h3><div className="st-pills">{KINDS.map(item => pill(<><Icon name={item.icon} size={14}/>{item.label}</>, filter.kind === item.id, () => set({ kind: item.id }), item.id))}</div>
      <h3>Status</h3><div className="st-pills">{STATUSES.filter(key => key !== 'none').map(key => pill(<span className={`st-status-${key}`}><Icon name={STATUS_ICON[key]} size={14}/>{STATUS[key].label}</span>, filter.status.includes(key), () => set({ status: filter.status.includes(key) ? filter.status.filter(item => item !== key) : [...filter.status, key] }), key))}</div>
      <h3>Período</h3><div className="st-pills">{PERIODS.map(([days, label]) => pill(label, filter.days === days, () => set({ days: filter.days === days ? 0 : days })))}</div>
      <h3>Origem</h3><div className="st-pills">{pill('Gerados', filter.origin === 'gerado', () => set({ origin: filter.origin === 'gerado' ? '' : 'gerado' }))}{pill('Importados', filter.origin === 'importado', () => set({ origin: filter.origin === 'importado' ? '' : 'importado' }))}{favorites && pill('Não favoritos', filter.favorite === 'nao', () => set({ favorite: filter.favorite === 'nao' ? '' : 'nao' }))}</div>
      {tags.length > 0 && <><h3>Tags</h3><div className="st-pills">{tags.map(tag => pill(<><i className="st-square" style={{ background: tagColor(tag) }}/>{tag}</>, filter.tag === tag, () => set({ tag: filter.tag === tag ? '' : tag }), tag))}</div></>}
      {ratios.length > 0 && <><h3>Proporção</h3><div className="st-pills">{ratios.map(ratio => pill(ratio, filter.ratio === ratio, () => set({ ratio: filter.ratio === ratio ? '' : ratio })))}</div></>}
      {models.length > 0 && <><h3>Modelo</h3><div className="st-pills">{models.map(model => pill(modelDisplayName(model), filter.model === model, () => set({ model: filter.model === model ? '' : model }), model))}</div></>}
      <button type="button" className="st-link" disabled={!state.on} onClick={state.clear}>Limpar filtros</button></>}</Popover>
    {searching || filter.query ? <label className="st-search"><Icon name="search" size={14}/><input autoFocus aria-label="Buscar arquivos" placeholder="Nome, prompt, tag ou modelo" value={filter.query} onChange={event => set({ query: event.target.value })} onBlur={() => setSearching(false)} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); set({ query: '' }); setSearching(false); } }}/></label>
      : <button type="button" className="st-tool" aria-label="Buscar arquivos" title="Buscar arquivos" onClick={() => setSearching(true)}><Icon name="search" size={16}/></button>}
  </div>;
}

// ------------------------------------------------------------------- cartões
const ratios = new Map<string, number>();
function ratioOf(file: StudioFile) { const known = ratios.get(file.url); if (known) return known; const [width, height] = (file.generation?.aspectRatio ?? '').split(':').map(Number); return file.kind === 'audio' ? 1.6 : width && height ? width / height : 1; }
export function Media({ file, onRatio, onDuration }: { file: StudioFile; onRatio?: (ratio: number) => void; onDuration?: (seconds: number) => void }) {
  const [broken, setBroken] = useState(false);
  if (file.kind === 'audio') { const color = clientColor(file.name), next = PROJECT_COLORS[(PROJECT_COLORS.indexOf(color as typeof PROJECT_COLORS[number]) + 3) % PROJECT_COLORS.length]; return <span className="st-audio" style={{ background: `radial-gradient(circle at 20% 90%,${next}99,#0000 60%),radial-gradient(circle at 85% 15%,${color}99,#0000 62%),#111112` }}><p>{file.generation?.basePrompt ?? titleOf(file)}</p></span>; }
  if (broken) return <span className="st-placeholder"><Icon name={file.kind} size={26}/>Prévia indisponível</span>;
  const measure = (width: number, height: number) => { if (width && height) { ratios.set(file.url, width / height); onRatio?.(width / height); } };
  if (file.kind === 'image') return <img src={file.url} alt="" loading="lazy" decoding="async" draggable={false} onLoad={event => measure(event.currentTarget.naturalWidth, event.currentTarget.naturalHeight)} onError={() => setBroken(true)}/>;
  return <video src={`${file.url}#t=0.1`} muted loop playsInline preload="metadata" onLoadedMetadata={event => { measure(event.currentTarget.videoWidth, event.currentTarget.videoHeight); onDuration?.(event.currentTarget.duration); }} onError={() => setBroken(true)} onMouseEnter={event => void event.currentTarget.play().catch(() => undefined)} onMouseLeave={event => event.currentTarget.pause()}/>;
}
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

function Card({ file, selected, selecting, showProject, mode, tags, height, onOpen, onSelect, onDrag, onMenu }: { file: StudioFile; selected: boolean; selecting: boolean; showProject: boolean; mode?: ComposerMode; tags: string[]; height: number; onOpen: () => void; onSelect: (range: boolean) => void; onDrag: () => StudioFile[]; onMenu: (event: React.MouseEvent) => boolean }) {
  const studio = useStudio(), { actions, preferences: { shape, fields }, data } = studio, [ratio, setRatio] = useState(() => ratioOf(file)), [seconds, setSeconds] = useState(file.generation?.duration ?? 0);
  const record = file.generation, title = titleOf(file), project = data.projects.find(item => item.id === file.projectId), facts = showProject ? file.projectName : record ? [modelDisplayName(record.model), money(record.cost)].filter(Boolean).join(' · ') : file.category === 'Referencias' ? 'Referência' : 'Importado';
  const items = fileMenu(file, project?.folders ?? [], project?.spaces ?? []), run = (value: string) => value === 'info' ? onOpen() : runAction(file, value, studio, mode);
  return <article className={`st-card ${selected ? 'selected' : ''}`} onContextMenu={event => { if (!onMenu(event)) studio.menu(event, title, items, run); }} style={shape === 'linha' ? { flex: `${ratio} 1 ${ratio * height}px`, maxWidth: ratio * height * 1.7 } : undefined} draggable onDragStart={event => { dragged = onDrag(); event.dataTransfer.setData(DRAG, 'arquivos'); event.dataTransfer.effectAllowed = 'move'; }}>
    <button className="st-card-media" style={shape === 'linha' ? { height } : { aspectRatio: shape === 'quadrado' ? 1 : ratio }} onClick={event => selecting || event.ctrlKey || event.metaKey || event.shiftKey ? onSelect(event.shiftKey) : onOpen()} aria-label={`Abrir ${title}`}><Media file={file} onRatio={setRatio} onDuration={setSeconds}/>
      <span className="st-badges">{record && <span className="st-badge" title={modelDisplayName(record.model)}><ModelLogo model={record.model}/></span>}{(seconds > 0 || record?.resolution) && <span className="st-badge"><Icon name={file.kind === 'audio' ? 'volume' : file.kind} size={12}/>{file.kind === 'image' ? record?.resolution.toUpperCase() : seconds > 0 ? clock(seconds) : record?.resolution}</span>}</span></button>
    <button className="st-pickmark" role="checkbox" aria-checked={selected} aria-label={`Selecionar ${title}`} onClick={event => onSelect(event.shiftKey)}>{selected && <Icon name="check" size={13}/>}</button>
    <div className="st-over"><Menu label="Ações" className="st-more" align="end" trigger={<Icon name="more" size={16}/>} items={items} onSelect={run}/>
      <button className={`st-fav ${file.favorite ? 'on' : ''}`} aria-pressed={file.favorite} aria-label="Favorito" onClick={() => actions.favorite([file], !file.favorite)}><Icon name="heart" size={15}/></button></div>
    {record && <button className="st-recreate" onClick={() => actions.recreate(record, file.projectId)}>Recriar</button>}
    {(fields.title || fields.model || fields.status || fields.tags || showProject) && <footer>{fields.title && <strong title={file.name}>{title}</strong>}{(fields.model || showProject) && <span className="st-facts">{facts}</span>}
      {(fields.status || fields.tags) && <div className="st-marks">{fields.status && <StatusMenu status={file.status} onChange={status => actions.status([file], status)}/>}{fields.tags && <Popover label="Tags" className="st-mini st-tags" width={240} trigger={file.tags.length ? file.tags.map(tag => <span key={tag}><i className="st-square" style={{ background: tagColor(tag) }}/>{tag}</span>) : <Icon name="tag" size={14}/>}>{() => <TagEditor files={[file]} known={tags}/>}</Popover>}{file.library && <span className="st-mini" title={`Na Biblioteca: ${LIBRARY_ONE[file.library]}`}><Icon name="book" size={14}/></span>}</div>}</footer>}
  </article>;
}
function Working({ record, projectId, height }: { record: GenerationRecord; projectId: string; height: number }) {
  const { actions, attempt, menu, notify, preferences: { shape } } = useStudio(), failed = record.status === 'erro', [width, tall] = record.aspectRatio.split(':').map(Number), ratio = width && tall ? width / tall : 1;
  const cancel = () => void attempt(() => fetch(`/api/jobs/${record.id}`, { method: 'DELETE', headers: { 'X-Onun-Client': 'studio' } }).then(async response => { if (!response.ok) throw new Error((await response.json() as { error?: string }).error ?? 'Não foi possível cancelar.'); }), 'Cancelado aqui. Confira a cobrança no painel do provedor.');
  const items: MenuItem[] = [{ label: 'Recriar', value: 'recreate', icon: 'undo' }, { label: 'Copiar prompt', value: 'copy', icon: 'copy' }, ...(failed ? [] : [{ label: 'Cancelar geração', value: 'cancel', icon: 'close' as const, danger: true, separator: true }])];
  const run = (value: string) => { if (value === 'recreate') actions.recreate(record, projectId); else if (value === 'cancel') cancel(); else void navigator.clipboard.writeText(record.basePrompt).then(() => notify('Prompt copiado.')).catch(() => notify('Não foi possível copiar.')); };
  return <article className={`st-card st-working ${failed ? 'failed' : ''}`} onContextMenu={event => menu(event, record.title, items, run)} style={shape === 'linha' ? { flex: `0 1 ${ratio * height}px`, minWidth: 220 } : undefined}><div className="st-card-media" style={shape === 'linha' ? { height } : { aspectRatio: shape === 'quadrado' ? 1 : Math.min(ratio, 1.8) }}>{failed ? <p>{record.error || 'A geração falhou.'}</p> : <><Eye/><p>{record.basePrompt}</p></>}</div>
    <footer><strong>{record.title} · v{String(record.version).padStart(2, '0')}</strong><div className="st-marks"><span className="st-facts">{failed ? 'Não gerou' : 'Gerando…'}</span><button className="st-link" onClick={failed ? () => actions.recreate(record, projectId) : cancel}>{failed ? 'Recriar' : 'Cancelar'}</button></div></footer></article>;
}

// -------------------------------------------------------------------- grade
const SIZES = [150, 200, 260, 340, 460];
function dayLabel(date: Date) { const today = new Date(), days = Math.round((new Date(today.toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86400000); return days === 0 ? 'Hoje' : days === 1 ? 'Ontem' : date.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }); }
export function groupLabel(iso: string, by: 'month' | 'day') { const date = new Date(iso); if (by === 'day') return dayLabel(date); const text = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return text[0].toUpperCase() + text.slice(1); }

export function Files({ files, all = files, records = [], projectId, active, by = 'month', showProject = false, mode, folders, empty }: { files: StudioFile[]; all?: StudioFile[]; records?: GenerationRecord[]; projectId?: string; active: boolean; by?: 'month' | 'day' | 'library' | 'none'; showProject?: boolean; mode?: ComposerMode; folders?: string[]; empty: React.ReactNode }) {
  const studio = useStudio(), { actions, preferences: { shape, size } } = studio, [picked, setPicked] = useState<Set<string>>(new Set()), [opened, setOpened] = useState<string | null>(null), [limit, setLimit] = useState(120), [columns, setColumns] = useState(4), box = useRef<HTMLDivElement>(null), anchor = useRef('');
  const width = SIZES[size - 1] ?? 260, height = Math.round(width * .78), shown = files.slice(0, limit), tags = useMemo(() => knownTags(all), [all]);
  const working = records.filter(record => record.status === 'gerando' || record.status === 'erro' && Date.now() - Date.parse(record.createdAt) < 86400000), empties = !files.length && !working.length;
  useEffect(() => { const element = box.current; if (!element) return; const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width) setColumns(Math.max(entry.contentRect.width < 520 ? 2 : 1, Math.round(entry.contentRect.width / (width + 10)))); }); observer.observe(element); return () => observer.disconnect(); }, [width, empties]);
  const selection = files.filter(file => picked.has(keyOf(file)));
  const select = (file: StudioFile, range: boolean) => {
    const id = keyOf(file), next = new Set(picked), from = files.findIndex(item => keyOf(item) === anchor.current), to = files.indexOf(file);
    if (range && from >= 0) for (const item of files.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(keyOf(item)); else if (next.has(id)) next.delete(id); else next.add(id);
    anchor.current = id; setPicked(next);
  };
  const clear = () => setPicked(new Set());
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keys.current = event => {
    const target = event.target as HTMLElement; if (target.closest('input,textarea,select,[contenteditable]') || document.querySelector('[role=dialog],[role=menu],.st-pop')) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && files.length) { event.preventDefault(); setPicked(new Set(files.map(keyOf))); }
    else if (event.key === 'Escape' && picked.size) clear();
    else if (event.key === 'Delete' && selection.length) { actions.trash(selection); clear(); }
  };
  useEffect(() => { if (!active) return; const press = (event: KeyboardEvent) => keys.current(event); window.addEventListener('keydown', press); return () => window.removeEventListener('keydown', press); }, [active]);

  const groups = new Map<string, StudioFile[]>(); for (const file of shown) { const label = by === 'none' ? '' : by === 'library' ? file.library ? LIBRARY_LABELS[file.library] : 'Referências' : groupLabel(file.createdAt, by); groups.set(label, [...groups.get(label) ?? [], file]); }
  if (working.length && !groups.size) groups.set('', []);
  const index = files.findIndex(file => keyOf(file) === opened), current = files[index];
  // Arquivo escolhido na busca: abre assim que a lista dele carregar.
  const { focus, focusOn } = studio;
  useEffect(() => { if (active && focus && files.some(file => keyOf(file) === focus)) { setOpened(focus); focusOn(''); } }, [active, focus, focusOn, files]);
  const step = useCallback((move: 1 | -1) => setOpened(id => { const next = files[files.findIndex(file => keyOf(file) === id) + move]; return next ? keyOf(next) : id; }), [files]);
  const card = (file: StudioFile) => <Card key={keyOf(file) + file.bytes} file={file} selected={picked.has(keyOf(file))} selecting={selection.length > 0} showProject={showProject} mode={mode} tags={tags} height={height} onOpen={() => setOpened(keyOf(file))} onSelect={range => select(file, range)} onDrag={() => picked.has(keyOf(file)) ? selection : [file]} onMenu={event => { if (selection.length < 2 || !picked.has(keyOf(file))) return false; studio.menu(event, `${selection.length} selecionados`, bulkItems, bulk); return true; }}/>;
  /** Mosaico: cada item entra na coluna mais curta, então a ordem de leitura continua por linha. */
  const mosaic = (items: { node: React.ReactNode; tall: number }[]) => { const stacks = Array.from({ length: columns }, () => ({ tall: 0, nodes: [] as React.ReactNode[] })); for (const item of items) { const stack = stacks.reduce((least, next) => next.tall < least.tall - .01 ? next : least); stack.nodes.push(item.node); stack.tall += item.tall; } return <div className="st-mosaic">{stacks.map((stack, column) => <div key={column}>{stack.nodes}</div>)}</div>; };
  const bulkFolders = folders ?? (selection.length && selection.every(file => file.projectId === selection[0].projectId) ? studio.data.projects.find(item => item.id === selection[0].projectId)?.folders : undefined);

  const moves: MenuItem[] = [...(bulkFolders ? folderItems(bulkFolders, '*') : []), { label: 'Para outro projeto', value: 'move', icon: 'folders', separator: !!bulkFolders }, { label: 'Copiar para outro projeto', value: 'copy', icon: 'copy' }], loved = selection.every(file => file.favorite);
  const bulkItems: MenuItem[] = [{ label: 'Status', value: 'status', icon: 'status-none', children: statusItems().map(item => ({ ...item, value: `status:${item.value}` })) }, { label: loved ? 'Tirar dos favoritos' : 'Favoritar', value: 'favorite', icon: 'heart' }, { label: 'Mover', value: 'moves', icon: 'folder', children: moves }, { label: 'Baixar', value: 'download', icon: 'export' }, { label: `Mandar ${selection.length} para a Lixeira`, value: 'trash', icon: 'trash', danger: true, separator: true }];
  const bulk = (value: string) => {
    if (value.startsWith('status:')) return actions.status(selection, value.slice(7) as FileStatus);
    if (value === 'favorite') return actions.favorite(selection, !loved);
    if (value === 'download') return actions.download(selection);
    if (value === 'trash') actions.trash(selection); else if (value === 'move' || value === 'copy') actions.transfer(selection, value === 'copy'); else if (value === 'new-folder') studio.dialog({ type: 'folder', projectId: selection[0].projectId, files: selection }); else actions.move(selection, { folder: value.slice(7) });
    clear();
  };
  return <div className={`st-files ${selection.length ? 'selecting' : ''}`} ref={box}>
    {empties ? <div className="st-empty">{empty}</div> : [...groups].map(([label, items], position) => {
      const chosen = items.length > 0 && items.every(file => picked.has(keyOf(file))), busy = position ? [] : working.map(record => ({ node: <Working key={record.id} record={record} projectId={projectId ?? ''} height={height}/>, tall: 1 }));
      return <section key={label || 'itens'} className="st-group">{label && <h3><button role="checkbox" aria-checked={chosen} onClick={() => { const next = new Set(picked); for (const file of items) if (chosen) next.delete(keyOf(file)); else next.add(keyOf(file)); setPicked(next); }}><i>{chosen && <Icon name="check" size={12}/>}</i>{label}</button></h3>}
        {shape === 'original' ? mosaic([...busy, ...items.map(file => ({ node: card(file), tall: 1 / ratioOf(file) + .28 }))]) : <div className={shape === 'linha' ? 'st-lines' : 'st-grid'} style={{ gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` }}>{busy.map(item => item.node)}{items.map(card)}</div>}</section>; })}
    {files.length > limit && <button className="button st-load" onClick={() => setLimit(limit + 120)}>Mostrar mais {Math.min(120, files.length - limit)}</button>}
    {selection.length > 0 && active && <div className="st-bulk" role="toolbar" aria-label="Ações da seleção"><IconButton icon="close" label="Limpar seleção" onClick={clear}/><strong>{selection.length} {selection.length === 1 ? 'selecionado' : 'selecionados'}</strong>
      <Menu label="Status da seleção" className="st-tool" trigger={<><Icon name="status-none" size={16}/><span>Status</span></>} items={statusItems()} onSelect={value => actions.status(selection, value as FileStatus)}/>
      <Popover label="Tags da seleção" className="st-tool" width={240} trigger={<><Icon name="tag" size={16}/><span>Tags</span></>}>{() => <TagEditor files={selection} known={tags}/>}</Popover>
      <IconButton icon="heart" label={selection.every(file => file.favorite) ? 'Tirar dos favoritos' : 'Favoritar'} onClick={() => actions.favorite(selection, !selection.every(file => file.favorite))}/>
      <Menu label="Mover" className="st-tool" trigger={<><Icon name="folder" size={16}/><span>Mover</span></>} items={moves} onSelect={bulk}/>
      <Menu label="Biblioteca" className="st-tool" trigger={<><Icon name="book" size={16}/><span>Biblioteca</span></>} items={[...LIBRARY_KINDS.map(kind => ({ label: LIBRARY_ONE[kind], value: kind })), { label: 'Tirar da Biblioteca', value: '', separator: true }]} onSelect={value => actions.library(selection, (value || null) as LibraryKind | null)}/>
      <IconButton icon="export" label="Baixar" onClick={() => actions.download(selection)}/><IconButton icon="trash" label="Mandar para a Lixeira" onClick={() => { actions.trash(selection); clear(); }}/></div>}
    {current && active && <Detail file={current} mode={mode} onClose={() => setOpened(null)} onStep={step}/>}
  </div>;
}
