import type { Cost } from '../shared/studio.js';
import type { GenerationRequest } from './providers.js';
import { editsVideo } from './openrouter.js';

type Json = Record<string, unknown>;
const record = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
const usd = (value: number): Cost | null => value > 0 ? { usd: Math.round(value * 10000) / 10000, estimated: true } : null;
// Área aproximada de cada qualidade. Modelos cobrados por token usam largura × altura × 24 quadros ÷ 1024 por segundo.
const PIXELS: Record<string, number> = { '480p': 864 * 480, '720p': 1280 * 720, '1080p': 1920 * 1080, '4k': 3840 * 2160 };

/** Preço de tabela. O valor cobrado de verdade chega com o resultado e substitui este. */
export function openRouterVideoCost(skus: unknown, input: GenerationRequest): Cost | null {
  const table = record(skus), films = input.videos?.length ?? 0, seconds = films && editsVideo(input.model) ? input.videoSeconds : input.duration ?? 5, quality = input.resolution.toLowerCase(), sound = input.generateAudio === false ? '_without_audio' : '_with_audio', images = input.references.length, guided = images + films + (input.audios?.length ?? 0) > 0;
  if (!seconds) return null;
  const value = (key: string) => { const amount = table[key] === undefined ? NaN : Number(table[key]); return Number.isFinite(amount) ? key.startsWith('cents_') ? amount / 100 : amount : undefined; };
  const first = (base: string) => [`${base}${sound}_${quality}`, `${base}${sound}`, `${base}_${quality}`, base].map(value).find(amount => amount !== undefined);
  // Alguns cobram também os segundos do vídeo que entra.
  const entry = films ? [`input_video_seconds_${quality}`, 'input_video_seconds', 'video_input_seconds'].map(value).find(amount => amount !== undefined) : undefined;
  if (entry !== undefined && !input.videoSeconds) return null;
  const extra = (entry ?? 0) * (input.videoSeconds ?? 0) + images * (value('cents_per_image_input') ?? value('reference_input_images') ?? value('reference_images') ?? 0);
  for (const base of ['duration_seconds', 'cents_per_second_output', 'cents_per_video_output_second', 'video_output_seconds']) {
    const rate = (guided ? first(`reference_${base}`) : undefined) ?? first(base);
    if (rate !== undefined) return usd(Math.max(rate * seconds, value('minimum_cents_per_generation') ?? 0) + extra);
  }
  // Tarifas com a qualidade no meio do nome (…_low_720p, …_high_720p): sem escolher o nível, vale a maior.
  const tiers = Object.keys(table).filter(key => key.startsWith(guided ? 'cents_per_second_reference_' : 'cents_per_second_output_') && key.endsWith(`_${quality}`)).map(value).filter((amount): amount is number => amount !== undefined);
  if (tiers.length) return usd(Math.max(...tiers) * seconds + extra);
  const filmed = films ? value(`video_tokens_${quality}_with_video_input`) ?? value('video_tokens_with_video_input') : undefined;
  if (filmed !== undefined) return input.videoSeconds && PIXELS[quality] ? usd(filmed * PIXELS[quality] * 24 * (seconds + input.videoSeconds) / 1024 + extra) : null;
  const token = first('video_tokens'), pixels = PIXELS[quality];
  return token !== undefined && pixels ? usd(token * pixels * 24 * seconds / 1024 + extra) : null;
}

// Tokens por imagem publicados pelo Google. Nos outros modelos por token não há número oficial: melhor não inventar.
const IMAGE_TOKENS: [RegExp, Record<string, number>][] = [
  [/gemini-2\.5-flash-image/, { '1k': 1290 }],
  [/gemini-3-pro-image/, { '1k': 1120, '2k': 1120, '4k': 2000 }],
  [/gemini-3\.1-flash-image/, { '512': 747, '1k': 1120, '2k': 1680, '4k': 2520 }],
];
export function openRouterImageCost(payload: Json, input: GenerationRequest): Cost | null {
  const data = record(payload.data ?? payload), endpoint = Array.isArray(data.endpoints) ? record(data.endpoints[0]) : {}, pricing = Array.isArray(endpoint.pricing) ? endpoint.pricing.map(record) : [], quality = input.resolution.toLowerCase();
  const output = pricing.filter(item => item.billable === 'output_image' && item.unit === 'image'), exact = output.find(item => item.variant === quality), plain = output.find(item => item.variant === undefined);
  // Variantes "low_1k", "high_1k": o pedido não escolhe o nível, então mostra a mais cara desta qualidade.
  const tiers = output.filter(item => String(item.variant ?? '').endsWith(`_${quality}`)).sort((a, b) => Number(b.cost_usd) - Number(a.cost_usd));
  // Com variantes que não sei ligar à qualidade escolhida, é melhor não dar preço do que dar um errado.
  const chosen = exact ?? tiers[0] ?? (output.length === 1 || quality === '1k' ? plain : undefined);
  if (!chosen) {
    const rate = (billable: string, unit: string) => { const found = pricing.find(item => item.billable === billable && item.unit === unit && item.variant === undefined); return found && Number(found.cost_usd); };
    // Sem escolha de tamanho, a saída tem cerca de 1 megapixel.
    const area = rate('output_image', 'megapixel');
    if (area !== undefined) return usd(area * input.count + (rate('input_image', 'megapixel') ?? 0) * input.references.length);
    const token = rate('output_image', 'token'), tokens = IMAGE_TOKENS.find(([name]) => name.test(input.model))?.[1][quality];
    return token !== undefined && tokens ? usd(token * tokens * input.count) : null;
  }
  const reference = Number(pricing.find(item => item.billable === 'input_image' && item.unit === 'image' && item.variant === undefined)?.cost_usd ?? 0);
  return usd(Number(chosen.cost_usd) * input.count + reference * input.references.length);
}
