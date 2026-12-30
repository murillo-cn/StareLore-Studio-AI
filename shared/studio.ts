export const CATEGORIES = ['Imagens', 'Videos', 'Audios', 'Referencias'] as const;
export type Category = typeof CATEGORIES[number];
export type FileStatus = 'none' | 'review' | 'progress' | 'approved' | 'rejected';
export type StudioMode = 'imagem' | 'video' | 'cinema' | 'space';
export interface Cost { credits?: number; usd?: number; estimated: boolean }
export interface GenerationRecord {
  id: string; createdAt: string; status: 'gerando' | 'pronto' | 'erro' | 'cancelado'; kind: 'image' | 'video';
  provider: 'higgsfield' | 'openrouter'; model: string; title: string; version: number;
  /** Texto enviado ao modelo. `basePrompt` é o que a pessoa digitou, sem a direção do Cinema. */
  prompt: string; basePrompt: string; mode: StudioMode; choices: Record<string, string>;
  aspectRatio: string; resolution: string; duration?: number; generateAudio?: boolean; count: number;
  references: string[]; folder?: string; spaceId?: string; nodeId?: string;
  cost?: Cost; files: string[]; pending?: { url: string; index: number }[]; error?: string;
}
export interface StudioFile {
  /** Caminho dentro da pasta do projeto, sempre com `/`. É a identidade do arquivo. */
  path: string; name: string; url: string; category: Category; folder?: string;
  kind: 'image' | 'video' | 'audio'; bytes: number; createdAt: string;
  favorite: boolean; status: FileStatus; projectId: string; projectName: string; client: string;
  generation?: GenerationRecord;
}
export interface StudioProject {
  id: string; name: string; client: string; folder: string; updatedAt: string; naming: string;
  images: number; videos: number; audios: number; cover?: { url: string; kind: 'image' | 'video' };
  credits: number; usd: number; spaces: { id: string; name: string }[];
}
export interface StudioOverview { version: string; workspace: string; clients: string[]; projects: StudioProject[] }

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
