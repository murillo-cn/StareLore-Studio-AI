import { useMemo, useState } from 'react';
import type { FileStatus, GenerationRecord, StudioFile } from '../../../shared/studio';
import { Eye } from '../../components/Brand';
import { Icon } from '../../components/Icon';
import { Menu } from '../../components/ui';
import { modelDisplayName } from '../../../shared/modelCatalog';
import { STATUS, money } from './options';

export type FileActions = {
  open: (file: StudioFile) => void; favorite: (file: StudioFile) => void; status: (file: StudioFile, status: FileStatus) => void;
  recreate: (record: GenerationRecord) => void; reference: (file: StudioFile) => void; animate: (file: StudioFile) => void;
  space: (file: StudioFile) => void; transfer: (file: StudioFile, copy: boolean) => void; rename: (file: StudioFile) => void; trash: (file: StudioFile) => void;
};
export function fileMenu(file: StudioFile) {
  const image = file.kind === 'image';
  return [
    ...(file.generation ? [{ label: 'Recriar', value: 'recreate', icon: 'undo' as const }] : []),
    ...(image ? [{ label: 'Usar como referência', value: 'reference', icon: 'link' as const }, { label: 'Animar', value: 'animate', icon: 'video' as const }] : []),
    ...(file.kind === 'audio' ? [] : [{ label: 'Enviar ao Space', value: 'space', icon: 'grid' as const }]),
    { label: 'Status', value: 'status', icon: 'check' as const, separator: true, children: (Object.keys(STATUS) as FileStatus[]).map(key => ({ label: STATUS[key].label, value: `status:${key}`, selected: file.status === key })) },
    { label: 'Renomear ou mudar de pasta', value: 'rename', icon: 'text' as const }, { label: 'Copiar para outro projeto', value: 'copy', icon: 'copy' as const }, { label: 'Mover para outro projeto', value: 'move', icon: 'folder' as const },
    { label: 'Baixar', value: 'download', icon: 'export' as const }, { label: 'Mandar para a Lixeira', value: 'trash', icon: 'trash' as const, danger: true, separator: true },
  ];
}
export function runAction(file: StudioFile, value: string, actions: FileActions) {
  if (value.startsWith('status:')) return actions.status(file, value.slice(7) as FileStatus);
  if (value === 'recreate') return file.generation && actions.recreate(file.generation);
  if (value === 'reference') return actions.reference(file);
  if (value === 'animate') return actions.animate(file);
  if (value === 'space') return actions.space(file);
  if (value === 'copy' || value === 'move') return actions.transfer(file, value === 'copy');
  if (value === 'rename') return actions.rename(file);
  if (value === 'trash') return actions.trash(file);
  if (value === 'download') { const anchor = document.createElement('a'); anchor.href = `${file.url}?download`; anchor.download = file.name; anchor.click(); }
}

export function Media({ file }: { file: StudioFile }) {
  const [broken, setBroken] = useState(false);
  if (broken || file.kind === 'audio') return <span className="st-placeholder"><Icon name={file.kind === 'audio' ? 'volume' : file.kind} size={26}/>{broken && 'Prévia indisponível'}</span>;
  if (file.kind === 'image') return <img src={file.url} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)}/>;
  return <video src={`${file.url}#t=0.1`} muted loop playsInline preload="metadata" onError={() => setBroken(true)} onMouseEnter={event => void event.currentTarget.play().catch(() => undefined)} onMouseLeave={event => event.currentTarget.pause()}/>;
}

function Card({ file, actions, showProject }: { file: StudioFile; actions: FileActions; showProject: boolean }) {
  const record = file.generation, title = record ? `${record.title} · v${String(record.version).padStart(2, '0')}` : file.name;
  return <article className="st-card">
    <button className="st-card-media" onClick={() => actions.open(file)} aria-label={`Abrir ${title}`}><Media file={file}/>{file.kind === 'video' && <span className="st-play"><Icon name="play" size={13}/></span>}</button>
    <button className={`st-fav ${file.favorite ? 'on' : ''}`} aria-pressed={file.favorite} aria-label="Favorito" onClick={() => actions.favorite(file)}>★</button>
    {record && <button className="st-recreate" onClick={() => actions.recreate(record)}>Recriar</button>}
    <footer>{file.status !== 'none' && <i className="st-dot" style={{ background: STATUS[file.status].color }} title={STATUS[file.status].label}/>}<div><strong title={file.name}>{title}</strong><span>{showProject ? file.projectName : record ? [modelDisplayName(record.model), money(record.cost)].filter(Boolean).join(' · ') : file.category === 'Referencias' ? 'Referência' : 'Importado'}</span></div>
      <Menu label="Ações" className="st-more" align="end" trigger={<Icon name="more" size={16}/>} items={fileMenu(file)} onSelect={value => runAction(file, value, actions)}/></footer>
  </article>;
}

function Working({ record, onCancel, onRetry }: { record: GenerationRecord; onCancel: () => void; onRetry: () => void }) {
  const failed = record.status === 'erro';
  return <article className={`st-card st-working ${failed ? 'failed' : ''}`}><div className="st-card-media">{failed ? <p>{record.error || 'A geração falhou.'}</p> : <><Eye/><p>{record.basePrompt}</p></>}</div>
    <footer><div><strong>{record.title} · v{String(record.version).padStart(2, '0')}</strong><span>{failed ? 'Não gerou' : 'Gerando…'}</span></div><button className="st-link" onClick={failed ? onRetry : onCancel}>{failed ? 'Recriar' : 'Cancelar'}</button></footer></article>;
}

type Kind = 'todos' | 'image' | 'video' | 'audio' | 'ref' | 'fav';
const FILTERS: { id: Kind; label: string }[] = [{ id: 'todos', label: 'Tudo' }, { id: 'image', label: 'Imagens' }, { id: 'video', label: 'Vídeos' }, { id: 'audio', label: 'Áudios' }, { id: 'ref', label: 'Referências' }, { id: 'fav', label: 'Favoritos' }];
const plain = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function Gallery({ files, records = [], actions, only, showProject = false, onCancel, empty }: { files: StudioFile[]; records?: GenerationRecord[]; actions: FileActions; only?: 'image' | 'video' | 'cinema'; showProject?: boolean; onCancel?: (id: string) => void; empty: string }) {
  const [filter, setFilter] = useState<Kind>('todos'), [status, setStatus] = useState<FileStatus | 'all'>('all'), [folder, setFolder] = useState(''), [query, setQuery] = useState(''), [limit, setLimit] = useState(120);
  const folders = useMemo(() => [...new Set(files.map(file => file.folder).filter((value): value is string => !!value))].sort(), [files]);
  const scoped = files.filter(file => !only || (only === 'cinema' ? file.generation?.mode === 'cinema' : file.kind === only && file.category !== 'Referencias'));
  const term = plain(query.trim());
  const visible = scoped.filter(file => (filter === 'todos' || (filter === 'fav' ? file.favorite : filter === 'ref' ? file.category === 'Referencias' : file.kind === filter && file.category !== 'Referencias')) && (status === 'all' || file.status === status) && (!folder || file.folder === folder)
    && (!term || plain([file.name, file.projectName, file.client, file.generation?.title, file.generation?.basePrompt, file.generation?.model].join(' ')).includes(term)));
  // Falhas antigas saem da frente depois de um dia; o registro continua em `.estudio/geracoes`.
  const working = records.filter(record => (record.status === 'gerando' || record.status === 'erro' && Date.now() - Date.parse(record.createdAt) < 86400000) && (!only || (only === 'cinema' ? record.mode === 'cinema' : record.kind === only)));
  return <section className="st-gallery">
    <div className="st-filters">{!only && FILTERS.map(item => <button key={item.id} className={filter === item.id ? 'on' : ''} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}
      <Menu label="Filtrar por status" className="st-filter-menu" trigger={<>{status === 'all' ? 'Status' : STATUS[status].label}<Icon name="chevron-down" size={12}/></>} items={[{ label: 'Todos', value: 'all', selected: status === 'all' }, ...(Object.keys(STATUS) as FileStatus[]).map(key => ({ label: STATUS[key].label, value: key, selected: status === key }))]} onSelect={value => setStatus(value as FileStatus | 'all')}/>
      {folders.length > 0 && <Menu label="Filtrar por pasta" className="st-filter-menu" trigger={<>{folder || 'Pasta'}<Icon name="chevron-down" size={12}/></>} items={[{ label: 'Todas', value: '', selected: !folder }, ...folders.map(name => ({ label: name, value: name, selected: folder === name }))]} onSelect={setFolder}/>}
      <label className="st-search"><Icon name="search" size={14}/><input aria-label="Buscar" placeholder="Buscar nome, prompt ou modelo" value={query} onChange={event => setQuery(event.target.value)}/></label></div>
    {visible.length || working.length ? <div className="st-grid">{working.map(record => <Working key={record.id} record={record} onCancel={() => onCancel?.(record.id)} onRetry={() => actions.recreate(record)}/>)}{visible.slice(0, limit).map(file => <Card key={file.projectId + file.path} file={file} actions={actions} showProject={showProject}/>)}</div>
      : <div className="st-empty"><Icon name="image" size={28}/><p>{files.length && (term || filter !== 'todos' || status !== 'all' || folder) ? 'Nada com esse filtro.' : empty}</p></div>}
    {visible.length > limit && <button className="button st-load" onClick={() => setLimit(limit + 120)}>Mostrar mais {Math.min(120, visible.length - limit)}</button>}
  </section>;
}
