import type { Cost } from '../shared/studio.js';
import type { AudioLimits, CatalogModel, VideoLimits } from '../shared/modelCatalog.js';
import type { GenerationRequest } from './providers.js';
import { mentionsIn, writeMentions } from '../shared/mentions.js';
import { HttpError } from './errors.js';

type Json = Record<string, unknown>;
const record = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const invalid = (message: string, code = 'invalid_model_input'): never => { throw new HttpError(400, message, code); };
export type VidLabModel = { id: string; name: string; kind: 'image' | 'video'; params: Json; limits?: unknown };

export function readVidLab(payload: Json): VidLabModel[] {
  if (!Array.isArray(payload.data)) throw new Error('Missing model catalog');
  return payload.data.map(record).filter(item => typeof item.id === 'string' && (item.kind === 'image' || item.kind === 'video')).map(item => ({ id: String(item.id), name: String(item.name ?? item.id), kind: item.kind as 'image' | 'video', params: record(item.params), ...(item.limits === undefined ? {} : { limits: item.limits }) }));
}

/** `videos` e `audios` recebem vários; alguns modelos só têm `video` ou `audio`, um arquivo. */
function mediaLimits(params: Json, one: 'video' | 'audio'): VideoLimits | undefined {
  const many = `${one}s`;
  if (!params[many] && !params[one]) return undefined;
  const field = record(params[many] ?? params[one]), file = record(field.file), seconds = record(file.seconds), types = strings(file.types);
  return { max: params[many] ? number(field.max) ?? 1 : 1, ...(record(params[one]).required === true || record(params[many]).required === true ? { min: 1 } : {}), mb: number(file.mb) ?? (one === 'video' ? 100 : 15), ...(types.length ? { types } : {}), ...(number(seconds.min) === undefined ? {} : { minSeconds: number(seconds.min) }), ...(number(seconds.max) === undefined ? {} : { maxSeconds: number(seconds.max) }), ...(number(seconds.total) === undefined ? {} : { totalSeconds: number(seconds.total) }) };
}
/** Regra publicada em `limits`: neste modelo o som não vale sozinho. */
const soundNeedsVisual = (limits: unknown) => Array.isArray(limits) && limits.map(record).some(limit => { const when = record(limit.when), then = record(limit.then); return number(record(when.audios).min) !== undefined && number(record(then.audios).max) === 0 && number(record(when.images).max) === 0; });
export function describeVidLab(model: VidLabModel): CatalogModel {
  const { params, kind } = model, values = (key: string) => strings(record(params[key]).values), duration = record(params.duration);
  const required = Object.keys(params).filter(key => record(params[key]).required === true), other = required.filter(key => !['prompt', 'images', 'duration', 'aspect_ratio', ...(kind === 'video' ? ['video', 'videos', 'audio', 'audios'] : [])].includes(key));
  const durations = Array.isArray(duration.values) ? duration.values.map(Number).filter(Number.isFinite) : [], sound = record(params.generate_audio).values, audio = Array.isArray(sound) && sound.length > 1;
  const videos = kind === 'video' ? mediaLimits(params, 'video') : undefined, sounds = kind === 'video' ? mediaLimits(params, 'audio') : undefined, audios: AudioLimits | undefined = sounds && { ...sounds, ...(soundNeedsVisual(model.limits) ? { needsVisual: true } : {}) }, supported = !other.length && 'prompt' in params, resolutions = values('resolution');
  return {
    id: model.id, name: model.name, canonicalId: model.name, provider: 'vidlab', kind, supported, ...(supported ? {} : { unavailableReason: 'Este fluxo exige entradas que o editor ainda não oferece.' }),
    capabilities: {
      requiredInputs: required.includes('images') ? ['images'] : [], referenceFields: params.images ? ['images'] : [], ...(videos ? { videoReferences: videos } : {}), ...(audios ? { audioReferences: audios } : {}), aspectRatios: values('aspect_ratio').filter(value => /^\d{1,2}:\d{1,2}$/.test(value)), resolutions, counts: [1],
      ...(kind === 'video' ? { durations, ...(number(duration.min) !== undefined && number(duration.max) !== undefined ? { durationRange: { min: number(duration.min), max: number(duration.max), step: 1 } } : {}), audio } : {}),
      defaults: { ...(resolutions.includes('720p') ? { resolution: '720p' } : {}), ...(audio ? { generateAudio: true } : {}), ...(kind === 'video' && durations.includes(5) || (number(duration.min) ?? 99) <= 5 ? { duration: 5 } : {}) },
    },
  };
}

export function buildVidLabInput(model: VidLabModel, input: GenerationRequest) {
  const info = describeVidLab(model), caps = info.capabilities!, params = model.params, body: Json = { prompt: writeMentions(input.prompt, 'vidlab', model.id) };
  if (!info.supported) invalid(info.unavailableReason!, 'unsupported_model');
  if (input.count !== 1) invalid('Este modelo gera uma saída por solicitação.', 'unsupported_count');
  const choose = (choices: string[], value: string, message: string) => choices.find(choice => choice.toLowerCase() === value.toLowerCase()) ?? invalid(message);
  // `1K` é o valor automático antigo do editor: sem essa opção no modelo, vale o padrão do provedor.
  if (caps.resolutions!.length && !(input.resolution === '1K' && !caps.resolutions!.includes('1k'))) body.resolution = choose(caps.resolutions!, input.resolution, 'Esta resolução não é aceita pelo modelo selecionado. Escolha uma resolução disponível.');
  if (caps.aspectRatios!.length) body.aspect_ratio = choose(caps.aspectRatios!, input.aspectRatio, 'Esta proporção não é aceita pelo modelo selecionado. Escolha uma proporção disponível.');
  if (params.duration) {
    const seconds = input.duration ?? caps.defaults?.duration ?? caps.durations?.[0] ?? caps.durationRange?.min, range = caps.durationRange;
    if (caps.durations?.length ? !caps.durations.includes(seconds as number) : range && (Number(seconds) < range.min! || Number(seconds) > range.max!)) invalid('Esta duração não é aceita pelo modelo selecionado.');
    body.duration = seconds;
  }
  if (caps.audio && input.generateAudio !== undefined) body.generate_audio = input.generateAudio;
  const videos = input.videos ?? [], limits = caps.videoReferences;
  if (videos.length) {
    if (!limits) invalid('Este modelo não aceita vídeo de referência.', 'unsupported_references');
    if (videos.length > limits!.max) invalid(`Este modelo aceita no máximo ${limits!.max} ${limits!.max === 1 ? 'vídeo' : 'vídeos'} de referência.`, 'unsupported_references');
    if (params.videos) body.videos = videos; else body.video = videos[0];
    // O Kling Omni não gera som quando parte de um vídeo e recusa o pedido com som ligado.
    if (body.generate_audio && Array.isArray(model.limits) && model.limits.map(record).some(limit => { const when = record(limit.when), off = record(limit.then).generate_audio; return Object.keys(when).length === 1 && Array.isArray(when.video) && when.video[0] === true && Array.isArray(off) && off[0] === false; })) body.generate_audio = false;
    // Sem isto o preço supõe que cada vídeo dura o mesmo que o resultado.
    if (input.videoSeconds && strings(record(params.extra).keys).includes('video_seconds')) body.extra = { video_seconds: Math.ceil(input.videoSeconds) };
  }
  else if (limits?.min) invalid('Este modelo parte de um vídeo. Adicione um vídeo de referência.', 'missing_references');
  const audios = input.audios ?? [], sound = caps.audioReferences;
  if (audios.length) {
    if (!sound) invalid('Este modelo não aceita áudio de referência.', 'unsupported_references');
    if (audios.length > sound!.max) invalid(`Este modelo aceita no máximo ${sound!.max} ${sound!.max === 1 ? 'áudio' : 'áudios'} de referência.`, 'unsupported_references');
    if (sound!.needsVisual && !videos.length && !input.references.length) invalid('Neste modelo o áudio precisa de uma imagem ou de um vídeo junto.', 'missing_references');
    if (params.audios) body.audios = audios; else body.audio = audios[0];
  } else if (sound?.min) invalid('Este modelo parte de um áudio. Adicione um áudio de referência.', 'missing_references');
  const count = input.references.length, max = number(record(params.images).max) ?? 16;
  if (!count) { if (caps.requiredInputs!.length) invalid('Conecte uma referência de imagem para usar este modelo.', 'missing_references'); return { model: model.id, input: body }; }
  if (!params.images) invalid('Este modelo não aceita referências de imagem.', 'unsupported_references');
  if (count <= max) {
    body.images = input.references;
    const modes = strings(record(params.image_mode).values), mode = count === 1 && !videos.length && !audios.length && !mentionsIn(input.prompt).length ? 'first_frame' : 'reference';
    if (modes.includes(mode)) body.image_mode = mode;
  } else if (count === 2 && max === 1 && params.end_image && !videos.length && !audios.length) { body.images = [input.references[0]]; body.end_image = input.references[1]; }
  else invalid(`Este modelo aceita no máximo ${max} ${max === 1 ? 'referência' : 'referências'}.`, 'unsupported_references');
  return { model: model.id, input: body };
}

export function vidLabCost(payload: Json): Cost | null {
  const data = record(payload.data), usd = number(data.price_usd);
  return usd === undefined ? null : { usd, estimated: number(data.up_to_usd) !== undefined };
}

/** Mesmo formato das outras respostas: status, images/video e o valor cobrado. */
export function vidLabResult(payload: Json): Json {
  const data = record(payload.data), status = String(data.status), outputs = Array.isArray(data.outputs) ? data.outputs.map(record) : [];
  if (status === 'failed') { const detail = record(data.error).message; throw new HttpError(422, `O VidLab não concluiu esta geração e não cobrou por ela.${typeof detail === 'string' ? ` ${detail.replace(/https?:\/\/\S+/g, '').slice(0, 240)}` : ''}`, 'generation_failed'); }
  return { id: data.id, status: status === 'succeeded' ? 'completed' : status, images: outputs.map(output => ({ url: output.url })), ...(number(data.price_usd) === undefined ? {} : { usage: { cost: data.price_usd } }) };
}
