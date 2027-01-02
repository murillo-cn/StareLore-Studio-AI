import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { NodeKind, TextForm } from '../../../shared/project';
import type { StudioFile } from '../../../shared/studio';
import { groupModels, missingInput, modelSettings, videoDurationChoices, type CatalogModel, type ModelProvider } from '../../../shared/modelCatalog';
import { Icon, type IconName } from '../../components/Icon';
import { ModelLogo } from '../../components/ModelLogo';
import { api } from '../../lib/api';
import { favoriteModels } from '../../lib/favoriteModels';
import { useI18n } from '../../lib/i18n';
import { loadModelCatalog, providerNames } from '../../lib/modelCatalog';
import { NodePrice } from './NodePrice';
import { newNode } from './seed';
import './add-panel.css';

/** O que entra no Space: um bloco vazio, um modelo já escolhido ou um arquivo da Biblioteca. */
export interface AddPick { kind: NodeKind; form?: TextForm; model?: CatalogModel; file?: StudioFile }
type Entry = { id: string; title: string; category: string; icon: IconName; color: string; about: string; pick?: AddPick; providers?: ModelProvider[]; routes?: CatalogModel[] };
const media: Entry[] = [
  { id: 'upload', title: 'Carregar', category: 'Do computador', icon: 'upload', color: '', about: 'Traz imagem, vídeo ou áudio do computador para usar como referência.' },
  { id: 'library', title: 'Recursos', category: 'Deste Space', icon: 'folder', color: '', about: 'Mostra todos os arquivos que já estão neste Space.' },
];
const nodes: Entry[] = [
  { id: 'image', pick: { kind: 'image' }, title: 'Gerar imagem', category: 'Imagem', icon: 'generate-image', color: 'blue', about: 'Cria imagens a partir de texto e de imagens de referência. Começa com o seu modelo padrão.' },
  { id: 'video', pick: { kind: 'video' }, title: 'Gerar vídeo', category: 'Vídeo', icon: 'video', color: 'green', about: 'Cria vídeos a partir de texto, imagem, vídeo ou áudio, conforme o modelo. Começa com o seu modelo padrão.' },
  { id: 'motion', pick: { kind: 'motion' }, title: 'Motion', category: 'Motion', icon: 'motion', color: 'pink', about: 'Textos e gráficos animados, feitos no seu computador. Não gasta créditos.' },
  { id: 'text', pick: { kind: 'text' }, title: 'Texto', category: 'Utilidades', icon: 'text', color: 'purple', about: 'Um pedaço de prompt. Ligue a um ou mais blocos e o texto entra no prompt de todos.' },
  { id: 'list', pick: { kind: 'text', form: 'list' }, title: 'Lista', category: 'Utilidades', icon: 'rows', color: 'purple', about: 'Uma ideia por linha. Ligada a um bloco de gerar, cada linha vira uma geração. O preço total aparece antes.' },
  { id: 'note', pick: { kind: 'text', form: 'note' }, title: 'Anotação', category: 'Utilidades', icon: 'message', color: 'purple', about: 'Um lembrete para você ou para a equipe. Nunca vai para o prompt.' },
  { id: 'title', pick: { kind: 'text', form: 'title' }, title: 'Título', category: 'Utilidades', icon: 'tag', color: 'purple', about: 'Letras grandes para dar nome a uma parte do Space.' },
];
const TABS = ['Todos', 'Imagem', 'Vídeo', 'Motion', 'Utilidades', 'Biblioteca'];
const LIBRARY: Record<string, string> = { personagem: 'Personagem', estilo: 'Estilo', produto: 'Produto', local: 'Local' };
const plain = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const fileIcon = (file: StudioFile): IconName => file.kind === 'video' ? 'video' : file.kind === 'audio' ? 'volume' : 'image';

/** Só modelos que dá para usar agora, com os favoritos na frente. */
function modelEntries(models: CatalogModel[], connected: ModelProvider[], favorites: string[]) {
  const usable = models.filter(model => connected.includes(model.provider));
  return (['image', 'video'] as const).flatMap(kind => groupModels(usable.filter(model => model.kind === kind)))
    .filter(group => group.model.supported !== false)
    .sort((a, b) => Number(favorites.includes(b.key)) - Number(favorites.includes(a.key)) || (a.model.canonicalId || a.model.name).localeCompare(b.model.canonicalId || b.model.name))
    .map(({ key, model, routes }): Entry => ({ id: key, title: model.canonicalId || model.name, category: model.kind === 'video' ? 'Vídeo' : 'Imagem', icon: model.kind === 'video' ? 'video' : 'generate-image', color: '', about: '', pick: { kind: model.kind as NodeKind, model }, providers: [...new Set(routes.map(route => route.provider))], routes: routes.filter(route => route.provider === model.provider && route.supported !== false) }));
}

/** `connecting`: puxando de uma saída (`out`), arquivo e texto não recebem ligação; de uma entrada, podem ser a origem.
 *  Com `at`, abre no ponteiro; sem ele, encostado na barra de ferramentas. */
export function AddPanel({ at, connecting, onAdd, onUpload, onClose, onLibrary }: { at?: { x: number; y: number }; connecting?: 'in' | 'out'; onAdd: (pick: AddPick) => void; onUpload: () => void; onClose: () => void; onLibrary: () => void }) {
  const { t } = useI18n(), [query, setQuery] = useState(''), [filter, setFilter] = useState('Todos'), [active, setActive] = useState(0);
  const panel = useRef<HTMLElement>(null), search = useRef<HTMLInputElement>(null), [place, setPlace] = useState<React.CSSProperties>();
  const [favorites] = useState(favoriteModels), [catalog, setCatalog] = useState<{ models: CatalogModel[]; connected: ModelProvider[] } | null>(null), [files, setFiles] = useState<StudioFile[] | null>(null);
  useEffect(() => {
    let alive = true;
    void loadModelCatalog('all').catch(() => ({ models: [], connected: [] })).then(result => { if (alive) setCatalog(result); });
    void api<{ files: StudioFile[] }>('/studio/files').catch(() => ({ files: [] })).then(result => { if (alive) setFiles(result.files.filter(file => file.library)); });
    return () => { alive = false; };
  }, []);
  const models = useMemo(() => catalog ? modelEntries(catalog.models, catalog.connected, favorites) : [], [catalog, favorites]);
  const library = useMemo(() => (files ?? []).map((file): Entry => ({ id: `${file.projectId}/${file.path}`, title: file.generation?.title ?? file.name.replace(/\.[^.]+$/, ''), category: LIBRARY[file.library!] ?? 'Biblioteca', icon: fileIcon(file), color: '', about: '', pick: { kind: file.kind === 'video' ? 'video' : 'reference', file } })), [files]);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const matches = (entry: Entry) => { const text = plain(`${t(entry.title)} ${t(entry.category)} ${(entry.providers ?? []).map(id => providerNames[id]).join(' ')}`); return words.every(word => text.includes(word)); };
  const all = filter === 'Todos', searching = words.length > 0;
  const fits = (entry: Entry) => !connecting || (connecting === 'in' ? entry.pick?.form !== 'note' && entry.pick?.form !== 'title' && entry.id !== 'library' : entry.category !== 'Utilidades' && !entry.pick?.file && !!entry.pick);
  const sections = [
    { label: 'MÍDIA', list: all ? media : [] },
    { label: 'NÓS', list: nodes.filter(entry => all || entry.category === filter) },
    { label: all && !searching ? 'FAVORITOS' : 'MODELOS', list: all && !searching ? models.filter(entry => favorites.includes(entry.id)).slice(0, 6) : models.filter(entry => all || entry.category === filter) },
    { label: 'BIBLIOTECA', list: filter === 'Biblioteca' || all && searching ? library : [] },
  ].map(section => ({ ...section, list: section.list.filter(entry => fits(entry) && matches(entry)) })).filter(section => section.list.length);
  const shown = sections.flatMap(section => section.list), current = Math.min(active, shown.length - 1), chosen = shown[current] as Entry | undefined;
  const x = at?.x, y = at?.y;
  useLayoutEffect(() => {
    if (x === undefined || y === undefined) return; const element = panel.current!, area = element.parentElement!;
    setPlace({ left: Math.max(8, Math.min(x, area.clientWidth - element.offsetWidth - 8)), top: Math.max(8, Math.min(y, area.clientHeight - element.offsetHeight - 8)) });
  }, [x, y]);
  useEffect(() => search.current?.focus({ preventScroll: true }), []);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => { if (x === undefined) return; const outside = (event: PointerEvent) => { if (!panel.current?.contains(event.target as Node)) close.current(); }; document.addEventListener('pointerdown', outside, true); return () => document.removeEventListener('pointerdown', outside, true); }, [x]);
  const choose = (entry?: Entry) => { if (!entry) return; if (entry.pick) onAdd(entry.pick); else if (entry.id === 'upload') onUpload(); else onLibrary(); };
  const press = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); if (!shown.length) return; const next = (current + (event.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length; setActive(next);
      panel.current?.querySelectorAll('.add-item')[next]?.scrollIntoView({ block: 'nearest' });
    }
    else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); choose(chosen); }
  };
  const row = (entry: Entry) => { const index = shown.indexOf(entry), file = entry.pick?.file, model = entry.pick?.model; return <button key={`${entry.id}`} className={`add-item ${index === current ? 'active' : ''}`} onPointerMove={() => index !== current && setActive(index)} onClick={() => choose(entry)}>
    <span className={`tool-glyph ${entry.color}`}>{model ? <ModelLogo model={model.id} provider={model.provider}/> : file?.kind === 'image' ? <img src={file.url} alt="" loading="lazy"/> : <Icon name={entry.icon} size={20}/>}</span>
    <span><strong>{file ? entry.title : t(entry.title)}</strong><small>{t(entry.category)}{model ? ` · ${entry.providers!.map(id => providerNames[id]).join(', ')}` : file ? ` · ${file.projectName}` : ''}</small></span>{model && favorites.includes(entry.id) && <Icon name="heart" size={13}/>}</button>; };
  const empty = filter === 'Biblioteca' && !searching ? files ? 'Guarde personagens, estilos, produtos e locais na Biblioteca do Estúdio e eles aparecem aqui.' : 'Carregando…' : 'Nada com esse nome.';
  return <aside ref={panel} className={`add-panel ${at ? 'at-pointer' : ''}`} style={at ? place ?? { left: at.x, top: at.y } : undefined} aria-label={t('Adicionar nó')} onKeyDown={press} onContextMenu={event => event.preventDefault()}>
    <div className="panel-search"><Icon name="search" size={18}/><input ref={search} placeholder={t('Pesquisar')} aria-label={t('Pesquisar ferramentas')} value={query} onChange={event => { setQuery(event.target.value); setActive(0); }}/><button className="icon-button" aria-label={t('Fechar ferramentas')} onClick={onClose}><Icon name="close" size={16}/></button></div>
    <div className="add-categories">{TABS.map(tab => <button key={tab} className={filter === tab ? 'active' : ''} aria-pressed={filter === tab} onClick={() => { setFilter(tab); setActive(0); }}>{t(tab)}</button>)}</div>
    <div className="add-columns">
      <div className="add-panel-body">{sections.map(section => <section key={section.label}><span className="section-label">{t(section.label)}</span>{section.list.map(row)}</section>)}
        {!catalog && (filter === 'Imagem' || filter === 'Vídeo') && <p className="add-empty">{t('Carregando seus modelos…')}</p>}
        {catalog && !catalog.connected.length && (filter === 'Imagem' || filter === 'Vídeo') && <p className="add-empty">{t('Conecte uma API em Configurações para ver os modelos aqui.')}</p>}
        {!shown.length && <p className="add-empty">{t(empty)}</p>}</div>
      {chosen && <AddInfo key={chosen.id} entry={chosen}/>}
    </div>
    <footer><span><kbd>N</kbd>{t('Abrir')}</span><span><kbd>↑↓</kbd>{t('Navegar')}</span><span><kbd>⏎</kbd>{t('Inserir')}</span></footer>
  </aside>;
}

/** Ao lado da lista: o que é, o que aceita e quanto custa. */
function AddInfo({ entry }: { entry: Entry }) {
  const { t } = useI18n(), model = entry.pick?.model, file = entry.pick?.file;
  if (file) return <div className="add-info">{file.kind === 'image' ? <img src={file.url} alt=""/> : file.kind === 'video' ? <video src={`${file.url}#t=0.1`} muted preload="metadata"/> : <span className="add-info-icon"><Icon name="volume" size={30}/></span>}<strong>{entry.title}</strong><p>{t('Entra no Space como referência, pronto para ligar a um bloco.')}</p></div>;
  if (!model) return <div className="add-info"><span className={`add-info-icon tool-glyph ${entry.color}`}><Icon name={entry.icon} size={30}/></span><strong>{t(entry.title)}</strong><p>{t(entry.about)}</p></div>;
  const caps = model.capabilities, settings = modelSettings(model, newNode(model.kind as NodeKind, 0, 0)), durations = videoDurationChoices(model), missing = missingInput(model, 0, 0);
  // O mesmo modelo pode ter uma rota por tipo de entrada, e o envio escolhe a certa: vale o que qualquer uma aceita.
  const any = (suits: (caps: CatalogModel['capabilities']) => boolean) => (entry.routes ?? [model]).some(route => suits(route.capabilities));
  const takes = [any(item => item?.referenceFields?.length !== 0) && t('imagem'), any(item => !!item?.videoReferences) && t('vídeo'), any(item => !!item?.audioReferences) && t('áudio')].filter(Boolean).join(', ');
  const needs = missing === 'video' ? 'Parte de um vídeo' : missing === 'audio' ? 'Parte de um áudio' : missing ? 'Parte de uma imagem' : '';
  return <div className="add-info"><span className="add-info-icon"><ModelLogo model={model.id} provider={model.provider}/></span><strong>{entry.title}</strong>
    <dl>
      <div><dt>{t('Provedor')}</dt><dd>{providerNames[model.provider]}</dd></div>
      <div><dt>{t('Referência')}</dt><dd>{takes || t('só texto')}</dd></div>
      {!!caps?.resolutions?.length && <div><dt>{t('Qualidade')}</dt><dd>{caps.resolutions.join(', ')}</dd></div>}
      {durations.length > 0 && <div><dt>{t('Duração')}</dt><dd>{durations.length > 1 ? `${durations[0]}–${durations.at(-1)}s` : `${durations[0]}s`}</dd></div>}
      {model.kind === 'video' && <div><dt>{t('Som')}</dt><dd>{t(caps?.audio ? 'Sim' : 'Não')}</dd></div>}
      <div><dt>{t('Preço')}</dt><dd>{needs ? t(needs) : <NodePrice node={{ ...newNode(model.kind as NodeKind, 0, 0), model: model.id, provider: model.provider }} model={model} settings={{ ...settings, count: 1 }} media={[]} prompt=""/>}</dd></div>
    </dl>
    {!needs && <p>{[settings.duration && model.kind === 'video' ? `${settings.duration}s` : '', caps?.resolutions?.length ? settings.resolution : ''].filter(Boolean).join(' · ')}{caps?.resolutions?.length || settings.duration ? `. ${t('O preço muda com as opções do bloco.')}` : ''}</p>}
  </div>;
}
