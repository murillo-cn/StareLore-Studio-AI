import {ProjectLoading} from './components/ProjectLoading';
import {ProjectErrorState} from './components/ProjectErrorState';
import {GuidedTour,type TourStepId} from './components/GuidedTour';
import {GuidedTourMode} from './components/guided-tour-context';
import {emptyTourExamples, isTourGenerator, prepareTourExamples, type TourExamples} from './components/tourExamples';
import { useI18n } from './lib/i18n';
import { LanguageSelector } from './components/LanguageSelector';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasNode, NodeKind, Project, ReviewStatus, SpacePage } from '../shared/project';
import { duplicateNodes, FIRST_PAGE, groupNodes, moveToPage, nodesOnPage, onPage, pageOf, removeNodes, removePage, setPages, ungroupNodes } from '../shared/pages';
import { align, arrange, freeShift, moveUnits, readingOrder, withFrames, type Align, type Arrange, type Box } from './features/canvas/arrange';
import { MAX_LINES, expandLists, hasPrompt, linesIn, promptOf, sourcesOf } from '../shared/prompt';
import type { AddPick } from './features/canvas/AddPanel';
import { SpaceCosts } from './features/canvas/SpaceCosts';
import { RunDialog } from './features/canvas/RunDialog';
import type { PageActions } from './features/canvas/PagesPanel';
import { lastPage, rememberPage } from './lib/spacePage';
import { Icon } from './components/Icon';
import { IconButton, Menu, Modal, Tooltip } from './components/ui';
import { ReferencePicker } from './components/ReferencePicker';
import { MediaPreview } from './components/MediaPreview';
import { BackupDialog } from './components/BackupDialog';
import { ExportDialog } from './components/ExportDialog';
import { Canvas } from './features/canvas/Canvas';
import { Library } from './features/library/Library';
import { Inspector } from './features/canvas/Inspector';
import { ModelPicker } from './features/canvas/ModelPicker';
import { parseProject } from './lib/projectValidation';
import { MotionAssistant } from './features/motion/MotionAssistant';
import { newNode } from './features/canvas/seed';
import { placeNode, nodeHeight } from './features/canvas/layout';
import { importedMediaName, placeImportedNodes, type CanvasImportPoint } from './features/canvas/mediaImport';
import { Settings } from './features/settings/Settings';
import { useProject } from './lib/useProject';
import { useGeneration } from './lib/useGeneration';
import { api, downloadFile } from './lib/api';
import { uploadFile } from './features/studio/studioApi';
import { loadModelCatalog, type ProviderSettings } from './lib/modelCatalog';
import { AUDIO_ACCEPT, isAudioUrl, isVideoUrl } from './lib/videoLength';
import { PROVIDER_NAMES, missingInput, modelSettings, type CatalogModel, type ModelProvider } from '../shared/modelCatalog';
import { ModelCatalogContext } from './lib/modelCatalog-context';
import { restoreProjectArchive } from './lib/projectArchives';
import './features/settings/settings.css';
const MotionEditor = lazy(() => import('./features/motion/MotionEditor').then(m => ({ default: m.MotionEditor })));
type Mode = 'canvas' | 'motion' | 'library';
const modeFromPath = (): Mode => location.pathname === '/motion' ? 'motion' : location.pathname === '/library' ? 'library' : 'canvas';
/** O Estúdio abre Space e Motion dentro de abas; ali quem navega é ele. */
const embedded = window.parent !== window;
/** O servidor aceita oito gerações ao mesmo tempo: o lote usa quatro e deixa lugar para o resto. */
const AT_ONCE = 4, MAX_NODES = 3000, MAX_PAGES = 200;
export default function App() {
    const { t } = useI18n();
    const { project, update, connection, saveState, saveError, loadError, flush, sync, undo, redo, canUndo, canRedo } = useProject();
    const currentProjectId = useRef(project.id);
    currentProjectId.current = project.id;
    const [backupOpen, setBackupOpen] = useState(false);
    const [tourOpen,setTourOpen]=useState(false);
    const [tourTools,setTourTools]=useState(false);
    const [tourMenu,setTourMenu]=useState(false);
    const [costsOpen, setCostsOpen] = useState(false);
    const [tourFocus,setTourFocus]=useState<{id:string;key:string;relatedIds?:string[]}>();
    const [tourExamples,setTourExamples]=useState<TourExamples>(emptyTourExamples);
    const tourExamplesRef=useRef(tourExamples);
    const tourSnapshot=useRef<{mode:Mode;selected:string|null;inspected:string|null;url:string}|null>(null);
    const [referenceNode, setReferenceNode] = useState<string | null>(null);
    const [assistantOpen, setAssistantOpen] = useState(false);
    const [mode, setMode] = useState<Mode>(modeFromPath);
    const [linked] = useState(() => decodeURIComponent(location.hash.slice(1)));
    const [picked, setPicked] = useState<string[]>([linked || 'generator']);
    const setSelected = useCallback((id: string | null) => setPicked(id ? [id] : []), []);
    const [chosenPage, setChosenPage] = useState<string | null>(null);
    const [running, setRunning] = useState<ReturnType<typeof expandLists> | null>(null);
    const [inspected, setInspected] = useState<string | null>(null);
    const [modelNode, setModelNode] = useState<string | null>(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [settingsProvider, setSettingsProvider] = useState<ModelProvider>('openrouter');
    const [settingsTab, setSettingsTab] = useState<'providers' | 'mcp'>('providers');
    const [exportOpen, setExportOpen] = useState(false);
    const [preview, setPreview] = useState<string | null>(null);
    const [historyNode, setHistoryNode] = useState<string | null>(null);
    const [help, setHelp] = useState(false);
    const [rename, setRename] = useState(false);
    const [toast, setToast] = useState('');
    const [defaultModels, setDefaultModels] = useState<Partial<Record<'image' | 'video', CatalogModel>>>({});
    const [catalogModels, setCatalogModels] = useState<CatalogModel[]>([]);
    useEffect(() => {
        if (settingsOpen) return;
        let active = true;
        void Promise.all(['image', 'video'].map(async kind => {
            const catalog = await loadModelCatalog(kind);
            const usable = catalog.models.filter(model => (!catalog.connected.length || catalog.connected.includes(model.provider)) && model.supported !== false && !missingInput(model, 0, 0));
            const model = usable.find(model => /text-to-(image|video)$/.test(model.id)) ?? usable[0];
            return { kind, model, models: catalog.models };
        })).then(entries => { if (active) { setDefaultModels(Object.fromEntries(entries.map(entry => [entry.kind, entry.model]))); setCatalogModels(entries.flatMap(entry => entry.models)); } }).catch(() => { if (active) { setDefaultModels({}); setCatalogModels([]); } });
        return () => { active = false; };
    }, [settingsOpen]);
    const inputRef = useRef<HTMLInputElement>(null), uploadPlace = useRef<{ point?: CanvasImportPoint; targetId?: string }>({});
    const pickFiles = (point?: CanvasImportPoint, targetId?: string) => { uploadPlace.current = { point, targetId }; inputRef.current?.click(); };
    const importRef = useRef<HTMLInputElement>(null);
    const finishNavigation = useCallback((next: Mode) => { setMode(next); setInspected(null); history.pushState(null, '', `${next === 'canvas' ? '/space' : `/${next}`}${location.search}`); }, []);
    const leaveToStudio = useRef(async () => {});
    const navigate = useCallback((next: Mode | 'projects') => { if (next === 'projects') { void leaveToStudio.current(); return; } if (next !== mode) finishNavigation(next); }, [mode, finishNavigation]);
    useEffect(() => { const pop = () => { setMode(modeFromPath()); setInspected(null); }; window.addEventListener('popstate', pop); return () => window.removeEventListener('popstate', pop); }, []);
    const saveCurrentProject = async () => { if (loadError) throw new Error(loadError); if (connection === 'loading') throw new Error(t('Aguarde o projeto terminar de carregar.')); await flush(); };
    // O canvas salva sozinho; sair só garante que a última alteração chegou ao disco.
    leaveToStudio.current = async () => { try { await saveCurrentProject(); if (embedded) window.parent.postMessage({ type: 'estudio:projeto', id: project.id }, location.origin); else location.href = `/?projeto=${encodeURIComponent(project.id)}`; } catch (error) { setToast(error instanceof Error ? error.message : t('Não foi possível salvar.')); } };
    // Dentro de uma aba do Estúdio, só fecha depois que a última alteração chegou ao disco.
    const saveForClose = useRef(saveCurrentProject); saveForClose.current = saveCurrentProject;
    useEffect(() => { if (!embedded) return; const listen = (event: MessageEvent) => { if (event.origin !== location.origin || event.source !== window.parent || (event.data as { type?: string })?.type !== 'estudio:fechar') return; void saveForClose.current().then(() => window.parent.postMessage({ type: 'estudio:salvo' }, location.origin)).catch((error: unknown) => window.parent.postMessage({ type: 'estudio:salvo', error: error instanceof Error ? error.message : 'Não foi possível salvar.' }, location.origin)); }; window.addEventListener('message', listen); return () => window.removeEventListener('message', listen); }, []);
    useEffect(() => { if (!toast)
        return; const timer = setTimeout(() => setToast(''), 5000); return () => clearTimeout(timer); }, [toast]);
    const patch = useCallback((id: string, change: Partial<CanvasNode>) => update(p => ({ ...p, nodes: p.nodes.map(n => n.id === id ? { ...n, ...change } : n) })), [update]);
    const { generate, cancel, states } = useGeneration(project, flush, sync, setToast);
    // Página aberta: a escolhida, a do bloco que veio no link, ou onde a pessoa parou da última vez.
    const pages: SpacePage[] = project.pages?.length ? project.pages : [{ ...FIRST_PAGE, name: t(FIRST_PAGE.name) }];
    const remembered = useMemo(() => lastPage(project.id), [project.id]);
    const linkedNode = chosenPage ? undefined : project.nodes.find(node => node.id === linked);
    const wantedPage = chosenPage ?? (linkedNode ? pageOf(project, linkedNode) : remembered);
    const pageId = (pages.find(page => page.id === wantedPage) ?? pages[0]).id;
    const pageNodes = useMemo(() => nodesOnPage(project, pageId), [project, pageId]);
    const here = (nodes: Project) => nodesOnPage(nodes, pageId);
    const openPage = (id: string) => { if (id === pageId) return; setChosenPage(id); rememberPage(project.id, id); setPicked([]); setInspected(null); };
    const showNode = (id: string) => { const node = project.nodes.find(item => item.id === id); if (!node) return; openPage(pageOf(project, node)); setPicked([id]); setTourFocus({ id, key: `gasto:${Date.now()}` }); setTimeout(() => setTourFocus(undefined), 500); };
    const visibleProject = { ...project, nodes: [...project.nodes.map(n => ({ ...n, ...states[n.id] })), ...(tourOpen ? tourExamples.nodes : [])], edges: [...project.edges, ...(tourOpen ? tourExamples.edges : [])] };
    const onScreen = new Set([...pageNodes.map(node => node.id), ...(tourOpen ? tourExamples.nodes.map(node => node.id) : [])]);
    const pageView: Project = { ...visibleProject, nodes: visibleProject.nodes.filter(node => onScreen.has(node.id)), edges: visibleProject.edges.filter(edge => onScreen.has(edge.source) && onScreen.has(edge.target)) };
    const selection = picked.filter(id => onScreen.has(id)), selected = selection.length === 1 ? selection[0] : null;
    const counts = useMemo(() => { const total = new Map<string, number>(); for (const node of project.nodes) { const id = pageOf(project, node); total.set(id, (total.get(id) ?? 0) + 1); } return total; }, [project]);
    const createNode = (kind: NodeKind) => { const node = newNode(kind, 0, 0); const model = kind === 'image' || kind === 'video' ? defaultModels[kind] : undefined; return model ? { ...node, ...modelSettings(model, node), model: model.id, provider: model.provider } : node; };
    const chooseModel = (model: string, provider: ModelProvider, entry?: CatalogModel) => {
        const node = project.nodes.find(item => item.id === modelNode);
        if (!node) return;
        const currentKind = node.kind === 'video' ? 'video' : 'image';
        const nextKind = entry?.kind === 'video' ? 'video' : entry?.kind === 'image' ? 'image' : currentKind;
        if (nextKind !== currentKind) {
            const base = newNode(nextKind, 0, 0);
            const created = { ...base, ...(entry ? modelSettings(entry, base) : {}), model, provider, prompt: node.prompt };
            const acceptsImageReference = entry?.capabilities?.referenceFields === undefined || entry.capabilities.referenceFields.length > 0;
            update(p => ({ ...p, nodes: [...p.nodes, onPage(p, placeNode(created, here(p), node.id), pageId)], edges: acceptsImageReference && node.media && (node.kind === 'image' || node.kind === 'reference') ? [...p.edges, { id: crypto.randomUUID(), source: node.id, target: created.id }] : p.edges }));
            setSelected(created.id); setInspected(created.id);
        } else {
            if ((states[node.id]?.generationStatus ?? node.generationStatus) === 'running') return;
            patch(node.id, { model, provider, ...(entry ? modelSettings(entry, node) : {}), error: undefined });
        }
        if (entry) setCatalogModels(models => [...models.filter(item => item.id !== entry.id || item.provider !== entry.provider), entry]);
    };
    // Bloco ligado a uma lista gasta várias vezes: sempre passa pela confirmação com o total.
    const confirmRun = (nodes: CanvasNode[]) => {
        if (nodes.some(node => linesIn(sourcesOf(project, node.id)).length > MAX_LINES)) { setToast(t('Uma lista gera até {count} linhas por vez.', { count: MAX_LINES })); return; }
        setRunning(expandLists(project, nodes.map(node => { const entry = catalogModels.find(model => model.id === node.model && model.provider === node.provider); return entry ? { ...node, ...modelSettings(entry, node) } : node; }), (node, others) => placeNode(node, others.filter(item => pageOf(project, item) === pageId), others.at(-1)?.id)));
    };
    const startGeneration = async (node: CanvasNode) => {
        if (linesIn(sourcesOf(project, node.id)).length) { confirmRun([node]); return; }
        if (!promptOf(project, node)) { setToast(t('Adicione um prompt.')); return; }
        try {
            const settings = await api<ProviderSettings>('/settings');
            if (!settings.providers[node.provider]?.configured) { setSettingsProvider(node.provider); setSettingsTab('providers'); setSettingsOpen(true); setToast(t('Conecte {provider} para gerar com este modelo.', { provider: PROVIDER_NAMES[node.provider] })); return; }
            const catalog = await api<{ models: CatalogModel[] }>(`/models?provider=${node.provider}&kind=${node.kind === 'video' ? 'video' : 'image'}`);
            const entry = catalog.models.find(model => model.id === node.model && model.provider === node.provider);
            if (entry?.supported === false || !entry && node.provider !== 'openrouter') { setModelNode(node.id); setToast(t('Este modelo não está no catálogo atual. Escolha outro modelo.')); return; }
            if (entry) {
                setCatalogModels(models => [...models.filter(model => model.id !== entry.id || model.provider !== entry.provider), entry]);
                const supportedSettings = modelSettings(entry, node);
                if (supportedSettings.aspectRatio !== node.aspectRatio || supportedSettings.resolution !== node.resolution || supportedSettings.count !== node.count || supportedSettings.duration !== node.duration || supportedSettings.generateAudio !== node.generateAudio) {
                    patch(node.id, supportedSettings); setInspected(node.id); setToast(t('Opções ajustadas às capacidades do modelo. Confira antes de gerar.')); return;
                }
            }
            await generate(node);
        } catch (error) { setToast(error instanceof Error ? error.message : t('Não foi possível carregar os modelos.')); }
    };
    const fresh = ({ kind, form, model, file }: AddPick): CanvasNode => {
        const base = createNode(kind);
        if (file) return { ...base, title: (file.generation?.title ?? file.name).slice(0, 200), media: file.url, prompt: file.generation?.basePrompt ?? '', ...(file.kind === 'audio' ? { width: 320 } : {}), ...(file.generation ? { model: file.generation.model, provider: file.generation.provider } : {}) };
        if (model) return { ...base, ...modelSettings(model, base), model: model.id, provider: model.provider };
        return form ? { ...base, form, title: t(form === 'list' ? 'Lista' : form === 'note' ? 'Anotação' : 'Título'), ...(form === 'title' ? { width: 480 } : {}) } : base;
    };
    const add = (pick: AddPick, point?: CanvasImportPoint, from?: { nodeId: string; direction: 'in' | 'out' }) => { const kind = pick.kind, draft = fresh(pick), left = !from ? 0 : from.direction === 'out' ? 23 : -draft.width - 23, node = point ? placeImportedNodes([draft], pageNodes, { x: point.x + left + draft.width / 2, y: point.y - (from ? 125 : 0) + nodeHeight(draft) / 2 }, null, nodeHeight)[0] : placeNode(draft, pageNodes, selected); update(p => ({ ...p, nodes: [...p.nodes, onPage(p, node, pageId)], edges: from && p.nodes.some(item => item.id === from.nodeId) ? [...p.edges, { id: crypto.randomUUID(), source: from.direction === 'out' ? from.nodeId : node.id, target: from.direction === 'out' ? node.id : from.nodeId }] : p.edges })); setSelected(node.id); if (pick.model) setCatalogModels(models => [...models.filter(item => item.id !== pick.model!.id || item.provider !== pick.model!.provider), pick.model!]); if (pick.form) return; if (kind === 'motion')
        navigate('motion');
    else
        setInspected(node.id); };
    const action = (id: string, action: string) => { const node = project.nodes.find(n => n.id === id); if (!node)
        return; if (action.startsWith('page:') || action === 'ungroup') { many(action, [id]); return; } if (action === 'cancel') { void cancel(node); return; } if (action === 'references') {
        setSelected(id);
        setReferenceNode(id);
        return;
    } if (action === 'library') {
        navigate('library');
        return;
    } if (action === 'history') {
        setHistoryNode(id);
        return;
    } if (action.startsWith('copy-')) {
        const value = action === 'copy-prompt' ? node.prompt : action === 'copy-json' ? JSON.stringify(node, null, 2) : `${location.origin}/space?project=${project.id}#${node.id}`;
        void navigator.clipboard.writeText(value).then(() => setToast(t("Copiado."))).catch(() => setToast(t("Não foi possível copiar.")));
        return;
    } if (action === 'variation') {
        const variation = placeNode({ ...createNode('image'), prompt: promptOf(project, node), title: t('{title} · variação', { title: node.title }) }, pageNodes, id);
        update(p => ({ ...p, nodes: [...p.nodes, onPage(p, variation, pageId)], edges: [...p.edges, { id: crypto.randomUUID(), source: id, target: variation.id }] }));
        setSelected(variation.id);
        setInspected(variation.id);
        return;
    } if (action === 'edit') {
        setInspected(id);
        return;
    } if (action === 'preview') {
        setPreview(id);
        return;
    } if (action === 'run') {
        if (node.kind === 'motion')
            navigate('motion');
        else if (node.kind === 'text' || node.kind === 'reference')
            setInspected(id);
        else
            void startGeneration(node);
        return;
    } if (action === 'duplicate') {
        const clone = placeNode({ ...structuredClone(node), id: crypto.randomUUID(), title: t('{title} · cópia', { title: node.title }), generationStatus: 'idle' as const, group: undefined }, pageNodes, id);
        update(p => ({ ...p, nodes: [...p.nodes, clone] }));
        setSelected(clone.id);
        return;
    } if (action === 'delete') {
        update(p => removeNodes(p, new Set([id])));
        setSelected(null);
        setInspected(null);
        return;
    } if (action === 'download') {
        if (node.media) {
            const a = document.createElement('a');
            a.href = node.media;
            a.download = node.title;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            a.click();
        }
        else {
            downloadFile(`${node.title}.json`, JSON.stringify(node, null, 2));
            setToast(t("Nó salvo como JSON. Estudos visuais são exemplos editáveis."));
        }
    } };
    /** Ações sobre vários blocos. Cada uma é um passo só no Desfazer. */
    const many = (action: string, ids: string[] = selection) => {
        const set = new Set(ids), nodes = pageNodes.filter(node => set.has(node.id)); if (!nodes.length) return;
        const boxOf = (node: CanvasNode): Box & { group?: string } => ({ id: node.id, group: node.group, x: node.x, y: node.y, width: node.width, height: nodeHeight(node) }), boxes = nodes.map(boxOf);
        const place = (positions: Map<string, { x: number; y: number }>) => update(p => ({ ...p, nodes: p.nodes.map(node => { const to = positions.get(node.id); return to ? { ...node, x: Math.round(to.x), y: Math.round(to.y) } : node; }) }));
        const [name, value] = [action.split(':')[0], action.slice(action.indexOf(':') + 1)];
        if (name === 'delete') { update(p => removeNodes(p, set)); setPicked([]); setInspected(null); setToast(t('{count} blocos excluídos. Ctrl Z desfaz.', { count: nodes.length })); }
        else if (name === 'group') { const numbers = (project.groups ?? []).map(group => Number(/(\d+)$/.exec(group.title)?.[1] ?? 0)), group = { id: crypto.randomUUID(), title: `${t('Grupo')} ${Math.max(0, ...numbers) + 1}` }; update(p => groupNodes(p, set, group)); }
        else if (name === 'ungroup') update(p => ungroupNodes(p, set));
        else if (name === 'status') update(p => ({ ...p, nodes: p.nodes.map(node => set.has(node.id) ? { ...node, status: value as ReviewStatus } : node) }));
        else if (name === 'arrange') place(moveUnits(boxes, (units, unitOf) => arrange(units, value as Arrange, project.edges.flatMap(edge => { const source = unitOf(edge.source), target = unitOf(edge.target); return source && target ? [{ source, target }] : []; }))));
        else if (name === 'align') place(moveUnits(boxes, units => align(units, value as Align)));
        else if (name === 'connect') {
            // Cada bloco alimenta o próximo que aceita entrada: várias referências seguidas vão todas para o mesmo gerador.
            const order = readingOrder(boxes).map(box => nodes.find(node => node.id === box.id)!), links = order.flatMap((source, index) => { const target = order.slice(index + 1).find(node => node.kind !== 'reference'); return target && !project.edges.some(edge => edge.source === source.id && edge.target === target.id || edge.source === target.id && edge.target === source.id) ? [{ id: crypto.randomUUID(), source: source.id, target: target.id }] : []; });
            if (links.length) update(p => ({ ...p, edges: [...p.edges, ...links] })); else setToast(t('Não há o que ligar nesta seleção.'));
        } else if (name === 'gather') {
            const last = [...boxes].sort((a, b) => b.x + b.width - a.x - a.width)[0], node = placeNode(createNode(value as NodeKind), pageNodes, last.id);
            update(p => ({ ...p, nodes: [...p.nodes, onPage(p, node, pageId)], edges: [...p.edges, ...nodes.map(source => ({ id: crypto.randomUUID(), source: source.id, target: node.id }))] })); setSelected(node.id); setInspected(node.id);
        } else if (name === 'duplicate') {
            if (project.nodes.length + nodes.length > MAX_NODES) { setToast(t('Este Space chegou ao limite de blocos.')); return; }
            const result = duplicateNodes(project, set, { title: title => t('{title} · cópia', { title }), shift: freeShift(withFrames(boxes), withFrames(pageNodes.map(boxOf))) });
            update(p => ({ ...p, nodes: [...p.nodes, ...result.project.nodes.slice(project.nodes.length)], edges: [...p.edges, ...result.project.edges.slice(project.edges.length)], ...(result.project.groups ? { groups: [...p.groups ?? [], ...result.project.groups.slice(project.groups?.length ?? 0)] } : {}) })); setPicked(result.created);
        } else if (name === 'page') {
            const fresh = value === 'new'; if (fresh && pages.length >= MAX_PAGES) return;
            const target = fresh ? newPage() : pages.find(page => page.id === value); if (!target) return;
            const shift = freeShift(withFrames(boxes), fresh ? [] : withFrames(nodesOnPage(project, target.id).map(boxOf)));
            update(p => moveToPage(setPages(p, fresh ? [...pages, target] : pages), set, target.id, shift)); setPicked([]); setInspected(null); setToast(t('{count} foram para {page}.', { count: nodes.length, page: target.name }));
        } else if (name === 'download') {
            const files = nodes.filter(node => node.media); if (!files.length) { setToast(t('Nenhum bloco da seleção tem arquivo para baixar.')); return; }
            files.forEach((node, index) => setTimeout(() => { const anchor = document.createElement('a'); anchor.href = node.media!; anchor.download = node.title; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer'; anchor.click(); }, index * 350));
        } else if (name === 'run') confirmRun(nodes.filter(canRun));
    };
    const canRun = (node: CanvasNode) => (node.kind === 'image' || node.kind === 'video') && !node.generatedFrom && hasPrompt(project, node) && (states[node.id]?.generationStatus ?? node.generationStatus) !== 'running';
    const runMany = async ({ runs: nodes, added, edges }: NonNullable<typeof running>) => { setRunning(null);
        if (added.length) { update(p => ({ ...p, nodes: [...p.nodes, ...added.map(node => onPage(p, node, pageId))], edges: [...p.edges, ...edges.filter(edge => p.nodes.some(item => item.id === edge.source))] })); await new Promise(done => setTimeout(done, 60)); }
        if (nodes.length > AT_ONCE) setToast(t('Gerando quatro por vez. Deixe este Space aberto até o fim.')); const queue = [...nodes]; await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let node = queue.shift(); node; node = queue.shift()) await startGeneration(node); })); };
    const newPage = (): SpacePage => { let number = pages.length + 1; while (pages.some(page => page.name === t('Página {number}', { number }))) number++; return { id: crypto.randomUUID(), name: t('Página {number}', { number }) }; };
    const pageActions: PageActions = {
        open: openPage,
        create: () => { const page = newPage(); if (pages.length >= MAX_PAGES) { setToast(t('Este Space chegou ao limite de páginas.')); return pageId; } update(p => setPages(p, [...pages, page])); openPage(page.id); return page.id; },
        rename: (id, name) => update(p => setPages(p, pages.map(page => page.id === id ? { ...page, name } : page))),
        reorder: list => update(p => setPages(p, list)),
        duplicate: id => {
            const source = pages.find(page => page.id === id)!, nodes = nodesOnPage(project, id); if (pages.length >= MAX_PAGES || project.nodes.length + nodes.length > MAX_NODES) { setToast(t('Este Space chegou ao limite de blocos.')); return; }
            const page = { id: crypto.randomUUID() as string, name: t('{title} · cópia', { title: source.name }).slice(0, 80) }, list = [...pages]; list.splice(pages.indexOf(source) + 1, 0, page);
            update(p => duplicateNodes(setPages(p, list), new Set(nodesOnPage(p, id).map(node => node.id)), { page: page.id }).project); openPage(page.id);
        },
        remove: id => { const index = pages.findIndex(page => page.id === id); if (id === pageId) openPage((pages[index + 1] ?? pages[index - 1]).id); update(p => removePage(p, id)); setToast(t('Página excluída. Ctrl Z desfaz.')); },
    };
    const changeMany = (ids: string[]) => { setPicked(ids); if (ids.length > 1) setInspected(null); };
    useEffect(() => { const handler = (e: KeyboardEvent) => { if (connection === 'loading' || loadError || e.defaultPrevented || (e.target as HTMLElement).closest('input,textarea,[contenteditable=true],[role=dialog],[role=menu]'))
        return; if (e.key === 'Escape') {
        setInspected(null);
        setSelected(null);
    } if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey)
            redo();
        else
            undo();
    } if (mode === 'canvas' && (e.metaKey || e.ctrlKey) && ['a', 'd', 'g'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        const key = e.key.toLowerCase();
        if (key === 'a') changeMany(pageNodes.map(node => node.id));
        else if (key === 'g') { if (e.shiftKey || selection.length > 1) many(e.shiftKey ? 'ungroup' : 'group'); }
        else if (selected) action(selected, 'duplicate'); else many('duplicate');
    } if (mode === 'canvas' && e.shiftKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'l' && selection.length > 1) many('connect');
    if (e.key === 'Delete' || e.key === 'Backspace') {
        if (mode === 'canvas') { if (selected) action(selected, 'delete'); else many('delete'); }
    } if (e.key === '?')
        setHelp(true); }; window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler); });
    const upload = async (files: FileList | File[] | null, targetId?: string, point?: CanvasImportPoint) => {
        if (!files)
            return;
        const created: CanvasNode[] = [];
        const errors: string[] = [];
        if (files.length > 12) errors.push(t('Importe até 12 arquivos por vez. Os primeiros 12 foram processados.'));
        const target = targetId ? project.nodes.find(node => node.id === targetId) : undefined;
        if (targetId && !target)
            throw new Error(t("Este nó não está mais no canvas."));
        for (const file of Array.from(files).slice(0, 12)) {
            const sound = isAudioUrl(file.name), film = !sound && isVideoUrl(file.name);
            if (!sound && !film && !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
                errors.push(t("Use imagens PNG, JPG, WebP e GIF, vídeos MP4, MOV e WebM ou áudios MP3, WAV, M4A, OGG, AAC e FLAC."));
                continue;
            }
            try {
                // Vai para Referencias do projeto; o canvas guarda só o endereço.
                const media = (await uploadFile(project.id, file, 'Referencias')).url;
                const kind = film ? 'video' : 'reference';
                const node = { ...newNode(kind, 0, 0), title: importedMediaName(file.name, t('Imagem colada')), media, ...(sound ? { width: 320 } : {}) };
                created.push(node);
            }
            catch (error) {
                errors.push(error instanceof Error ? error.message : t("Não foi possível carregar o arquivo."));
            }
        }
        if (created.length) {
            update(current => {
                if (current.id !== project.id) return current;
                const placed = placeImportedNodes(created, here(current), point, targetId ?? selected, nodeHeight);
                return { ...current, nodes: [...current.nodes, ...placed.map(node => onPage(current, node, pageId))], edges: targetId && current.nodes.some(node => node.id === targetId) ? [...current.edges, ...placed.map(node => ({ id: crypto.randomUUID(), source: node.id, target: targetId }))] : current.edges };
            });
            if (currentProjectId.current === project.id) setSelected(targetId ?? created.at(-1)!.id);
        }
        if (errors.length) {
            const message = [...new Set(errors)].join(' ');
            if (targetId)
                throw new Error(message);
            setToast(message);
        }
    };
    const toggleReference = (targetId: string, sourceId: string) => update(current => {
        if (targetId === sourceId || !current.nodes.some(node => node.id === sourceId) || !current.nodes.some(node => node.id === targetId))
            return current;
        const connected = current.edges.some(edge => edge.source === sourceId && edge.target === targetId);
        return { ...current, edges: connected ? current.edges.filter(edge => edge.source !== sourceId || edge.target !== targetId) : [...current.edges, { id: crypto.randomUUID(), source: sourceId, target: targetId }] };
    });
    const importProject = async (file?: File) => { if (!file)
        return; try {
        const prefix = new Uint8Array(await file.slice(0, 4).arrayBuffer());
        if (/\.(zip|onun)$/i.test(file.name) && (prefix[0] === 0x50 && prefix[1] === 0x4b || /\.zip$/i.test(file.name))) {
            await saveCurrentProject();
            const restored = await restoreProjectArchive(file);
            location.href = `/space?project=${encodeURIComponent(restored.id)}`;
            return;
        }
        if (file.size > 20 * 1024 * 1024)
            throw new Error(t("Arquivo muito grande."));
        const doc = parseProject(JSON.parse(await file.text()));
        update({ ...doc, id: project.id, revision: project.revision });
        setToast(t("Projeto importado."));
    }
    catch {
        setToast(t("Não foi possível importar o projeto. Use um arquivo .onun, ZIP ou .onun.json válido."));
    } };
    const prepareTour=useCallback((step:TourStepId,advanced:boolean)=>{
        setInspected(null);setModelNode(null);setSettingsOpen(false);setBackupOpen(false);setExportOpen(false);setPreview(null);setHelp(false);setReferenceNode(null);
        const mode:Mode=step==='motion'||step==='timeline'?'motion':step==='library'?'library':'canvas';
        setMode(mode);setTourTools(step==='tools'&&advanced);setTourMenu(step==='node'&&advanced);
        const examples=prepareTourExamples({...project,nodes:pageNodes},tourExamplesRef.current,step,t);
        tourExamplesRef.current=examples;setTourExamples(examples);
        const nodes=[...pageNodes,...examples.nodes];
        const node=nodes.find(isTourGenerator);
        const relatedIds=step==='connections'?[...project.edges,...examples.edges].filter(edge=>edge.target===node?.id).map(edge=>edge.source):undefined;
        if(['node','connections','properties','models'].includes(step)){setSelected(node?.id??null);setTourFocus(node?{id:node.id,key:`${step}:${advanced}`,relatedIds}:undefined);}else setTourFocus(undefined);
        if(step==='properties'&&advanced&&node)setInspected(node.id);
        if(step==='models'&&advanced&&node)setModelNode(node.id);
        if(step==='mcp'&&advanced){setSettingsTab('mcp');setSettingsOpen(true);}
        if(step==='backup'&&advanced)setBackupOpen(true);
    },[project,pageNodes,setSelected,t]);
    const startTour=()=>{
        tourSnapshot.current={mode,selected,inspected,url:location.href};
        const examples=emptyTourExamples();tourExamplesRef.current=examples;setTourExamples(examples);
        setTourOpen(true);
    };
    const closeTour=()=>{
        setTourOpen(false);setTourTools(false);setTourMenu(false);setTourFocus(undefined);setModelNode(null);setSettingsOpen(false);setBackupOpen(false);
        const previous=tourSnapshot.current;
        if(previous){setMode(previous.mode);setSelected(previous.selected);setInspected(previous.inspected);history.replaceState(null,'',previous.url);}
        tourSnapshot.current=null;
        const examples=emptyTourExamples();tourExamplesRef.current=examples;setTourExamples(examples);
    };
    const inspectNode = visibleProject.nodes.find(n => n.id === inspected);
    const previewNode = project.nodes.find(n => n.id === preview);
    const referenceTarget = project.nodes.find(n => n.id === referenceNode);
    if(loadError) return <ProjectErrorState/>;
    if(connection==='loading') return <ProjectLoading/>;
    return <ModelCatalogContext.Provider value={catalogModels}><GuidedTourMode.Provider value={tourOpen}><div className="app">
 <header className="app-header" data-tour="workspace"><div className="header-left"><Tooltip content={t("Voltar ao Estúdio")}><button className="icon-button project-back" aria-label={t("Voltar ao Estúdio")} onClick={() => navigate('projects')}><Icon name="chevron-left"/></button></Tooltip><div className="project-name"><i /><Tooltip content={t("Renomear projeto")}><button onClick={() => setRename(true)}>{project.name}</button></Tooltip><Icon name="chevron-down" size={13}/></div></div><nav className="header-tabs" aria-label={t("Modos do editor")}>{([{ id: 'projects', name: t('Estúdio'), icon: 'chevron-left' }, { id: 'canvas', name: 'Space', icon: 'grid' }, { id: 'motion', name: 'Motion', icon: 'motion' }, { id: 'library', name: t("Arquivos"), icon: 'folder' }] as const).map(tab => <Tooltip key={tab.id} content={t(tab.id==='projects'?'Voltar ao Estúdio':tab.id==='canvas'?'Conecte referências e crie imagens ou vídeos.':tab.id==='motion'?'Anime camadas e edite keyframes.':'Veja e organize os arquivos do projeto.')}><button className={mode === tab.id ? 'active' : ''} aria-current={mode === tab.id ? 'page' : undefined} onClick={() => navigate(tab.id)}><Icon name={tab.icon} size={14}/>{tab.name}</button></Tooltip>)}</nav><div className="header-actions"><LanguageSelector /><IconButton icon="help" label={t("Guia interativo")} onClick={startTour}/><Tooltip content={t("Conexão MCP")}><button className="local-badge" aria-label={t("Conexão MCP")} data-save-state={t(saveState)} onClick={() => { setSettingsTab('mcp'); setSettingsOpen(true); }}><Icon name="mcp" size={18}/><i /></button></Tooltip>{mode === 'motion' && <Tooltip content={t("Criar cena com IA")}><button className="button ai-create" onClick={() => setAssistantOpen(true)}><Icon name="motion" size={15}/><span>{t("Criar com IA")}</span></button></Tooltip>}{mode === 'canvas' && <IconButton icon="wallet" label={t('Gastos deste Space')} active={costsOpen && !inspectNode} onClick={() => { setCostsOpen(!costsOpen || !!inspectNode); setInspected(null); }}/>}<Tooltip content={t("Conectar API")}><button aria-label={t("Conectar API")} className="icon-button api-connect" onClick={() => { setSettingsTab('providers'); setSettingsOpen(true); }}><Icon name="link" size={15}/></button></Tooltip><Tooltip content={t("Exportar")}><button className="button light" onClick={() => setExportOpen(true)}><Icon name="export" size={15}/>{t("Exportar")}</button></Tooltip><Menu label={t("Menu do espaço")} className="avatar" trigger={<Icon name="user" size={17}/>} align="end" items={[{ label:t('Guia interativo'),value:'tour',icon:'help' },{ label: t('Backup do projeto'), value: 'backup', icon: 'export' }, { label: t("Importar projeto"), value: 'import', icon: 'upload' }, { label: t("Conexão MCP"), value: 'mcp', icon: 'mcp' }, { label: t("Atalhos do teclado"), value: 'help', icon: 'cursor' }, { label: t("Renomear projeto"), value: 'rename', icon: 'text' }]} onSelect={value => { if(value==='tour')startTour(); if (value === 'backup')
        setBackupOpen(true); if (value === 'import')
        importRef.current?.click(); if (value === 'help')
        setHelp(true); if (value === 'rename')
        setRename(true); if (value === 'mcp') {
        setSettingsTab('mcp');
        setSettingsOpen(true);
    } }}/></div></header>
 {mode === 'canvas' && <Canvas tourMenuOpen={tourMenu} tourFocus={tourFocus} tourAddOpen={tourOpen?tourTools:undefined} project={pageView} whole={visibleProject} pages={pages} pageId={pageId} pageActions={pageActions} counts={counts} ready={true} selection={selection} onSelect={setSelected} onSelectMany={changeMany} onMany={many} runnable={pageNodes.filter(node => selection.includes(node.id) && canRun(node)).length} onUpdate={update} onChange={patch} onAction={action} onModel={setModelNode} onEdit={setInspected} onAdd={add} onLibrary={() => navigate('library')} onUpload={pickFiles} onImportMedia={(files, point) => upload(files, undefined, point)} onSettings={() => { setSettingsTab('providers'); setSettingsOpen(true); }} undo={undo} redo={redo} canUndo={canUndo} canRedo={canRedo}/>}
 {mode === 'motion' && <Suspense fallback={<ProjectLoading label={t("Preparando o Motion Studio…")}/>}><MotionEditor scene={visibleProject.motion} onChange={motion => update(p => ({ ...p, motion }))} onExport={() => setExportOpen(true)}/></Suspense>}
 {mode === 'library' && <Library nodes={visibleProject.nodes} onPreview={setPreview} onUpload={() => pickFiles()}/>}
 {mode === 'canvas' && costsOpen && !inspectNode && <SpaceCosts project={visibleProject} onClose={() => setCostsOpen(false)} onShow={showNode}/>}
 {mode === 'canvas' && inspectNode && <Inspector node={inspectNode} references={visibleProject.edges.filter(e => e.target === inspectNode.id).map(e => visibleProject.nodes.find(n => n.id === e.source)).filter(Boolean) as CanvasNode[]} onClose={() => setInspected(null)} onChange={change => patch(inspectNode.id, change)} onModel={() => setModelNode(inspectNode.id)} onGenerate={() => action(inspectNode.id, 'run')} onCancel={() => action(inspectNode.id, 'cancel')}/>}
 {referenceTarget && <ReferencePicker key={referenceTarget.id} project={project} target={referenceTarget} onClose={() => setReferenceNode(null)} onToggle={sourceId => toggleReference(referenceTarget.id, sourceId)} onImport={files => upload(files, referenceTarget.id)}/>}
 <BackupDialog open={backupOpen} projectId={project.id} onClose={() => setBackupOpen(false)} beforeBackup={saveCurrentProject} onRestore={id => { location.href = `/space?project=${encodeURIComponent(id)}`; }}/>
 <MotionAssistant open={assistantOpen} onClose={() => setAssistantOpen(false)} project={project} onScene={() => void sync()} onConnect={tab => { setAssistantOpen(false); setSettingsTab(tab); if (tab === 'providers') setSettingsProvider('openrouter'); setSettingsOpen(true); }}/><Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} initialTab={settingsTab} initialProvider={settingsProvider}/><ModelPicker hasReferences={project.edges.some(edge => edge.target === modelNode && project.nodes.some(node => node.id === edge.source && !!node.media))} onConnect={() => { setSettingsTab('providers'); setSettingsOpen(true); }} node={visibleProject.nodes.find(n => n.id === modelNode) ?? null} onClose={() => setModelNode(null)} onSelect={chooseModel}/><ExportDialog mode={mode} selectedId={mode === 'canvas' ? selected : null} onDownload={id => action(id, 'download')} beforeExport={saveCurrentProject} open={exportOpen} onClose={() => setExportOpen(false)} project={project}/>
 {running && running.runs.length > 0 && <RunDialog nodes={running.runs} project={running.project} onClose={() => setRunning(null)} onRun={() => void runMany(running)}/>}
 {previewNode && <MediaPreview key={`${previewNode.id}:${previewNode.media ?? previewNode.artwork ?? ""}`} node={previewNode} onClose={() => setPreview(null)}/>}
 <Modal open={!!historyNode} onOpenChange={o => !o && setHistoryNode(null)} title={t("Histórico")}>{(project.nodes.find(n => n.id === historyNode)?.outputs ?? []).length ? <div className="library-grid">{project.nodes.find(n => n.id === historyNode)?.outputs?.map((url, i) => <a href={url} target="_blank" rel="noopener noreferrer" key={url}>{t("Resultado")} {i + 1}</a>)}</div> : <p className="muted" style={{ fontSize: 13 }}>{t("Nenhum resultado gerado.")}</p>}</Modal><Modal open={rename} onOpenChange={setRename} title={t("Nome do seu projeto")}><form className="form-stack" onSubmit={e => { e.preventDefault(); setRename(false); }}><input aria-label={t("Nome do projeto")} className="text-input" maxLength={120} value={project.name} onChange={e => update(p => ({ ...p, name: e.target.value }))}/><button className="button primary">{t("Salvar nome")}</button></form></Modal>
 <Modal open={help} onOpenChange={setHelp} title={t("Atalhos de teclado")}><div className="keyboard-list"><span>{t("Desfazer")}</span><kbd>⌘ Z</kbd><span>{t("Refazer")}</span><kbd>⌘ ⇧ Z</kbd><span>{t("Duplicar nó")}</span><kbd>⌘ D</kbd><span>{t('Selecionar vários')}</span><kbd>{t('arrastar no fundo')}</kbd><span>{t('Somar à seleção')}</span><kbd>⇧ + {t('clique')}</kbd><span>{t('Selecionar tudo')}</span><kbd>⌘ A</kbd><span>{t('Agrupar')}</span><kbd>⌘ G</kbd><span>{t('Desagrupar')}</span><kbd>⌘ ⇧ G</kbd><span>{t('Ligar em sequência')}</span><kbd>⇧ L</kbd><span>{t('Mover o canvas')}</span><kbd>{t('Espaço + arrastar')}</kbd><span>{t("Excluir nó")}</span><kbd>Delete</kbd><span>{t("Ajustar zoom")}</span><kbd>⌘ + scroll</kbd><span>{t("Desselecionar")}</span><kbd>Esc</kbd></div></Modal>
 <input ref={inputRef} type="file" accept={`image/png,image/jpeg,image/webp,image/gif,video/mp4,video/quicktime,video/webm,.mov,${AUDIO_ACCEPT}`} multiple hidden onChange={e => { void upload(e.target.files, uploadPlace.current.targetId, uploadPlace.current.point).catch(error => setToast(error.message)); e.target.value = ''; }}/><input ref={importRef} type="file" accept=".onun,.zip,.json,.onun.json" hidden onChange={e => { void importProject(e.target.files?.[0]); e.target.value = ''; }}/>
 {saveError && <div className="save-error" role="alert">{t(saveError)}<button onClick={() => downloadFile(`${project.name}.onun.json`, JSON.stringify(project, null, 2))}>{t("Exportar rascunho")}</button></div>}
 {toast && <div className="toast" role="status">{toast}<IconButton icon="close" label={t("Fechar aviso")} onClick={() => setToast('')}/></div>}
 {tourOpen&&<GuidedTour onClose={closeTour} onPrepare={prepareTour} hasExamples={mode!=='motion'&&!!(tourExamples.nodes.length||tourExamples.edges.length)}/>}
 </div></GuidedTourMode.Provider></ModelCatalogContext.Provider>;
}
