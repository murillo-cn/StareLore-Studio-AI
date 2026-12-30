import { api } from '../../lib/api';
import type { Category, StudioFile } from '../../../shared/studio';

export const studio = <T,>(path: string, method = 'GET', body?: unknown) => api<T>(`/studio${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
export async function uploadFile(projectId: string, file: File, category?: Category): Promise<StudioFile> {
  const query = new URLSearchParams({ name: file.name || 'imagem colada.png', ...(category ? { category } : {}) });
  // O arquivo segue como stream, sem passar por base64: vídeo grande não trava a aba.
  return api<StudioFile>(`/studio/projects/${projectId}/files?${query}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
}
export const fileAction = <T = StudioFile,>(file: StudioFile, action: string, extra: object = {}) => studio<T>(`/projects/${file.projectId}/actions`, 'POST', { action, path: file.path, ...extra });
export const message = (error: unknown) => error instanceof Error ? error.message : 'Algo deu errado. Tente de novo.';
