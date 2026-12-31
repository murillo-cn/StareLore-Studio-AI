/** Página em que a pessoa parou em cada Space. É da tela, não do projeto: não entra no arquivo salvo. */
const key = (projectId: string) => `estudio-space-pagina-${projectId}`;
export function lastPage(projectId: string): string | null { try { return localStorage.getItem(key(projectId)); } catch { return null; } }
export function rememberPage(projectId: string, page: string) { try { localStorage.setItem(key(projectId), page); } catch { /* Só volta na primeira página. */ } }
