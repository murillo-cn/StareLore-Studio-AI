import type { Cost } from '../shared/studio.js';
import type { GenerationRequest } from './providers.js';

type Json = Record<string, unknown>;
const record = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
const usd = (value: number): Cost | null => value > 0 ? { usd: Math.round(value * 10000) / 10000, estimated: true } : null;
// Área aproximada de cada qualidade. Modelos cobrados por token usam largura × altura × 24 quadros ÷ 1024 por segundo.
const PIXELS: Record<string, number> = { '480p': 864 * 480, '720p': 1280 * 720, '1080p': 1920 * 1080, '4k': 3840 * 2160 };

/** Preço de tabela. O valor cobrado de verdade chega com o resultado e substitui este. */
export function openRouterVideoCost(skus: unknown, input: GenerationRequest): Cost | null {
  const table = record(skus), seconds = input.duration ?? 5, quality = input.resolution.toLowerCase(), sound = input.generateAudio === false ? '_without_audio' : '_with_audio', images = input.references.length;
  const value = (key: string) => { const amount = table[key] === undefined ? NaN : Number(table[key]); return Number.isFinite(amount) ? key.startsWith('cents_') ? amount / 100 : amount : undefined; };
  const first = (base: string) => [`${base}${sound}_${quality}`, `${base}${sound}`, `${base}_${quality}`, base].map(value).find(amount => amount !== undefined);
  const extra = images * (value('cents_per_image_input') ?? value('reference_input_images') ?? value('reference_images') ?? 0);
  for (const base of ['duration_seconds', 'cents_per_second_output', 'cents_per_video_output_second', 'video_output_seconds']) {
    const rate = (images ? first(`reference_${base}`) : undefined) ?? first(base);
    if (rate !== undefined) return usd(Math.max(rate * seconds, value('minimum_cents_per_generation') ?? 0) + extra);
  }
  const token = first('video_tokens'), pixels = PIXELS[quality];
  return token !== undefined && pixels ? usd(token * pixels * 24 * seconds / 1024 + extra) : null;
}

export function openRouterImageCost(payload: Json, input: GenerationRequest): Cost | null {
  const data = record(payload.data ?? payload), endpoint = Array.isArray(data.endpoints) ? record(data.endpoints[0]) : {}, pricing = Array.isArray(endpoint.pricing) ? endpoint.pricing.map(record) : [], quality = input.resolution.toLowerCase();
  const output = pricing.filter(item => item.billable === 'output_image' && item.unit === 'image'), exact = output.find(item => item.variant === quality), plain = output.find(item => item.variant === undefined);
  // Com variantes que não sei ligar à qualidade escolhida, é melhor não dar preço do que dar um errado.
  const chosen = exact ?? (output.length === 1 || quality === '1k' ? plain : undefined);
  if (!chosen) return null;
  const reference = Number(pricing.find(item => item.billable === 'input_image' && item.unit === 'image' && item.variant === undefined)?.cost_usd ?? 0);
  return usd(Number(chosen.cost_usd) * input.count + reference * input.references.length);
}
