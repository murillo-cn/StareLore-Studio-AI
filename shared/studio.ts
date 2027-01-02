import type { AssistantId, ModelProvider } from './modelCatalog.js';
export const CATEGORIES = ['Imagens', 'Videos', 'Audios', 'Referencias'] as const;
export type Category = typeof CATEGORIES[number];
export type FileStatus = 'none' | 'review' | 'progress' | 'approved' | 'rejected';
/** Tipos da Biblioteca: o que se reaproveita entre cenas. */
export const LIBRARY_KINDS = ['personagem', 'estilo', 'produto', 'local'] as const;
export type LibraryKind = typeof LIBRARY_KINDS[number];
export type StudioMode = 'imagem' | 'video' | 'cinema' | 'space';
/** Saldo de um provedor. `api` veio da conta; `manual` é o valor digitado menos o que o Estúdio gastou desde então. */
export interface Balance { amount: number; unit: 'usd' | 'credits'; source: 'api' | 'manual' }
export interface ProviderAccount { id: ModelProvider; configured: boolean; balance?: Balance; plan?: string; note?: string; error?: string; link: string }
export interface UsageLimit { label: string; used: number; resetsAt?: string }
export interface AssistantAccount { id: AssistantId; installed: boolean; loggedIn: boolean; plan?: string; limits: UsageLimit[]; error?: string }
/** O Estúdio na lista de MCPs do Claude ou do GPT. `outro`: aponta para outra instalação ou está pausado lá. */
export interface AssistantMcp { id: AssistantId; installed: boolean; state: 'ligado' | 'desligado' | 'outro'; error?: string }
export interface Accounts { providers: ProviderAccount[]; assistants: AssistantAccount[]; checkedAt: string }
export interface Cost { credits?: number; usd?: number; estimated: boolean }
export interface GenerationRecord {
  id: string; createdAt: string; status: 'gerando' | 'pronto' | 'erro' | 'cancelado'; kind: 'image' | 'video';
  provider: ModelProvider; model: string; title: string; version: number;
  /** Texto enviado ao modelo. `basePrompt` é o que a pessoa digitou, sem a direção do Cinema. */
  prompt: string; basePrompt: string; mode: StudioMode; choices: Record<string, string>;
  aspectRatio: string; resolution: string; duration?: number; generateAudio?: boolean; count: number;
  references: string[]; videos?: string[]; audios?: string[]; folder?: string; spaceId?: string; nodeId?: string;
  cost?: Cost; files: string[]; pending?: { url: string; index: number }[]; error?: string;
}
export interface StudioFile {
  /** Caminho dentro da pasta do projeto, sempre com `/`. É a identidade do arquivo. */
  path: string; name: string; url: string; category: Category; folder?: string;
  kind: 'image' | 'video' | 'audio'; bytes: number; createdAt: string;
  favorite: boolean; status: FileStatus; tags: string[]; library?: LibraryKind; projectId: string; projectName: string; client: string;
  generation?: GenerationRecord;
}
/** Sempre existe: é onde caem as criações feitas fora de um projeto. */
export const PERSONAL_PROJECT = 'projeto-pessoal';
/** Nome de nascença do Space que todo projeto tem. */
export const MAIN_SPACE = 'Space principal';
export interface StudioProject {
  id: string; name: string; client: string; folder: string; updatedAt: string; naming: string;
  images: number; videos: number; audios: number; cover?: { url: string; kind: 'image' | 'video' };
  credits: number; usd: number; spaces: StudioSpace[];
  color: string; pinned: boolean; folders: string[];
}
export interface StudioSpace { id: string; name: string; updatedAt: string; status: FileStatus; cover?: { url: string; kind: 'image' | 'video' }; nodes: number }
export interface TrashItem { id: string; kind: 'file' | 'project' | 'space'; name: string; client: string; project: string; deletedAt: string; bytes?: number; media?: StudioFile['kind']; url?: string }
export interface StudioOverview { version: string; workspace: string; clients: string[]; projects: StudioProject[] }

export const PROJECT_COLORS = ['#FF1F5A', '#7C5CFF', '#17C3B2', '#3D5A99', '#F5C518', '#A8503C', '#FF7A1A', '#4ADE80', '#60A5FA', '#E5E5E5'] as const;
/** Sem cor escolhida, projetos do mesmo cliente saem com a mesma cor. */
export function clientColor(client: string) { let sum = 0; for (const char of client) sum = (sum * 31 + char.codePointAt(0)!) >>> 0; return PROJECT_COLORS[sum % PROJECT_COLORS.length]; }
export const NO_CLIENT = 'Sem cliente';
export const DEFAULT_NAMING = '{titulo}_v{versao}_{modelo}_{id}';
export const NAMING_TOKENS = ['titulo', 'versao', 'modelo', 'data', 'projeto', 'cliente', 'id'] as const;
const FILE_URL = /^\/api\/projects\/([a-zA-Z0-9][a-zA-Z0-9_-]{0,100})\/files\/((?:Imagens|Videos|Audios|Referencias)(?:\/[^/?#\s"'<>`\\)]+){1,4})$/;
export function parseFileUrl(value: string) {
  const match = FILE_URL.exec(value);
  if (!match) return null;
  try { return { projectId: match[1], path: match[2].split('/').map(decodeURIComponent).join('/') }; } catch { return null; }
}
export function fileUrl(projectId: string, path: string) {
  const encode = (part: string) => encodeURIComponent(part).replace(/['()]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `/api/projects/${projectId}/files/${path.split('/').map(encode).join('/')}`;
}
export function slug(value: string, max = 48) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '') || 'sem-titulo';
}
/** Título curto a partir do prompt, como o Magnific faz quando a cena não tem nome. */
export function titleFromPrompt(prompt: string) { return prompt.replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ').slice(0, 60) || 'Sem título'; }
