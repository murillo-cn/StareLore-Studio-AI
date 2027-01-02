import { useEffect, useRef, useState } from 'react';
import { missingInput, type CatalogModel } from '../../../shared/modelCatalog';
import { mentionsIn } from '../../../shared/mentions';
import type { CanvasNode } from '../../../shared/project';
import type { Cost } from '../../../shared/studio';
import type { MentionMedia } from '../../components/MentionField';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { mediaInput } from '../../lib/videoLength';
import { money } from '../studio/options';

type Price = { cost: Cost | null; error?: string };
// Blocos iguais dividem a resposta, e só três consultas saem por vez: um Space grande não pode afogar o provedor.
const known = new Map<string, { until: number; price: Promise<Price> }>(), line: (() => void)[] = []; let busy = 0;
async function turn<T>(work: () => Promise<T>) { if (busy >= 3) await new Promise<void>(go => line.push(go)); else busy++; try { return await work(); } finally { const next = line.shift(); if (next) next(); else busy--; } }
function priceOf(key: string) {
  const saved = known.get(key); if (saved && saved.until > Date.now()) return saved.price;
  const entry = { until: Date.now() + 300_000, price: turn(async () => { const { films, sounds, ...body } = JSON.parse(key) as { films: string[]; sounds: string[] }; return api<Price>('/studio/estimate', { method: 'POST', body: JSON.stringify({ ...body, ...await mediaInput(films, sounds) }) }); }).catch((cause: unknown): Price => { entry.until = Date.now() + 20_000; return { cost: null, error: cause instanceof Error ? cause.message : undefined }; }) };
  known.set(key, entry); return entry.price;
}

/** Quanto o bloco vai gastar. Só consulta quando o bloco aparece na tela. */
export function NodePrice({ node, model, settings, media, prompt }: { node: CanvasNode; model?: CatalogModel; settings: Pick<CanvasNode, 'aspectRatio' | 'resolution' | 'count' | 'duration' | 'generateAudio'>; media: MentionMedia[]; prompt: string }) {
  const { t } = useI18n(), place = useRef<HTMLElement>(null), [seen, setSeen] = useState(false), [state, setState] = useState<{ key: string; price: Price } | null>(null);
  const references = media.filter(item => item.kind === 'image').map(item => item.url), films = media.filter(item => item.kind === 'video').map(item => item.url).slice(0, 10), sounds = media.filter(item => item.kind === 'audio').map(item => item.url).slice(0, 10), film = node.kind === 'video';
  // O texto não muda o preço, mas citar uma imagem muda o modo de envio.
  const key = JSON.stringify({ provider: node.provider, kind: node.kind, model: node.model, prompt: mentionsIn(prompt).length ? 'cena com @imagem1' : 'cena', aspectRatio: settings.aspectRatio, resolution: settings.resolution, count: 1, references, films, sounds, ...(film && settings.duration !== undefined ? { duration: settings.duration } : {}), ...(film && settings.generateAudio !== undefined ? { generateAudio: settings.generateAudio } : {}) });
  const waiting = !node.model || !!model && !!missingInput(model, references.length, films.length, sounds.length);
  useEffect(() => { const watch = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setSeen(true); }); if (place.current) watch.observe(place.current); return () => watch.disconnect(); }, []);
  useEffect(() => { if (!seen || waiting) return; let active = true; const timer = setTimeout(() => void priceOf(key).then(price => { if (active) setState({ key, price }); }), 350); return () => { active = false; clearTimeout(timer); }; }, [seen, waiting, key]);
  const price = state?.key === key ? state.price : null;
  return <small ref={place} className="node-price" title={price?.error ? t(price.error) : undefined}>{waiting ? '' : !price ? '…' : price.cost ? `${price.cost.estimated ? '≈ ' : ''}${money(price.cost, settings.count)}` : t('sem preço')}</small>;
}
