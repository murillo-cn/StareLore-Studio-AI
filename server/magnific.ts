import { readFileSync } from 'node:fs';
import type { Cost } from '../shared/studio.js';
import type { CatalogModel } from '../shared/modelCatalog.js';
import type { GenerationRequest } from './providers.js';
import { mentionsIn, writeMentions } from '../shared/mentions.js';
import { HttpError } from './errors.js';

type Json = Record<string, unknown>;
const record = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const invalid = (message: string, code = 'invalid_model_input'): never => { throw new HttpError(400, message, code); };
export interface MagnificModel { id: string; name: string; kind: 'image' | 'video'; aspectRatios: string[]; resolutions: string[]; durations?: number[]; audio?: boolean; frames?: boolean; references: number; needsImage?: boolean }

// Tirado da documentação da API v2; ver `source` e `verifiedAt` no arquivo.
const catalog = JSON.parse(readFileSync(new URL('./magnific-catalog.json', import.meta.url), 'utf8')) as { verifiedAt: string; models: MagnificModel[] };
export const magnificModels = (kind: string) => ({ models: catalog.models.filter(model => model.kind === kind).map(describeMagnific), source: 'cached', verifiedAt: catalog.verifiedAt });

function describeMagnific(model: MagnificModel): CatalogModel {
  const image = model.references > 0 || !!model.frames;
  return {
    id: model.id, name: model.name, canonicalId: model.name, provider: 'magnific', kind: model.kind, supported: true,
    capabilities: {
      requiredInputs: model.needsImage ? ['references'] : [], referenceFields: image ? ['references'] : [], aspectRatios: model.aspectRatios, resolutions: model.resolutions, counts: [1],
      ...(model.kind === 'video' ? { durations: model.durations, audio: model.audio } : {}),
      defaults: { ...(model.resolutions.includes('720p') ? { resolution: '720p' } : {}), ...(model.audio ? { generateAudio: true } : {}), ...(model.durations?.includes(5) ? { duration: 5 } : {}) },
    },
  };
}
export function selectMagnific(id: string, kind: string) { return catalog.models.find(model => model.id === id && model.kind === kind) ?? invalid('Selecione um modelo do catálogo Magnific.', 'unsupported_model'); }
export const magnificPath = (model: MagnificModel) => `/v2/${model.kind}s/generate/${model.id}`;

export function buildMagnificInput(model: MagnificModel, input: GenerationRequest): Json {
  if (input.count !== 1) invalid('Este modelo gera uma saída por solicitação.', 'unsupported_count');
  const cited = mentionsIn(input.prompt).length > 0 && input.references.length <= model.references, body: Json = { prompt: writeMentions(input.prompt, 'magnific', model.id) }, choose = (choices: string[], value: string, message: string) => choices.find(choice => choice.toLowerCase() === value.toLowerCase()) ?? invalid(message);
  if (model.aspectRatios.length) body.aspect_ratio = choose(model.aspectRatios, input.aspectRatio, 'Esta proporção não é aceita pelo modelo selecionado. Escolha uma proporção disponível.');
  if (model.resolutions.length && !(input.resolution === '1K' && !model.resolutions.includes('1k'))) body.resolution = choose(model.resolutions, input.resolution, 'Esta resolução não é aceita pelo modelo selecionado. Escolha uma resolução disponível.');
  if (model.kind === 'video') {
    const seconds = input.duration ?? (model.durations!.includes(5) ? 5 : model.durations![0]);
    if (!model.durations!.includes(seconds)) invalid('Esta duração não é aceita pelo modelo selecionado.');
    body.duration = seconds;
    if (model.audio && input.generateAudio !== undefined) body.with_sound_effects = input.generateAudio;
  }
  const images = input.references.map(reference => reference.startsWith('data:') ? { type: 'image', base64: reference } : { type: 'image', url: reference }), count = images.length;
  if (!count) { if (model.needsImage) invalid('Conecte uma referência de imagem para usar este modelo.', 'missing_references'); return body; }
  // Uma imagem abre o vídeo; várias viram referências quando o modelo aceita, ou primeiro e último quadro.
  if (model.kind === 'video' && model.frames && !cited && (count === 1 || count === 2 && !model.references)) body.keyframes = { start: images[0], ...(images[1] ? { end: images[1] } : {}) };
  else if (count <= model.references) body.references = images;
  else invalid(model.references || model.frames ? `Este modelo aceita no máximo ${model.references || 2} referências.` : 'Este modelo não aceita referências de imagem.', 'unsupported_references');
  if (input.references.filter(reference => reference.startsWith('data:')).length > 6) invalid('O Magnific aceita até 6 imagens do computador por pedido.', 'unsupported_references');
  return body;
}

/** Resposta de `?dry_run=true`: o pedido passa pelas mesmas checagens e nada é cobrado. */
export function magnificCost(payload: Json): Cost | null {
  const data = record(payload.data), credits = number(record(payload.meta).credits) ?? number(data.credits);
  return credits === undefined ? null : { credits, estimated: data.certainty !== undefined && data.certainty !== 'exact' };
}
/** Tabela `GET /v2/credit-prices`, para quando o pedido só pode ser simulado com a imagem dentro. */
export function magnificTablePrice(payload: Json, path: string, body: Json): Cost | null {
  const endpoints = record(payload.data).endpoints, entry = Array.isArray(endpoints) ? endpoints.map(record).find(item => item.path === path) : undefined;
  if (!entry) return null;
  const settings: Json = { ...record(entry.defaults), ...body };
  const variant = (Array.isArray(entry.variants) ? entry.variants.map(record) : []).find(item => Array.isArray(item.when) && item.when.map(record).every(rule => rule.op === 'equals' && settings[String(rule.param)] === rule.value));
  const credits = number((variant ?? entry).credits), quantity = record(entry.quantity);
  if (credits === undefined) return null;
  const units = entry.quantity ? Number(settings[String(quantity.from_param)] ?? quantity.default) : 1;
  return Number.isFinite(units) ? { credits: Math.round(credits * units * 100) / 100, estimated: false } : null;
}

export function magnificCreation(payload: Json): Json {
  const data = Array.isArray(payload.data) ? record(payload.data[0]) : record(payload.data);
  return { id: data.creation_id, status: data.status, images: typeof data.url === 'string' ? [{ url: data.url }] : [] };
}
