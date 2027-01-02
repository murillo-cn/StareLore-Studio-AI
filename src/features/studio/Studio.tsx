import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Accounts, GenerationRecord, StudioFile, StudioOverview } from '../../../shared/studio';
import { PROVIDER_IDS, modelOn, type CatalogModel, type ModelProvider } from '../../../shared/modelCatalog';
import { nodesOnPage, onPage, pageList } from '../../../shared/pages';
import { lastPage } from '../../lib/spacePage';
import type { Project } from '../../../shared/project';
import { api } from '../../lib/api';
import { loadModelCatalog, type ProviderSettings } from '../../lib/modelCatalog';
import { Eye, Logo } from '../../components/Brand';
import { Icon } from '../../components/Icon';
import { ContextMenu, IconButton, Menu, type MenuItem } from '../../components/ui';
import { Settings, type SettingsTab } from '../settings/Settings';
import { useTheme } from '../../lib/theme';
import { newNode } from '../canvas/seed';
import { placeNode } from '../canvas/layout';
import { draftFrom, loadDraft, localReference, storeDraft, type ComposerMode, type Draft } from './Composer';
import { AccountsButton } from './Accounts';
import { Dialogs } from './Dialogs';
import { Page } from './Pages';
import { Search } from './Search';
import { FolderSettings, GeneralSettings } from './SettingsPanels';
import { Studio as Context, loadPreferences, storePreferences, type DialogState, type FileActions, type Preferences, type StudioContext } from './context';
import { DEFAULT_MODELS, routeFor } from './options';
import { fileAction, message, studio, uploadFile } from './studioApi';
import { PINNED, backIn, closeIn, describe, goIn, isPinned, loadTabs, openIn, storeTabs, toUrl, type Place, type Tab, type TabState } from './tabs';
import '../settings/settings.css';
import './studio.css';

interface Notice { id: string; projectId: string; title: string; failed: boolean }
const LAST = 'starelore-ultimo-projeto';
function beep() { try { const audio = new AudioContext(), tone = audio.createOscillator(), gain = audio.createGain(); tone.frequency.value = 660; gain.gain.setValueAtTime(.08, audio.currentTime); gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + .5); tone.connect(gain).connect(audio.destination); tone.start(); tone.stop(audio.currentTime + .5); tone.onended = () => void audio.close(); } catch { /* Sem som, sem problema. */ } }

export function Studio() {
  const [state, setState] = useState<TabState>(loadTabs), [seen, setSeen] = useState<Set<string>>(() => new Set([state.active])), [data, setData] = useState<StudioOverview | null>(null), [error, setError] = useState(''), [revision, setRevision] = useState(0), [draftRevision, setDraftRevision] = useState(0), [focus, focusOn] = useState('');
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null), [dialog, setDialog] = useState<DialogState | null>(null), [searching, setSearching] = useState(false), [settings, setSettings] = useState<SettingsTab | null>(null), { name: product } = useTheme(), [preferences, setPreferences] = useState<Preferences>(loadPreferences);
  const [models, setModels] = useState<CatalogModel[]>([]), [configured, setConfigured] = useState<Record<ModelProvider, boolean>>({ higgsfield: false, magnific: false, vidlab: false, openrouter: false }), [accounts, setAccounts] = useState<Accounts | null>(null), [provider, using] = useState<ModelProvider>('higgsfield'), [wanted, setWanted] = useState<ModelProvider>(), [watched, setWatched] = useState<string[]>([]), [running, setRunning] = useState(0), [notices, setNotices] = useState<Notice[]>([]), [unread, setUnread] = useState(false), [lastProject, setLastProject] = useState(() => localStorage.getItem(LAST) ?? '');
  const [context, setContext] = useState<{ key: number; x: number; y: number; label: string; items: MenuItem[]; run: (value: string) => void } | null>(null);
  const now = useRef(state); now.current = state;
  const active = state.tabs.find(tab => tab.id === state.active)!;

  // ------------------------------------------------------------------ abas
  const change = useCallback((next: TabState) => {
    const before = now.current; if (next === before) return;
    now.current = next; setState(next); setSeen(current => current.has(next.active) ? current : new Set([...current, next.active])); storeTabs(next);
    const place = next.tabs.find(tab => tab.id === next.active)!.place, url = toUrl(place);
    if (next.active !== before.active || url !== location.pathname + location.search) history.pushState({ tab: next.active, place }, '', url);
  }, []);
  const open = useCallback((place: Place, fresh?: boolean) => change(openIn(now.current, place, fresh)), [change]);
  const go = useCallback((place: Place) => change(goIn(now.current, now.current.active, place)), [change]);
  useEffect(() => {
    const first = now.current.tabs.find(tab => tab.id === now.current.active)!; history.replaceState({ tab: first.id, place: first.place }, '', toUrl(first.place));
    const pop = (event: PopStateEvent) => { const target = event.state as { tab?: string; place?: Place } | null; if (!target?.tab || !target.place || !now.current.tabs.some(tab => tab.id === target.tab)) return; const next = goIn(now.current, target.tab, target.place); now.current = next; setState(next); setSeen(current => new Set([...current, next.active])); storeTabs(next); };
    window.addEventListener('popstate', pop); return () => window.removeEventListener('popstate', pop);
  }, []);
  useEffect(() => { const id = active.place.projectId; if (id) { setLastProject(id); try { localStorage.setItem(LAST, id); } catch { /* Só nesta janela. */ } } }, [active.place.projectId]);
  const frames = useRef(new Map<string, HTMLIFrameElement>()), closing = useRef(new Map<string, number>()), closed = useRef<Place[]>([]);
  const notify = useCallback((text: string, undo?: () => void) => setToast({ text, undo }), []);
  const drop = useCallback((id: string) => { const tab = now.current.tabs.find(item => item.id === id); if (!tab) return; closed.current = [...closed.current.slice(-10), tab.place]; clearTimeout(closing.current.get(id)); closing.current.delete(id); frames.current.delete(id); change(closeIn(now.current, id)); setRevision(value => value + 1); }, [change]);
  const close = useCallback((id: string) => {
    if (isPinned(id)) return; const frame = frames.current.get(id);
    // Space e Motion salvam antes de sair. Se não responderem, um segundo clique fecha assim mesmo.
    if (!frame?.contentWindow || closing.current.has(id)) return drop(id);
    closing.current.set(id, window.setTimeout(() => notify('Esta aba não confirmou que salvou. Clique em fechar de novo para sair assim mesmo.'), 4000));
    frame.contentWindow.postMessage({ type: 'estudio:fechar' }, location.origin);
  }, [drop, notify]);
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.origin !== location.origin) return; const id = [...frames.current].find(([, frame]) => frame.contentWindow === event.source)?.[0], sent = event.data as { type?: string; id?: string; error?: string } | null; if (!id) return;
      if (sent?.type === 'estudio:projeto' && sent.id) { setRevision(value => value + 1); open({ view: 'projeto', projectId: sent.id }); }
      if (sent?.type === 'estudio:salvo' && closing.current.has(id)) { if (!sent.error) return drop(id); clearTimeout(closing.current.get(id)); notify(`${sent.error} Clique em fechar de novo para sair assim mesmo.`); }
    };
    window.addEventListener('message', listen); return () => window.removeEventListener('message', listen);
  }, [open, drop, notify]);
  const menu = useCallback<StudioContext['menu']>((event, label, items, run) => { if ((event.target as HTMLElement).closest('input,textarea') || !items.length) return; event.preventDefault(); event.stopPropagation(); setContext({ key: event.timeStamp, x: event.clientX, y: event.clientY, label, items, run }); }, []);
  const editing = useCallback((spaceId: string) => now.current.tabs.some(tab => tab.place.spaceId === spaceId && (tab.place.view === 'space' || tab.place.view === 'motion')), []);
  const tabMenu = (event: React.MouseEvent, id: string) => { const rest = now.current.tabs.filter(tab => !isPinned(tab.id) && tab.id !== id); menu(event, 'Aba', [{ label: 'Fechar', value: 'close', icon: 'close' }, { label: 'Fechar as outras', value: 'others', icon: 'tiles', disabled: !rest.length }], value => { if (value === 'close') close(id); else for (const tab of rest) close(tab.id); }); };
  // Uma aba nova nasce no último projeto aberto.
  const recent = useRef(''); recent.current = data?.projects.find(item => item.id === lastProject)?.id ?? data?.projects[0]?.id ?? '';
  const blank = useCallback(() => { const id = crypto.randomUUID(); change({ active: id, tabs: [...now.current.tabs, { id, place: { view: 'ferramentas', projectId: recent.current || undefined }, back: [] }] }); }, [change]);

  // ----------------------------------------------------------------- dados
  const loadOverview = useCallback(async () => { try { const next = await studio<StudioOverview>('/overview'); setData(current => JSON.stringify(current) === JSON.stringify(next) ? current : next); setError(''); } catch (cause) { setError(message(cause)); } }, []);
  const reload = useCallback(async () => { await loadOverview(); setRevision(value => value + 1); }, [loadOverview]);
  useEffect(() => { void loadOverview(); }, [loadOverview, state.active]);
  useEffect(() => { const timer = setInterval(() => { if (!document.hidden) void loadOverview(); }, 20000); return () => clearInterval(timer); }, [loadOverview]);
  useEffect(() => { if (settings) return; void api<ProviderSettings>('/settings').then(result => setConfigured(Object.fromEntries(PROVIDER_IDS.map(id => [id, !!result.providers[id]?.configured])) as Record<ModelProvider, boolean>)).catch(() => undefined); void loadModelCatalog('all').then(catalog => setModels(catalog.models)).catch(() => undefined); }, [settings]);
  const loadAccounts = useCallback((fresh = false) => void studio<Accounts>(`/accounts${fresh ? '?fresh' : ''}`).then(setAccounts).catch(() => undefined), []);
  useEffect(() => { if (settings) return; loadAccounts(true); const timer = setInterval(() => { if (!document.hidden) loadAccounts(); }, 120000); return () => clearInterval(timer); }, [settings, loadAccounts]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(null), toast.undo ? 10000 : 6000); return () => clearTimeout(timer); }, [toast]);
  const attempt = useCallback(async (work: () => Promise<unknown>, done?: string) => { try { await work(); await reload(); if (done) notify(done); return true; } catch (cause) { notify(message(cause)); await reload(); return false; } }, [reload, notify]);
  const prefer = useCallback((next: Partial<Preferences>) => setPreferences(current => { const value = { ...current, ...next }; storePreferences(value); return value; }), []);

  // Uma geração é acompanhada aqui, então o aviso chega mesmo com a aba dela fechada.
  const watch = useCallback((id: string) => setWatched(current => current.includes(id) ? current : [...current, id]), []);
  const pending = useRef(new Map<string, Set<string>>()), latest = useRef({ preferences, data }); latest.current = { preferences, data };
  useEffect(() => {
    if (!watched.length) { setRunning(0); return; } let alive = true;
    const check = async () => {
      let total = 0, finished = false; const idle: string[] = [];
      for (const id of watched) try {
        const { generations } = await studio<{ generations: GenerationRecord[] }>(`/projects/${id}/generations`), before = pending.current.get(id) ?? new Set<string>(), still = new Set(generations.filter(item => item.status === 'gerando').map(item => item.id));
        if (!alive) return;
        for (const record of generations) if (before.has(record.id) && !still.has(record.id)) {
          finished = true; if (record.status === 'cancelado') continue; const failed = record.status === 'erro', name = latest.current.data?.projects.find(item => item.id === id)?.name ?? '';
          setNotices(current => [{ id: record.id, projectId: id, title: `${record.title} v${String(record.version).padStart(2, '0')}`, failed }, ...current].slice(0, 12)); setUnread(true);
          if (latest.current.preferences.sound) beep();
          if (latest.current.preferences.notify && !document.hasFocus() && 'Notification' in window && Notification.permission === 'granted') new Notification(failed ? 'Não gerou' : 'Geração pronta', { body: `${record.title} · ${name}`, tag: record.id });
        }
        pending.current.set(id, still); total += still.size; if (!still.size) idle.push(id);
      } catch { /* Tenta de novo na próxima volta. */ }
      if (!alive) return; setRunning(total); if (finished) { void reload(); loadAccounts(true); }
      if (idle.length) setWatched(current => current.filter(id => !idle.includes(id)));
    };
    void check(); const timer = setInterval(() => void check(), 2500); return () => { alive = false; clearInterval(timer); };
  }, [watched, reload, loadAccounts]);

  // ----------------------------------------------------------------- ações
  const compose = useCallback((projectId: string, mode: ComposerMode, draft: Draft) => { storeDraft(projectId, mode, draft); setDraftRevision(value => value + 1); open({ view: 'criar', projectId, mode }); }, [open]);
  const upload = useCallback(async (projectId: string, list: File[], options: { folder?: string; library?: StudioFile['library'] } = {}) => {
    if (!list.length) return; notify(`Importando ${list.length} arquivo(s)…`); let failed = '';
    for (const file of list) try { const saved = await uploadFile(projectId, file, options.library ? 'Referencias' : undefined), placed = options.folder ? await fileAction(saved, 'move', { folder: options.folder }) : saved; if (options.library) await fileAction(placed, 'annotate', { library: options.library }); } catch (cause) { failed = `${file.name}: ${message(cause)}`; }
    await reload(); notify(failed || 'Importado para a pasta do projeto.');
  }, [notify, reload]);
  const each = useCallback(async (files: StudioFile[], work: (file: StudioFile) => Promise<unknown>) => { let failed = ''; for (const file of files) try { await work(file); } catch (cause) { failed = `${file.name}: ${message(cause)}`; } await reload(); if (failed) notify(failed); return !failed; }, [reload, notify]);
  const catalog = useRef(models); catalog.current = models;
  const actions = useMemo<FileActions>(() => {
    const many = (files: StudioFile[], one: string, more: string) => files.length === 1 ? one : `${files.length} ${more}`;
    const withReference = async (file: StudioFile, mode: ComposerMode, only: boolean) => {
      try {
        const url = await localReference(file, file.projectId), base = loadDraft(file.projectId, mode), film = file.kind === 'video', sound = file.kind === 'audio', references = film || sound ? base.references : only ? [url] : [...base.references.filter(item => item !== url), url].slice(0, 8), videos = film ? [...base.videos.filter(item => item !== url), url].slice(0, 10) : base.videos, audios = sound ? [...base.audios.filter(item => item !== url), url].slice(0, 10) : base.audios;
        if (film || sound) return compose(file.projectId, mode, { ...base, kind: 'video', ...(base.kind === 'video' ? {} : { model: DEFAULT_MODELS[mode].video, provider: 'higgsfield' }), videos, audios });
        let model = base.model; const route = routeFor(catalog.current.filter(item => item.kind === base.kind && item.provider === base.provider), model, references.length, videos.length, false, base.kind === 'video' ? audios.length : 0);
        // SOUL Cinema e parecidos só leem texto. Com referência, troca por um modelo que a aceite.
        if (route?.capabilities?.referenceFields?.length === 0) { model = modelOn(catalog.current, base.provider, base.kind, route, references.length)?.model.id ?? base.model; notify('Troquei o modelo: o anterior não aceita imagem de referência.'); }
        compose(file.projectId, mode, { ...base, model, references });
      } catch (cause) { notify(message(cause)); }
    };
    return {
      favorite: (files, on) => void each(files, file => fileAction(file, 'annotate', { favorite: on })),
      status: (files, status) => void each(files, file => fileAction(file, 'annotate', { status })),
      tag: (files, tag, on) => void each(files.filter(file => file.tags.includes(tag) !== on), file => fileAction(file, 'annotate', { tags: on ? [...file.tags, tag] : file.tags.filter(item => item !== tag) })),
      library: (files, library) => void each(files, file => fileAction(file, 'annotate', { library })).then(ok => ok && notify(library ? 'Está na Biblioteca.' : 'Saiu da Biblioteca.')),
      move: (files, to) => { if (!files.length) return; void each(files, file => fileAction(file, 'move', to)).then(ok => ok && notify(`${many(files, 'Movido', 'arquivos movidos')}${to.folder ? ` para ${to.folder}` : ''}.`)); },
      transfer: (files, copy) => setDialog({ type: 'transfer', files, copy }), rename: file => setDialog({ type: 'rename', file }),
      trash: files => { const gone: string[] = []; void each(files, async file => { gone.push((await fileAction<{ id: string }>(file, 'trash')).id); }).then(ok => ok && notify(many(files, 'Foi para a Lixeira.', 'arquivos foram para a Lixeira.'), () => void attempt(async () => { for (const id of gone) await studio('/trash/restore', 'POST', { id }); }, 'Restaurado.'))); },
      download: files => files.forEach((file, index) => setTimeout(() => { const anchor = document.createElement('a'); anchor.href = `${file.url}?download`; anchor.download = file.name; anchor.click(); }, index * 350)),
      recreate: (record, projectId) => { const next = draftFrom(record); compose(projectId, next.mode, next.draft); notify('Tudo preenchido como no original. Ajuste e clique em Gerar.'); },
      reference: (file, mode) => void withReference(file, file.kind !== 'image' ? mode === 'cinema' ? 'cinema' : 'video' : mode ?? 'imagem', false), animate: file => void withReference(file, 'video', true),
      space: (file, spaceId) => void (async () => {
        try {
          const document = await api<Project>(`/projects/${spaceId}`), page = pageList(document).find(item => item.id === lastPage(spaceId))?.id ?? pageList(document)[0].id, here = nodesOnPage(document, page), base = newNode(file.kind === 'video' ? 'video' : 'reference', 120, 120);
          const node = placeNode({ ...base, title: (file.generation?.title ?? file.name).slice(0, 200), media: file.url, ...(file.kind === 'audio' ? { width: 320 } : {}), prompt: file.generation?.basePrompt ?? '', ...(file.generation ? { model: file.generation.model, provider: file.generation.provider } : {}) }, here, here.at(-1)?.id);
          await api(`/projects/${spaceId}`, { method: 'PUT', body: JSON.stringify({ project: { ...document, nodes: [...document.nodes, onPage(document, node, page)] }, expectedRevision: document.revision }) }); await reload(); notify('Enviado ao Space.');
        } catch (cause) { notify(message(cause)); }
      })(),
    };
  }, [each, compose, notify, attempt, reload]);
  const refresh = async () => { try { const next = await studio<StudioOverview & { recovered: number }>('/refresh', 'POST', {}); await reload(); notify(next.recovered ? `Pastas atualizadas. ${next.recovered} resultado(s) pendente(s) recuperado(s).` : 'Pastas atualizadas.'); } catch (cause) { notify(message(cause)); } };

  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keys.current = event => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.code === 'KeyK') { event.preventDefault(); if (!document.querySelector('[role=dialog]')) setSearching(true); return; }
    if (!event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'KeyT') { event.preventDefault(); if (!event.shiftKey) return blank(); const place = closed.current.pop(); if (place) open(place, true); }
    else if (event.code === 'KeyW') { event.preventDefault(); close(state.active); }
    else if (/^Digit[1-9]$/.test(event.code)) { const tab = state.tabs.filter(item => !isPinned(item.id))[Number(event.code.slice(5)) - 1]; if (tab) { event.preventDefault(); change({ ...now.current, active: tab.id }); } }
  };
  useEffect(() => { const press = (event: KeyboardEvent) => keys.current(event); window.addEventListener('keydown', press); return () => window.removeEventListener('keydown', press); }, []);

  const value = useMemo<StudioContext | null>(() => data && { data, models, configured, accounts, using, preferences, prefer, revision, reload, draftRevision, open, go, dialog: setDialog, settings: next => { setWanted(next); setSettings('providers'); }, notify, attempt, menu, editing, focus, focusOn, watch, compose, upload, actions }, [data, models, configured, accounts, preferences, prefer, revision, reload, draftRevision, open, go, notify, attempt, menu, editing, focus, watch, compose, upload, actions]);
  const label = data ? describe(active.place, data, true).title : '';
  useEffect(() => { document.title = label && active.place.view !== 'inicio' ? `${label} · ${product}` : product; }, [label, active.place.view, product]);

  if (error && !data) return <main className="st-offline"><h1>O Estúdio não está respondendo</h1><p>{error}</p><p>Abra pelo arquivo Iniciar e tente de novo.</p><button className="button primary" onClick={() => void loadOverview()}>Tentar de novo</button></main>;
  if (!data || !value) return <main className="st-offline"><Eye size={64}/></main>;
  const opened = state.tabs.filter(tab => !isPinned(tab.id));
  const body = (tab: Tab) => tab.place.view === 'space' || tab.place.view === 'motion' ? <iframe ref={frame => { if (frame) frames.current.set(tab.id, frame); }} title={describe(tab.place, data, true).title} src={`/${tab.place.view}?project=${encodeURIComponent(tab.place.spaceId ?? '')}`} allow="fullscreen; clipboard-read; clipboard-write"/> : <Page place={tab.place} active={tab.id === state.active} lastProject={recent.current} onSearch={() => setSearching(true)}/>;
  return <Context.Provider value={value}><div className="st-app">
    <header className="st-bar"><button className="st-brand" aria-label="Início" onClick={() => open({ view: 'inicio' })}><Logo width={92}/></button>
      <nav className="st-pins" aria-label="Principal">{PINNED.map(item => <IconButton key={item.id} icon={item.icon} label={item.label} active={state.active === item.id} onClick={() => state.active === item.id ? go({ view: item.view }) : change({ ...now.current, active: item.id })}/>)}<IconButton icon="search" label="Buscar (Ctrl K)" onClick={() => setSearching(true)}/></nav>
      <div className="st-nav"><IconButton icon="back" label="Voltar" disabled={!active.back.length} onClick={() => change(backIn(now.current))}/><IconButton icon="refresh" label="Atualizar pastas" onClick={() => void refresh()}/></div>
      <div className="st-strip-tabs" role="tablist" aria-label="Abas abertas">{opened.map(tab => { const info = describe(tab.place, data, preferences.projectInTabs), on = tab.id === state.active; return <div key={tab.id} className={`st-tab ${on ? 'on' : ''}`} onContextMenu={event => tabMenu(event, tab.id)}><button role="tab" aria-selected={on} title={describe(tab.place, data, true).title} ref={element => { if (on) element?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }} onClick={() => change({ ...now.current, active: tab.id })} onAuxClick={event => { if (event.button === 1) { event.preventDefault(); close(tab.id); } }}>{info.icon === 'folder' && info.color ? <i className="st-square" style={{ background: info.color }}/> : <span style={{ color: info.color }}><Icon name={info.icon} size={15}/></span>}<span>{info.title}</span></button><button className="st-tab-close" aria-label={`Fechar ${info.title}`} onClick={() => close(tab.id)}><Icon name="close" size={12}/></button></div>; })}<IconButton icon="plus" label="Nova aba (Alt T)" onClick={blank}/></div>
      <div className="st-bar-end">{running > 0 && <span className="st-running" role="status"><Eye size={24}/>{running}</span>}
        <span className={unread ? 'st-unread' : ''} onClick={() => setUnread(false)}><Menu label="Avisos" className="icon-button" align="end" trigger={<Icon name="bell"/>} items={notices.length ? notices.map(item => ({ label: `${item.failed ? 'Não gerou' : 'Pronto'}: ${item.title}`, value: item.id, icon: item.failed ? 'status-rejected' as const : 'status-approved' as const })) : [{ label: 'Nenhum aviso ainda', value: '', disabled: true }]} onSelect={id => { const item = notices.find(notice => notice.id === id); if (item) open({ view: 'projeto', projectId: item.projectId, section: 'historico' }); }}/></span>
        <AccountsButton accounts={accounts} using={provider} onOpen={() => loadAccounts(true)} onKeys={() => setSettings('providers')} onAssistants={() => setSettings('mcp')}/>
        <Menu label="Menu" className={`icon-button ${!Object.values(configured).some(Boolean) ? 'st-unread' : ''}`} align="end" trigger={<Icon name="settings"/>} items={[{ label: 'Aparência', value: 'appearance', icon: 'sliders' }, { label: 'Chaves de IA', value: 'providers', icon: 'link' }, { label: 'Claude e GPT', value: 'mcp', icon: 'mcp' }, { label: 'Avisos, abas e atalhos', value: 'general', icon: 'bell' }, { label: 'Pasta de trabalho', value: 'folder', icon: 'folder' }, { label: 'Gastos', value: 'costs', icon: 'wallet', separator: true }, { label: `Versão ${data.version}`, value: 'version', disabled: true, separator: true }]} onSelect={item => item === 'costs' ? open({ view: 'gastos' }) : setSettings(item as SettingsTab)}/></div></header>
    <div className="st-pages">{state.tabs.filter(tab => seen.has(tab.id)).map(tab => <div key={tab.id} className={`st-page ${tab.id === state.active ? 'on' : ''}`} inert={tab.id !== state.active}>{body(tab)}</div>)}</div>
    {context && <ContextMenu key={context.key} at={context} label={context.label} items={context.items} onSelect={context.run} onClose={() => setContext(null)}/>}
    {dialog && <Dialogs dialog={dialog} lastProject={recent.current} onClose={() => setDialog(null)}/>}
    {searching && <Search project={recent.current} onClose={() => setSearching(false)}/>}
    <Settings open={settings !== null} onClose={() => { setSettings(null); setWanted(undefined); }} initialTab={settings ?? 'providers'} initialProvider={wanted ?? provider} general={<GeneralSettings/>} folder={<FolderSettings/>}/>
    {toast && <div className="toast" role="status">{toast.text}{toast.undo && <button className="button" onClick={() => { toast.undo?.(); setToast(null); }}>Desfazer</button>}<IconButton icon="close" label="Fechar aviso" onClick={() => setToast(null)}/></div>}
  </div></Context.Provider>;
}
