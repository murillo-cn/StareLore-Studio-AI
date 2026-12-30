import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FileStatus, GenerationRecord, StudioFile, StudioOverview, StudioProject } from '../../../shared/studio';
import { NAMING_TOKENS, NO_CLIENT } from '../../../shared/studio';
import type { CatalogModel } from '../../../shared/modelCatalog';
import type { Project } from '../../../shared/project';
import { api } from '../../lib/api';
import { loadModelCatalog, type ProviderSettings } from '../../lib/modelCatalog';
import { Eye, Logo } from '../../components/Brand';
import { Icon, type IconName } from '../../components/Icon';
import { IconButton, Menu, Modal } from '../../components/ui';
import { Settings } from '../settings/Settings';
import { newNode } from '../canvas/seed';
import { placeNode } from '../canvas/layout';
import { Composer, draftFrom, loadDraft, localReference, storeDraft, type ComposerMode, type Draft } from './Composer';
import { Costs } from './Costs';
import { Detail } from './Detail';
import { Gallery, type FileActions } from './Gallery';
import { money, routeFor } from './options';
import { fileAction, message, studio, uploadFile } from './studioApi';
import '../settings/settings.css';
import './studio.css';

type Tab = 'galeria' | ComposerMode | 'custos';
const TABS: { id: Tab; label: string; icon: IconName }[] = [{ id: 'galeria', label: 'Galeria', icon: 'grid' }, { id: 'imagem', label: 'Imagem', icon: 'image' }, { id: 'video', label: 'Vídeo', icon: 'video' }, { id: 'cinema', label: 'Cinema', icon: 'clapper' }];
const isTab = (value: string | null): value is Tab => ['galeria', 'imagem', 'video', 'cinema', 'custos'].includes(value ?? '');
const readUrl = () => { const query = new URLSearchParams(location.search), tab = query.get('aba'); return { projectId: query.get('projeto') ?? '', tab: isTab(tab) ? tab : 'galeria' as Tab }; };
type Dialog = { type: 'project'; client?: string } | { type: 'client' } | { type: 'edit'; project: StudioProject } | { type: 'delete'; project: StudioProject } | { type: 'space' } | { type: 'transfer'; file: StudioFile; copy: boolean } | { type: 'rename'; file: StudioFile } | { type: 'workspace' };

export function Studio() {
  const [place, setPlace] = useState(readUrl), [data, setData] = useState<StudioOverview | null>(null), [files, setFiles] = useState<StudioFile[]>([]), [records, setRecords] = useState<GenerationRecord[]>([]);
  const [loadedFor, setLoadedFor] = useState(''), [error, setError] = useState(''), [toast, setToast] = useState(''), [dialog, setDialog] = useState<Dialog | null>(null), [openFile, setOpenFile] = useState<string | null>(null), [settings, setSettings] = useState(false), [refreshing, setRefreshing] = useState(false), [search, setSearch] = useState('');
  const [models, setModels] = useState<CatalogModel[]>([]), [configured, setConfigured] = useState({ higgsfield: false, openrouter: false }), [draft, setDraftState] = useState<Draft | null>(null), [dropping, setDropping] = useState(false);
  const project = data?.projects.find(item => item.id === place.projectId || item.spaces.some(space => space.id === place.projectId)), projectId = project?.id ?? '', tab = place.tab;
  const mode = tab === 'imagem' || tab === 'video' || tab === 'cinema' ? tab : null;

  const go = useCallback((id: string, next: Tab = 'galeria') => { const query = new URLSearchParams(); if (id) query.set('projeto', id); if (next !== 'galeria') query.set('aba', next); history.pushState(null, '', `/${query.size ? `?${query}` : ''}`); setPlace({ projectId: id, tab: next }); setOpenFile(null); }, []);
  useEffect(() => { const pop = () => { setPlace(readUrl()); setOpenFile(null); }; window.addEventListener('popstate', pop); return () => window.removeEventListener('popstate', pop); }, []);
  const loadOverview = useCallback(async () => { try { setData(await studio<StudioOverview>('/overview')); setError(''); } catch (cause) { setError(message(cause)); } }, []);
  const current = useRef(projectId); current.current = projectId;
  const loadFiles = useCallback(async () => {
    const id = current.current;
    const [next, generations] = await Promise.all([studio<{ files: StudioFile[] }>(id ? `/projects/${id}/files` : '/files'), id ? studio<{ generations: GenerationRecord[] }>(`/projects/${id}/generations`) : Promise.resolve({ generations: [] })]);
    if (current.current !== id) return; setFiles(next.files); setRecords(generations.generations); setLoadedFor(id || 'todos');
  }, []);
  useEffect(() => { void loadOverview(); }, [loadOverview]);
  useEffect(() => { void loadFiles().catch(cause => setToast(message(cause))); }, [projectId, loadFiles]);
  useEffect(() => { if (settings) return; void api<ProviderSettings>('/settings').then(result => setConfigured({ higgsfield: result.providers.higgsfield.configured, openrouter: result.providers.openrouter.configured })).catch(() => undefined); void loadModelCatalog('all').then(catalog => setModels(catalog.models)).catch(() => undefined); }, [settings]);
  const running = records.some(record => record.status === 'gerando'), wasRunning = useRef(false);
  useEffect(() => { if (wasRunning.current && !running) void loadOverview(); wasRunning.current = running; }, [running, loadOverview]);
  // Rápido enquanto gera; devagar no resto, para pegar o que o Claude ou o Explorer mudaram.
  useEffect(() => { const timer = setInterval(() => { if (!document.hidden) void loadFiles().catch(() => undefined); }, running ? 2500 : 15000); return () => clearInterval(timer); }, [running, loadFiles]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 6000); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => { document.title = project ? `${project.name} · StareLore Studio` : 'StareLore Studio'; }, [project]);
  useEffect(() => { setDraftState(projectId && mode ? loadDraft(projectId, mode) : null); }, [projectId, mode]);
  const setDraft = (next: Draft) => { setDraftState(next); if (projectId && mode) storeDraft(projectId, mode, next); };

  const reload = async () => { await Promise.all([loadOverview(), loadFiles()]); };
  const attempt = async (work: () => Promise<unknown>, done?: string) => { try { await work(); await reload(); if (done) setToast(done); return true; } catch (cause) { setToast(message(cause)); return false; } };
  const refresh = async () => { setRefreshing(true); try { const next = await studio<StudioOverview & { recovered: number }>('/refresh', 'POST', {}); setData(next); await loadFiles(); setToast(next.recovered ? `Pastas atualizadas. ${next.recovered} resultado(s) pendente(s) recuperado(s).` : 'Pastas atualizadas.'); } catch (cause) { setToast(message(cause)); } finally { setRefreshing(false); } };
  /** Abre um modo com o rascunho já preenchido. */
  const compose = (target: string, next: ComposerMode, value: Draft) => { storeDraft(target, next, value); if (target === projectId && next === mode) setDraftState(value); go(target, next); };
  const withReference = async (file: StudioFile, animate: boolean) => {
    const target = projectId || file.projectId, next: ComposerMode = animate ? 'video' : mode ?? 'imagem';
    try {
      const url = await localReference(file, target), base = loadDraft(target, next), references = animate ? [url] : [...base.references.filter(item => item !== url), url].slice(0, 8);
      let model = base.model; const route = routeFor(models.filter(item => item.kind === base.kind), model, references.length);
      // SOUL Cinema e parecidos só leem texto. Com referência, troca por um modelo que a aceite.
      if (route?.capabilities?.referenceFields?.length === 0) { model = base.kind === 'image' ? 'xai/grok-imagine-image-2.0' : 'bytedance/seedance-2.5/text-to-video'; setToast('Troquei o modelo: o anterior não aceita imagem de referência.'); }
      compose(target, next, { ...base, model, provider: model === base.model ? base.provider : 'higgsfield', references });
    } catch (cause) { setToast(message(cause)); }
  };
  const toSpace = async (file: StudioFile, spaceId: string) => {
    try {
      const document = await api<Project>(`/projects/${spaceId}`), base = newNode(file.kind === 'video' ? 'video' : 'reference', 120, 120);
      const node = placeNode({ ...base, title: (file.generation?.title ?? file.name).slice(0, 200), media: file.url, prompt: file.generation?.basePrompt ?? '', ...(file.generation ? { model: file.generation.model, provider: file.generation.provider } : {}) }, document.nodes, document.nodes.at(-1)?.id);
      await api(`/projects/${spaceId}`, { method: 'PUT', body: JSON.stringify({ project: { ...document, nodes: [...document.nodes, node] }, expectedRevision: document.revision }) }); setToast('Enviado ao Space.');
    } catch (cause) { setToast(message(cause)); }
  };
  const actions: FileActions = {
    open: file => setOpenFile(file.projectId + file.path),
    favorite: file => void attempt(() => fileAction(file, 'annotate', { favorite: !file.favorite })),
    status: (file, status: FileStatus) => void attempt(() => fileAction(file, 'annotate', { status })),
    recreate: record => { const owner = projectId || files.find(file => file.generation?.id === record.id)?.projectId; if (!owner) return; const next = draftFrom(record); compose(owner, next.mode, next.draft); setToast('Tudo preenchido como no original. Ajuste e clique em Gerar.'); },
    reference: file => void withReference(file, false), animate: file => void withReference(file, true),
    space: file => void toSpace(file, file.projectId), transfer: (file, copy) => setDialog({ type: 'transfer', file, copy }), rename: file => setDialog({ type: 'rename', file }),
    trash: file => { setOpenFile(null); void attempt(() => fileAction(file, 'trash'), 'Foi para a pasta Lixeira.'); },
  };
  const importFiles = async (list: File[]) => { if (!projectId || !list.length) return; setToast(`Importando ${list.length} arquivo(s)…`); let failed = ''; for (const file of list) try { await uploadFile(projectId, file); } catch (cause) { failed = `${file.name}: ${message(cause)}`; } await reload(); setToast(failed || 'Importado para a pasta do projeto.'); };
  const input = useRef<HTMLInputElement>(null);
  const clients = useMemo(() => { const term = search.toLowerCase(); return (data?.clients ?? []).map(name => ({ name, projects: (data?.projects ?? []).filter(item => item.client === name && (!term || `${name} ${item.name}`.toLowerCase().includes(term))) })).filter(client => !term || client.projects.length); }, [data, search]);
  const shownIndex = files.findIndex(file => file.projectId + file.path === openFile), shown = files[shownIndex];
  const step = useCallback((by: 1 | -1) => setOpenFile(id => { const index = files.findIndex(file => file.projectId + file.path === id), next = files[index + by]; return next ? next.projectId + next.path : id; }), [files]);
  const loaded = loadedFor === (projectId || 'todos');

  if (error && !data) return <main className="st-offline"><h1>O Estúdio não está respondendo</h1><p>{error}</p><p>Abra pelo arquivo Iniciar e tente de novo.</p><button className="button primary" onClick={() => void loadOverview()}>Tentar de novo</button></main>;
  if (!data) return <main className="st-offline"><Eye size={64}/></main>;
  return <div className="st-app">
    <aside className="st-side">
      <button className="st-brand" onClick={() => go('')}><Logo width={138}/><span>Studio</span></button>
      <label className="st-search"><Icon name="search" size={14}/><input aria-label="Buscar projeto" placeholder="Buscar projeto" value={search} onChange={event => setSearch(event.target.value)}/></label>
      <nav aria-label="Projetos"><button className={`st-row ${!projectId && tab !== 'custos' ? 'on' : ''}`} onClick={() => go('')}><Icon name="grid" size={15}/>Todos os projetos</button><button className={`st-row ${!projectId && tab === 'custos' ? 'on' : ''}`} onClick={() => go('', 'custos')}><Icon name="wallet" size={15}/>Gastos</button>
        <div className="st-side-title">Clientes<IconButton icon="plus" label="Novo cliente" onClick={() => setDialog({ type: 'client' })}/></div>
        {clients.map(client => <details key={client.name} open><summary><Icon name="folder" size={14}/><span>{client.name}</span><button aria-label={`Novo projeto em ${client.name}`} onClick={event => { event.preventDefault(); setDialog({ type: 'project', client: client.name }); }}><Icon name="plus" size={13}/></button></summary>{client.projects.map(item => <button key={item.id} className={`st-row sub ${item.id === projectId ? 'on' : ''}`} aria-current={item.id === projectId ? 'page' : undefined} onClick={() => go(item.id, tab === 'custos' ? 'galeria' : tab)}>{item.name}</button>)}</details>)}</nav>
      <footer><button className="st-row" onClick={() => setSettings(true)}><Icon name="settings" size={15}/>Chaves e Claude{!configured.higgsfield && !configured.openrouter && <i className="st-dot" style={{ background: '#FACC15' }}/>}</button><button className="st-row" onClick={() => setDialog({ type: 'workspace' })} title={data.workspace}><Icon name="folder" size={15}/>Pasta de trabalho</button><small>versão {data.version}</small></footer>
    </aside>
    <main className="st-main" onDragOver={event => { if (project && event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDropping(true); } }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false); }} onDropCapture={() => setDropping(false)} onDrop={event => { if (!project) return; event.preventDefault(); void importFiles([...event.dataTransfer.files]); }}>
      <header className="st-top"><div className="st-title">{project ? <><small>{project.client}</small><h1 className="brand-title">{project.name}</h1></> : <h1 className="brand-title">{tab === 'custos' ? 'Gastos' : 'Projetos'}</h1>}</div>
        {project && <nav className="st-tabs" aria-label="Modos">{TABS.map(item => <button key={item.id} className={tab === item.id ? 'on' : ''} aria-current={tab === item.id ? 'page' : undefined} onClick={() => go(projectId, item.id)}><Icon name={item.icon} size={15}/>{item.label}</button>)}
          {project.spaces.length > 1 ? <Menu label="Abrir Space" className="st-tab-menu" trigger={<><Icon name="layers" size={15}/>Space<Icon name="chevron-down" size={11}/></>} items={[...project.spaces.map(space => ({ label: space.name, value: space.id })), { label: 'Novo Space', value: '+', icon: 'plus' as const, separator: true }]} onSelect={value => value === '+' ? setDialog({ type: 'space' }) : location.assign(`/space?project=${value}`)}/> : <a href={`/space?project=${projectId}`}><Icon name="layers" size={15}/>Space</a>}
          <a href={`/motion?project=${projectId}`}><Icon name="motion" size={15}/>Motion</a><button className={tab === 'custos' ? 'on' : ''} onClick={() => go(projectId, 'custos')}>Gastos</button></nav>}
        <div className="st-top-actions">{project ? <><button className="button" onClick={() => input.current?.click()}><Icon name="upload" size={15}/>Importar</button><IconButton icon="refresh" label="Atualizar pastas" disabled={refreshing} onClick={() => void refresh()}/><Menu label="Ações do projeto" className="icon-button" align="end" trigger={<Icon name="more"/>} items={[{ label: 'Abrir pasta no computador', value: 'folder', icon: 'folder' }, { label: 'Novo Space', value: 'space', icon: 'layers' }, { label: 'Nome, cliente e arquivos', value: 'edit', icon: 'sliders' }, { label: 'Mandar para a Lixeira', value: 'delete', icon: 'trash', danger: true, separator: true }]} onSelect={value => value === 'folder' ? void studio('/open-folder', 'POST', { projectId }).catch(cause => setToast(message(cause))) : value === 'space' ? setDialog({ type: 'space' }) : setDialog({ type: value as 'edit' | 'delete', project })}/></> : <><IconButton icon="refresh" label="Atualizar pastas" disabled={refreshing} onClick={() => void refresh()}/><button className="button primary" onClick={() => setDialog({ type: 'project' })}><Icon name="plus" size={15}/>Novo projeto</button></>}</div></header>
      <div className={`st-scroll ${mode ? 'with-composer' : ''}`}>
        {tab === 'custos' ? <Costs key={projectId} projectId={projectId || undefined}/> : project ? loaded && <Gallery key={projectId + tab} files={files} records={records} actions={actions} only={mode === 'imagem' ? 'image' : mode === 'video' ? 'video' : mode === 'cinema' ? 'cinema' : undefined} onCancel={id => void attempt(() => api(`/jobs/${id}`, { method: 'DELETE' }), 'Cancelado aqui. Confira a cobrança no painel do provedor.')} empty={mode ? 'O que você gerar aparece aqui e na pasta do projeto.' : 'Projeto vazio. Gere algo ou arraste arquivos para cá.'}/>
          : <>{place.projectId && <p className="inline-error">Esse projeto não está mais na pasta de trabalho.</p>}{data.projects.length ? <div className="st-projects">{data.projects.map(item => <button key={item.id} className="st-project" onClick={() => go(item.id)}><span className="st-cover">{item.cover ? item.cover.kind === 'image' ? <img src={item.cover.url} alt="" loading="lazy"/> : <video src={`${item.cover.url}#t=0.1`} muted preload="metadata"/> : <Icon name="folder" size={28}/>}</span><strong>{item.name}</strong><span>{item.client}</span><span>{[item.images && `${item.images} img`, item.videos && `${item.videos} víd`, money(item)].filter(Boolean).join(' · ') || 'vazio'}</span></button>)}</div>
            : <div className="st-welcome"><img src="/arte/generos/epic.jpg" alt=""/><h2 className="brand-title">Crie o primeiro projeto</h2><p>Cada projeto é uma pasta no seu computador, com Imagens, Videos, Audios e Referencias.</p><button className="button primary" onClick={() => setDialog({ type: 'project' })}>Novo projeto</button></div>}
            {files.length > 0 && loaded && <><h2 className="st-section brand-title">Tudo que foi gerado</h2><Gallery files={files} actions={actions} showProject empty=""/></>}</>}
      </div>
      {project && mode && draft && <Composer key={projectId + mode} projectId={projectId} mode={mode} models={models} configured={configured} draft={draft} onDraft={setDraft} onStarted={() => void loadFiles().catch(() => undefined)} onConnect={() => setSettings(true)} notify={setToast}/>}
      {dropping && project && <div className="st-drop">Solte para importar em {project.name}</div>}
    </main>
    <input ref={input} type="file" accept="image/*,video/mp4,video/webm,video/quicktime,audio/*" multiple hidden onChange={event => { void importFiles([...event.target.files ?? []]); event.target.value = ''; }}/>
    {shown && <Detail file={shown} actions={actions} onClose={() => setOpenFile(null)} onStep={step} notify={setToast}/>}
    {dialog && <Dialogs dialog={dialog} data={data} projectId={projectId} onClose={() => setDialog(null)} onDone={async (text, next) => { setDialog(null); await reload(); if (next !== undefined) go(next, next === projectId ? tab : 'galeria'); setToast(text); }}/>}
    <Settings open={settings} onClose={() => setSettings(false)} initialTab="providers" initialProvider="higgsfield"/>
    {toast && <div className="toast" role="status">{toast}<IconButton icon="close" label="Fechar aviso" onClick={() => setToast('')}/></div>}
  </div>;
}

function Dialogs({ dialog, data, projectId, onClose, onDone }: { dialog: Dialog; data: StudioOverview; projectId: string; onClose: () => void; onDone: (text: string, go?: string) => Promise<void> }) {
  const editing = dialog.type === 'edit' ? dialog.project : undefined, renaming = dialog.type === 'rename' ? dialog.file : undefined;
  const [name, setName] = useState(editing?.name ?? renaming?.name.replace(/\.[^.]+$/, '') ?? (dialog.type === 'workspace' ? data.workspace : '')), [client, setClient] = useState(editing?.client ?? (dialog.type === 'project' ? dialog.client ?? '' : '')), [extra, setExtra] = useState(editing?.naming ?? renaming?.folder ?? ''), [target, setTarget] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const submit = async () => {
    setBusy(true); setError('');
    try {
      if (dialog.type === 'client') { await studio('/clients', 'POST', { name }); await onDone('Cliente criado.'); }
      else if (dialog.type === 'project') { const created = await studio<StudioProject>('/projects', 'POST', { name, client: client || NO_CLIENT }); await onDone(`Pasta criada em ${created.client}.`, created.id); }
      else if (dialog.type === 'edit') { await studio(`/projects/${dialog.project.id}`, 'PATCH', { name, client: client || NO_CLIENT, naming: extra }); await onDone('Projeto atualizado.'); }
      else if (dialog.type === 'delete') { await studio(`/projects/${dialog.project.id}`, 'DELETE'); await onDone('O projeto foi para a pasta Lixeira.', ''); }
      else if (dialog.type === 'space') { const space = await studio<{ id: string }>(`/projects/${projectId}/spaces`, 'POST', { name }); location.assign(`/space?project=${space.id}`); }
      else if (dialog.type === 'rename') { await fileAction(dialog.file, 'move', { name, folder: extra }); await onDone('Arquivo renomeado.'); }
      else if (dialog.type === 'transfer') { await fileAction(dialog.file, dialog.copy ? 'copy' : 'move', { projectId: target }); await onDone(dialog.copy ? 'Copiado.' : 'Movido.'); }
      else { const result = await studio<{ restart: boolean }>('/workspace', 'PUT', { path: name }); await onDone(result.restart ? 'Pasta salva. Feche e abra o Estúdio para usar.' : 'Já é a pasta em uso.'); }
    } catch (cause) { setError(message(cause)); setBusy(false); }
  };
  const titles = { project: 'Novo projeto', client: 'Novo cliente', edit: 'Projeto', delete: 'Mandar para a Lixeira?', space: 'Novo Space', rename: 'Arquivo', transfer: dialog.type === 'transfer' && dialog.copy ? 'Copiar para' : 'Mover para', workspace: 'Pasta de trabalho' };
  const clientField = <label>Cliente ou categoria<input className="text-input" list="st-clientes" placeholder={NO_CLIENT} maxLength={80} value={client} onChange={event => setClient(event.target.value)}/><datalist id="st-clientes">{data.clients.map(item => <option key={item} value={item}/>)}</datalist></label>;
  return <Modal open onOpenChange={open => !open && onClose()} title={titles[dialog.type]}><form className="form-stack" onSubmit={event => { event.preventDefault(); void submit(); }}>
    {dialog.type === 'delete' ? <p className="muted st-note">A pasta inteira de “{dialog.project.name}” vai para Lixeira, dentro da pasta de trabalho. Nada é apagado de vez.</p>
      : dialog.type === 'transfer' ? <label>Projeto<select className="text-input" value={target} onChange={event => setTarget(event.target.value)}><option value="">Escolha</option>{data.projects.filter(item => item.id !== dialog.file.projectId).map(item => <option key={item.id} value={item.id}>{item.client} › {item.name}</option>)}</select></label>
      : <label>{dialog.type === 'workspace' ? 'Caminho completo' : 'Nome'}<input className="text-input" autoFocus required maxLength={dialog.type === 'workspace' ? 1000 : 80} value={name} onChange={event => setName(event.target.value)}/></label>}
    {dialog.type === 'workspace' && <p className="muted st-note">Pode ser uma pasta do Google Drive para computador. Os projetos atuais não são movidos: copie a pasta antes, se quiser levar tudo. Suas chaves ficam fora dela.</p>}
    {(dialog.type === 'project' || dialog.type === 'edit') && clientField}
    {dialog.type === 'edit' && <label>Nome dos arquivos gerados<input className="text-input" required maxLength={200} value={extra} onChange={event => setExtra(event.target.value)}/><span className="muted">Campos: {NAMING_TOKENS.map(token => `{${token}}`).join(' ')}</span></label>}
    {dialog.type === 'rename' && <label>Subpasta (opcional)<input className="text-input" maxLength={120} value={extra} onChange={event => setExtra(event.target.value)}/></label>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    <button className="button primary" disabled={busy || dialog.type === 'transfer' && !target}>{busy ? 'Aguarde…' : dialog.type === 'delete' ? 'Mandar para a Lixeira' : dialog.type === 'project' || dialog.type === 'client' || dialog.type === 'space' ? 'Criar' : dialog.type === 'transfer' ? dialog.copy ? 'Copiar' : 'Mover' : 'Salvar'}</button>
  </form></Modal>;
}
