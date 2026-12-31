import type { Cost } from '../shared/studio.js';
import { HttpError } from './errors.js';

type Json = Record<string, unknown>;
const amount = (value: unknown) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : undefined;
const usd = (value: number): Cost => ({ usd: Math.round(value * 10000) / 10000, estimated: true });
const SIZES: Record<string, number> = { '480p': 480, '720p': 720, '1080p': 1080, '4k': 2160 };
export const byUsage = (provider: string) => new HttpError(422, `O ${provider} cobra este modelo por uso e não informa o valor antes. O preço exato aparece depois de gerar.`, 'price_by_usage');

/** Tarifas por qualidade escritas em texto: "720p: $0.10", "$0.15 at 720p" ou "(480p / 720p): $0.05 / $0.10". */
export function ratesIn(text: string): Record<string, number> {
  const rates: Record<string, number> = {}, set = (quality: string, value: string) => { rates[quality.toLowerCase()] ??= Number(value); };
  for (const [, quality, value] of text.matchAll(/\b(\d{3,4}p|[248]K)\b(?: draft)?\s*[:—–]?\s*(?:output costs\s*)?\$([\d.]*\d)/gi)) set(quality, value);
  for (const [, value, quality] of text.matchAll(/\$([\d.]*\d) at (\d{3,4}p|[248]K)\b/gi)) set(quality, value);
  return rates;
}

/**
 * Quando o valor depende das opções, o Higgsfield responde com a tabela em texto.
 * Só dá preço quando a frase diz exatamente qual tarifa vale; na dúvida, devolve null.
 */
export function priceFromText(text: string, body: Json, videoSeconds?: number): Cost | null {
  const quality = String(body.resolution ?? (body.mode === 'std' ? '720p' : body.mode === 'pro' ? '1080p' : body.mode ?? '')).toLowerCase();
  const films = (Array.isArray(body.video_urls) ? body.video_urls.length : 0) + (body.video_url ? 1 : 0), output = amount(body.duration);
  const sound = body.sound === undefined ? body.generate_audio !== false : body.sound === 'on';
  const pick = (rates: Record<string, number>) => { const values = Object.values(rates); return rates[quality] ?? (values.length === 1 && !quality ? values[0] : undefined); };

  // Por token de vídeo: largura × altura × 24 quadros ÷ 1024 por segundo.
  const token = /each 1,000 video tokens cost \$([\d.]*\d) without video input or \$([\d.]*\d) with/i.exec(text);
  if (token) {
    const height = SIZES[quality], [w, h] = String(body.aspect_ratio ?? '16:9').split(':').map(Number);
    if (!height || !w || !h || !output || films && !videoSeconds) return null;
    // As saídas de uma mesma qualidade têm quase a mesma área em qualquer proporção.
    const pixels = height * height * 16 / 9;
    return usd((output + (films ? videoSeconds! : 0)) * pixels * 24 / 1024 / 1000 * Number(token[films ? 2 : 1]));
  }
  if (/per 1M tokens/i.test(text)) {
    const example = /public estimate of \$([\d.]*\d) per image/i.exec(text);
    return example ? usd(Number(example[1]) * (amount(body.batch_size) ?? 1)) : null;
  }

  // "input video $a / $b; output video $c / $d": cobra o vídeo que entra e o que sai.
  const split = /by resolution \(([^)]+)\): input video ([^;]+); output video ([^.]*(?:\.\d[^.]*)*)/i.exec(text);
  if (split) {
    const names = split[1].split('/').map(name => name.trim().toLowerCase()), values = (part: string) => [...part.matchAll(/\$([\d.]*\d)/g)].map(match => Number(match[1])), at = names.indexOf(quality);
    const four = /4K costs \$([\d.]*\d) per input video second plus \$([\d.]*\d) per SDR(?: or \$([\d.]*\d) per HDR)?/i.exec(text);
    const input = quality === '4k' && four ? Number(four[1]) : values(split[2])[at], rate = quality === '4k' && four ? Number(body.dynamic_range === 'hdr' && four[3] ? four[3] : four[2]) : values(split[3])[at];
    const seconds = /output seconds equal the measured source/i.test(text) ? videoSeconds : output;
    if (input === undefined || rate === undefined || !seconds || films && !videoSeconds) return null;
    return usd((films ? videoSeconds! : 0) * input + seconds * rate);
  }

  // Quem manda na duração cobrada: o vídeo de origem ou o que foi pedido.
  const source = /(?:billed duration is|output seconds equal) the (?:measured )?(?:source|motion-reference) video duration|source duration is rounded up|edited video duration is determined from the primary input video/i.test(text);
  const capped = /capped at (\d+) seconds/i.exec(text);
  let seconds = source ? videoSeconds === undefined ? undefined : Math.min(/rounded up/i.test(text) ? Math.ceil(videoSeconds) : Math.round(videoSeconds) || 1, Number(capped?.[1] ?? Infinity)) : output;
  if (/total measured input video seconds \+ output seconds/i.test(text)) seconds = films && !videoSeconds ? undefined : (seconds ?? 0) + (films ? videoSeconds! : 0) || undefined;
  // Sem duração escolhida, o vídeo que sai acompanha o de referência.
  if (output === undefined && films && !source) seconds = videoSeconds;
  if (!seconds) return null;
  const images = Array.isArray(body.image_urls) ? body.image_urls.length : 0, extra = /first five reference images are included; each additional reference image costs \$([\d.]*\d)/i.exec(text);
  const billed = /without input video, \$([\d.]*\d) per output second\. With input video, \$([\d.]*\d) per billable second\. Billable duration = output duration \+ max/i.exec(text), flat = /^USD ([\d.]*\d)\/sec/i.exec(text.trim());
  if (billed) return Object.keys(ratesIn(text)).length || !new RegExp(`^${quality}: without`, 'im').test(text) ? null : films ? videoSeconds ? usd((seconds + Math.max(videoSeconds, seconds)) * Number(billed[2])) : null : usd(seconds * Number(billed[1]));

  let rate: number | undefined = flat ? Number(flat[1]) : undefined;
  const row = new RegExp(`\\|[^|\\n]*\\b${quality}\\b[^|\\n]*\\|\\s*\\$([\\d.]*\\d)\\s*\\|\\s*\\$([\\d.]*\\d)`, 'i').exec(text), audio = /audio off \([^)]*\):\s*\$([\d.]*\d); audio on \([^)]*\):\s*\$([\d.]*\d)/i.exec(text), variants = /without video input:([\s\S]+?)with video input:([\s\S]+)/i.exec(text);
  if (rate !== undefined) { /* tarifa única */ }
  else if (/\| Audio off \| Audio on \|/i.test(text)) rate = row ? Number(row[sound ? 2 : 1]) : undefined;
  else if (audio) rate = Number(audio[sound ? 2 : 1]);
  else if (variants) rate = pick(ratesIn(variants[films ? 2 : 1]));
  else rate = pick(ratesIn(text));
  if (rate === undefined) return null;
  const hdr = body.dynamic_range === 'hdr' ? /HDR adds \$([\d.]*\d) per second of output video at 1080p or \$([\d.]*\d) at 4K/i.exec(text) : null;
  return usd((rate + (hdr ? Number(hdr[quality === '4k' ? 2 : 1]) : 0)) * seconds + (extra ? Math.max(0, images - 5) * Number(extra[1]) : 0));
}

export function higgsfieldCost(result: Json, body: Json, videoSeconds?: number): Cost {
  const credits = amount(result.credits), value = amount(result.usd);
  if (credits !== undefined || value !== undefined) return { ...(credits === undefined ? {} : { credits }), ...(value === undefined ? {} : { usd: value }), estimated: true };
  const text = typeof result.pricing_description === 'string' ? result.pricing_description : '', cost = priceFromText(text, body, videoSeconds);
  if (cost) return cost;
  if ((body.video_url || body.video_urls) && !videoSeconds) throw new HttpError(422, 'O preço depende da duração do vídeo de referência, que ainda não foi lida.', 'price_needs_length');
  throw byUsage('Higgsfield');
}
