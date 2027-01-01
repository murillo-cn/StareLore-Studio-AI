import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { MenuItem } from '../../components/ui';
import type { CatalogModel, ModelProvider } from '../../../shared/modelCatalog';
import type { Accounts, FileStatus, GenerationRecord, LibraryKind, StudioFile, StudioOverview, StudioProject, StudioSpace } from '../../../shared/studio';
import type { ComposerMode, Draft } from './Composer';
import type { Place } from './tabs';
import { studio } from './studioApi';

export type Shape = 'linha' | 'original' | 'quadrado';
/** Onde fica o painel de criar. */
export type Side = 'esquerda' | 'direita' | 'cima' | 'baixo';
export interface Preferences { side: Side; shape: Shape; size: number; fields: { title: boolean; status: boolean; tags: boolean; model: boolean }; sort: 'nome' | 'recentes' | 'cliente'; notify: boolean; sound: boolean; projectInTabs: boolean }
const DEFAULTS: Preferences = { side: 'esquerda', shape: 'original', size: 3, fields: { title: true, status: true, tags: true, model: true }, sort: 'nome', notify: false, sound: false, projectInTabs: true };
const KEY = 'starelore-preferencias';
export function loadPreferences(): Preferences { try { const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Preferences>; return { ...DEFAULTS, ...saved, fields: { ...DEFAULTS.fields, ...saved.fields } }; } catch { return DEFAULTS; } }
export function storePreferences(value: Preferences) { try { localStorage.setItem(KEY, JSON.stringify(value)); } catch { /* Vale só nesta janela. */ } }

export type DialogState = { type: 'project'; client?: string } | { type: 'client' } | { type: 'edit' | 'delete'; project: StudioProject } | { type: 'space'; projectId?: string } | { type: 'transfer'; files: StudioFile[]; copy: boolean } | { type: 'rename'; file: StudioFile } | { type: 'folder'; projectId: string; parent?: string; files?: StudioFile[] } | { type: 'folder-rename' | 'folder-delete'; projectId: string; folder: string } | { type: 'library' } | { type: 'space-rename' | 'space-move'; space: StudioSpace; project: StudioProject } | { type: 'info'; title: string; rows: [string, string][] };
export interface FileActions {
  favorite: (files: StudioFile[], on: boolean) => void; status: (files: StudioFile[], status: FileStatus) => void; tag: (files: StudioFile[], tag: string, on: boolean) => void; library: (files: StudioFile[], kind: LibraryKind | null) => void;
  move: (files: StudioFile[], to: { projectId?: string; folder?: string }) => void; transfer: (files: StudioFile[], copy: boolean) => void; rename: (file: StudioFile) => void; trash: (files: StudioFile[]) => void; download: (files: StudioFile[]) => void;
  recreate: (record: GenerationRecord, projectId: string) => void; reference: (file: StudioFile, mode?: ComposerMode) => void; animate: (file: StudioFile) => void; space: (file: StudioFile, spaceId: string) => void;
}
export interface StudioContext {
  data: StudioOverview; models: CatalogModel[]; configured: Record<ModelProvider, boolean>; accounts: Accounts | null;
  /** Conta que a tela Criar aberta vai usar. */
  using: (provider: ModelProvider) => void;
  preferences: Preferences; prefer: (change: Partial<Preferences>) => void;
  /** Muda quando algo no disco mudou; as páginas abertas recarregam. */
  revision: number; reload: () => Promise<void>; draftRevision: number;
  open: (place: Place, fresh?: boolean) => void; go: (place: Place) => void;
  dialog: (dialog: DialogState) => void; settings: (provider?: ModelProvider) => void; notify: (text: string, undo?: () => void) => void; attempt: (work: () => Promise<unknown>, done?: string) => Promise<boolean>;
  /** Botão direito: abre um menu no ponteiro. */
  menu: (event: React.MouseEvent, label: string, items: MenuItem[], run: (value: string) => void) => void;
  /** Há uma aba editando este Space (ou o Motion dele)? Mexer nele por fora brigaria com o que ela vai salvar. */
  editing: (spaceId: string) => boolean;
  focus: string; focusOn: (file: string) => void;
  watch: (projectId: string) => void; compose: (projectId: string, mode: ComposerMode, draft: Draft) => void; upload: (projectId: string, files: File[], options?: { folder?: string; library?: LibraryKind }) => Promise<void>; actions: FileActions;
}
export const Studio = createContext<StudioContext | null>(null);
export function useStudio() { const value = useContext(Studio); if (!value) throw new Error('Fora do Estúdio.'); return value; }

/** Arquivos de um projeto, ou de todos. Relê ao mudar algo e, devagar, para pegar o que o Claude ou o Explorer fizeram. */
export function useFiles(projectId: string | undefined, active: boolean) {
  const { revision, watch, notify } = useStudio(), [state, setState] = useState<{ key: string; files: StudioFile[]; records: GenerationRecord[] } | null>(null), last = useRef(''), key = projectId ?? 'todos', wanted = useRef(key); wanted.current = key;
  const load = useCallback(async () => {
    const [files, records] = await Promise.all([studio<{ files: StudioFile[] }>(projectId ? `/projects/${projectId}/files` : '/files'), projectId ? studio<{ generations: GenerationRecord[] }>(`/projects/${projectId}/generations`) : Promise.resolve({ generations: [] })]);
    if (wanted.current !== key) return;
    const next = { key, files: files.files, records: records.generations }, text = JSON.stringify(next);
    if (next.records.some(record => record.status === 'gerando') && projectId) watch(projectId);
    if (text !== last.current) { last.current = text; setState(next); }
  }, [projectId, key, watch]);
  useEffect(() => {
    if (!active) return; let alive = true;
    void load().catch((error: unknown) => { if (alive && !last.current) notify(error instanceof Error ? error.message : 'Não foi possível ler os arquivos.'); });
    const timer = setInterval(() => { if (!document.hidden) void load().catch(() => undefined); }, 15000);
    return () => { alive = false; clearInterval(timer); };
  }, [active, load, revision, notify]);
  const current = state?.key === key ? state : null;
  return { files: current?.files ?? [], records: current?.records ?? [], loaded: !!current, load };
}
