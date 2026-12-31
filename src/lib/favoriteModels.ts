/** Modelos favoritos, guardados neste computador. A chave é a do modelo, então vale em qualquer provedor. */
const KEY = 'estudio-modelos-favoritos';
export function favoriteModels(): string[] {
  try { const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(saved) ? saved.filter((item): item is string => typeof item === 'string') : []; } catch { return []; }
}
export function toggleFavoriteModel(key: string): string[] {
  const saved = favoriteModels(), next = saved.includes(key) ? saved.filter(item => item !== key) : [...saved, key];
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Vale até fechar a janela. */ }
  return next;
}
