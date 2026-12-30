import { useSyncExternalStore } from 'react';

/** Duas caras do mesmo programa. A cor de cada uma pode ser trocada em Configurações › Aparência. */
export const BRANDS = { estudio: { name: 'Estúdio IA', accent: '#D1FE17' }, starelore: { name: 'StareLore Studio', accent: '#FF1F5A' } } as const;
export type Brand = keyof typeof BRANDS;
export interface Theme { brand: Brand; accents: Record<Brand, string> }
export const SWATCHES = ['#D1FE17', '#FF1F5A', '#7C5CFF', '#60A5FA', '#17C3B2', '#4ADE80', '#F5C518', '#FF7A1A', '#E5E5E5'];
const KEY = 'estudio-aparencia', HEX = /^#[0-9a-f]{6}$/i;

const channels = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));
function luminance(hex: string) { const [red, green, blue] = channels(hex).map(value => { const part = value / 255; return part <= .04045 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4; }); return .2126 * red + .7152 * green + .0722 * blue; }
const contrast = (a: number, b: number) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
/** Texto que se lê em cima da cor, e a versão da cor que se lê como texto no fundo escuro. */
export function shades(accent: string) {
  const own = luminance(accent), surface = luminance('#1f1f20'); let text = accent;
  for (let step = 1; step <= 10 && contrast(luminance(text), surface) < 4; step++) text = `#${channels(accent).map(value => Math.round(value + (255 - value) * step / 10).toString(16).padStart(2, '0')).join('')}`;
  return { on: contrast(own, luminance('#0A0A0B')) >= contrast(own, 1) ? '#0A0A0B' : '#FFFFFF', text };
}
export function parseTheme(saved: string | null, before: boolean): Theme {
  let value: Partial<Theme> | null = null; try { value = JSON.parse(saved ?? 'null') as Partial<Theme> | null; } catch { /* Volta ao padrão. */ }
  const accent = (brand: Brand) => { const color = value?.accents?.[brand]; return typeof color === 'string' && HEX.test(color) ? color : BRANDS[brand].accent; };
  // Instalação nova abre como Estúdio IA. Quem já usava a versão Starelore continua nela.
  return { brand: value?.brand === 'estudio' || value?.brand === 'starelore' ? value.brand : before ? 'starelore' : 'estudio', accents: { estudio: accent('estudio'), starelore: accent('starelore') } };
}
function read(): Theme { try { return parseTheme(localStorage.getItem(KEY), localStorage.getItem('starelore-abas') !== null); } catch { return parseTheme(null, false); } }

let current = parseTheme(null, false); const listeners = new Set<() => void>();
function apply(next: Theme) {
  current = next; const accent = next.accents[next.brand], { on, text } = shades(accent), root = document.documentElement;
  root.dataset.brand = next.brand; root.style.setProperty('--accent', accent); root.style.setProperty('--on-accent', on); root.style.setProperty('--accent-text', text);
  document.querySelector('link[rel=icon]')?.setAttribute('href', next.brand === 'starelore' ? '/assets/estudio.svg' : `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" rx="15" fill="${accent}"/></svg>`)}`);
  listeners.forEach(listener => listener());
}
export function setTheme(next: Theme) { try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Vale só nesta janela. */ } apply(next); }
/** Antes da primeira tela, para não piscar outra cor. As abas de Space e Motion acompanham pelo evento de storage. */
export function startTheme() { setTheme(read()); document.title = BRANDS[current.brand].name; window.addEventListener('storage', event => { if (event.key === KEY) apply(read()); }); }
export function useTheme() { const theme = useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => current); return { ...theme, name: BRANDS[theme.brand].name, accent: theme.accents[theme.brand] }; }
