import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { providerSchema, type Provider } from './credentials.js';
import { HttpError } from './errors.js';
import { parseFileUrl, type Cost } from '../shared/studio.js';
import {HiggsfieldCatalog,buildHiggsfieldInput,describeHiggsfield,selectHiggsfield} from './higgsfield.js';
import {buildOpenRouterInput,describeOpenRouter,inlineMedia,type OpenRouterParameters} from './openrouter.js';
import {providerErrorMessage} from './providerErrors.js';
import { ASSISTANT_IDS, MAX_VIDEO_SECONDS, type CatalogModel, type VideoLimits } from '../shared/modelCatalog.js';
import type { Assistants } from './assistants.js';
import { buildMagnificInput, magnificCost, magnificCreation, magnificModels, magnificPath, magnificTablePrice, selectMagnific } from './magnific.js';
import { mentionsIn, missingMention } from '../shared/mentions.js';
import { byUsage, higgsfieldCost } from './higgsfieldPricing.js';
import { openRouterImageCost, openRouterVideoCost } from './openrouterPricing.js';
import { buildVidLabInput, describeVidLab, readVidLab, vidLabCost, vidLabResult, type VidLabModel } from './vidlab.js';

export const VIDEO_ASSET = /^\/api\/(?:projects\/([a-zA-Z0-9_-]+)\/)?assets\/([a-zA-Z0-9_-]+\.(?:mp4|mov|webm))$/;
export const AUDIO_ASSET = /^\/api\/(?:projects\/([a-zA-Z0-9_-]+)\/)?assets\/([a-zA-Z0-9_-]+\.(?:mp3|wav|m4a|ogg|aac|flac))$/;
export interface LocalMedia { path: string; size: number; mime: string }
export const generationSchema = z.object({
  provider: providerSchema,
  /** Motion escrito pelo Claude ou GPT já conectado no computador, sem chave de API. */
  assistant: z.enum(ASSISTANT_IDS).optional(),
  kind: z.enum(['image', 'video', 'motion']),
  model: z.string().min(1).max(200).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/).refine(value => !value.includes('..') && !value.includes('://')),
  prompt: z.string().trim().min(1).max(20000),
  aspectRatio: z.string().regex(/^(?:\d{1,2}:\d{1,2}|auto|adaptive)$/).default('16:9'),
  resolution: z.string().max(20).default('1K'),
  duration: z.number().finite().min(1).max(MAX_VIDEO_SECONDS).optional(),
  generateAudio: z.boolean().optional(),
  count: z.number().int().min(1).max(4).default(1),
  references: z.array(z.string().max(12_000_000).refine(value => /^https:\/\//.test(value) || /^data:image\/(png|jpeg|webp);base64,/.test(value) || /^\/api\/(?:projects\/[a-zA-Z0-9_-]+\/)?assets\/[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/.test(value) || /\.(png|jpe?g|webp)$/i.test(value) && parseFileUrl(value) !== null)).max(8).default([]),
  /** Vídeos de referência: endereço público ou arquivo de um projeto. */
  videos: z.array(z.string().max(4000).refine(value => /^https:\/\//.test(value) || VIDEO_ASSET.test(value) || /\.(mp4|mov|webm)$/i.test(value) && parseFileUrl(value) !== null, 'Use um vídeo MP4, MOV ou WebM como referência.')).max(10).optional(),
  /** Áudios de referência: voz, música ou som para o vídeo seguir. */
  audios: z.array(z.string().max(4000).refine(value => /^https:\/\//.test(value) || AUDIO_ASSET.test(value) || /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(value) && parseFileUrl(value) !== null, 'Use um áudio MP3, WAV, M4A, OGG, AAC ou FLAC como referência.')).max(10).optional(),
  /** Soma da duração desses vídeos: alguns provedores cobram por ela. */
  videoSeconds: z.number().finite().positive().max(3600).optional(),
  projectId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,100}$/).optional(),
  nodeId: z.string().max(100).optional(),
  requestId: z.string().uuid().optional(),
  studio: z.object({
    mode: z.enum(['imagem', 'video', 'cinema', 'space']).default('space'),
    basePrompt: z.string().max(20000).optional(),
    choices: z.record(z.string().max(40), z.string().max(80)).default({}),
    title: z.string().trim().max(120).optional(),
    folder: z.string().trim().max(200).optional(),
  }).optional(),
});
export type GenerationRequest = z.infer<typeof generationSchema>;
export interface ProviderAuthorization { header(provider: Provider): string }
export type Model = { id: string; name: string; provider: Provider; kind: string; canonicalId?:string; supported?:boolean; unavailableReason?:string; capabilities?: unknown };
type Json = Record<string, unknown>;

const curatedModels: Model[] = [
  { id: 'openai/gpt-image-1', name: 'GPT Image 1', provider: 'openrouter', kind: 'image' },
  { id: 'bytedance-seed/seedream-4.5', name: 'Seedream 4.5', provider: 'openrouter', kind: 'image' },
  { id: 'google/veo-3.1', name: 'Veo 3.1', provider: 'openrouter', kind: 'video' },
  { id: 'anthropic/claude-opus-5.5', name: 'Claude Opus 5.5', provider: 'openrouter', kind: 'motion' },
  { id: 'openai/gpt-6-astra', name: 'GPT-6 Astra', provider: 'openrouter', kind: 'motion' },
];

const MOTION_INSTRUCTIONS = 'You are a senior motion designer. Return ONLY a JSON MotionScene with id, name, width:1920, height:1080, fps:30, duration (seconds 1-30), background (CSS hex color), layers (1-40). Every layer has id, name, type (text|shape|orb|label), x,y,width,height,rotation:0,opacity:1,scale:1,color (hex), text optional, fontSize optional, fontWeight optional, radius optional, start:0, end:duration, ease (power2.out|power3.inOut|expo.out|none), keyframes [{time:0,x,y,scale,rotation,opacity},{time:duration,...}]. All numbers finite. Compose art-directed typography, tasteful gradients via orbs, precise timing, rich staggered choreography, readable contrast and polished transitions. Use a dark background and vibrant Onun pink #ff87f7. Use no external URLs, scripts, customCode, HTML or executable content. The engine will convert the declarative scene into HTML/CSS/GSAP and render locally.';

export async function limitedBody(response: Response, limit: number): Promise<Buffer> {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new HttpError(502, 'A resposta do provedor ultrapassou o limite local.', 'provider_response_too_large'); }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

function imageBytes(reference:string){
  const data=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(reference);
  if(!data)throw new HttpError(400,'A referência precisa ser uma imagem PNG, JPEG ou WebP.','invalid_reference');
  const bytes=Buffer.from(data[2],'base64');
  const signature=data[1]==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):data[1]==='image/jpeg'?bytes[0]===255&&bytes[1]===216:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
  if(!signature||bytes.length>25_000_000)throw new HttpError(400,'Referência inválida ou maior que 25 MB.','invalid_reference');
  return{mime:data[1],bytes};
}

const ORIGINS: Record<Provider, string> = { openrouter: 'https://openrouter.ai/api/v1', higgsfield: 'https://api.higgsfield.ai', magnific: 'https://api.magnific.com', vidlab: 'https://vidlab.ai/v1' };
/** Endereço de faz de conta: o preço depende das opções, não de qual imagem vai junto. */
const standIn = (reference: string, index: number) => reference.startsWith('https://') ? reference : `https://upload.higgsfield.ai/reference-${index}.png`;
const stoodIn = (input: GenerationRequest) => ({ ...input, references: input.references.map(standIn), ...(input.videos ? { videos: input.videos.map((video, index) => video.startsWith('https://') ? video : `https://upload.higgsfield.ai/reference-${index}.mp4`) } : {}), ...(input.audios ? { audios: input.audios.map((audio, index) => audio.startsWith('https://') ? audio : `https://upload.higgsfield.ai/reference-${index}.mp3`) } : {}) });

type OpenMedia = (url: string, kind: 'video' | 'audio') => Promise<LocalMedia>;
const FORMATS: Record<string, string> = { 'video/quicktime': 'MOV', 'audio/mpeg': 'MP3', 'audio/mp4': 'M4A' };
const asData = (mime: string, bytes: Buffer) => `data:${mime};base64,${bytes.toString('base64')}`;

export class Providers {
  private cache = new Map<string, { expires: number; models: Model[] }>();
  private openRouterParameters = new Map<string,OpenRouterParameters>();
  private openRouterPrices = new Map<string, unknown>();
  private vidlab?: { expires: number; models: VidLabModel[] };
  private quotes = new Map<string, { expires: number; cost: Promise<Cost | null> }>();
  private magnificPrices?: { expires: number; table: Json };
  private higgsfield:HiggsfieldCatalog;
  constructor(private credentials: ProviderAuthorization, private request: typeof fetch = fetch, private assistants?: Assistants) {this.higgsfield=new HiggsfieldCatalog();}

  async json(provider: Provider, path: string, method = 'GET', body?: unknown, signal?: AbortSignal, authenticated = true, extra: Record<string, string> = {}): Promise<Json> {
    const authorization = authenticated ? this.credentials.header(provider) : undefined;
    const response = await this.request(`${ORIGINS[provider]}${path}`, {
      method, redirect: 'error',
      headers: { 'Content-Type': 'application/json', ...(authorization ? { [provider === 'magnific' ? 'x-magnific-api-key' : 'Authorization']: authorization } : {}), ...(provider === 'openrouter' ? { 'X-Title': 'StareLore Studio' } : {}), ...extra },
      body: Buffer.isBuffer(body) ? new Uint8Array(body) : body ? JSON.stringify(body) : undefined,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(Buffer.isBuffer(body) ? 900_000 : 120_000)]) : AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      let errorBody: unknown;
      try { errorBody = JSON.parse((await limitedBody(response, 16_384)).toString('utf8')); } catch { /* Keep the original HTTP status if the error body is invalid or too large. */ }
      const message = providerErrorMessage(provider, response.status, errorBody, authorization);
      throw new HttpError(response.status >= 500 ? 502 : response.status, message, 'provider_error');
    }
    try { const data=await limitedBody(response,60_000_000); if(!data.length&&method==='POST'&&/^\/requests\/[^/]+\/cancel$/.test(path)&&[202,204].includes(response.status))return {}; return JSON.parse(data.toString('utf8')) as Json; }
    catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(502, 'Resposta inválida do provedor.', 'provider_invalid_response'); }
  }

  async models(provider: Provider, kind: GenerationRequest['kind']): Promise<{ models: Model[]; source: string; warning?: string }> {
    if(provider==='higgsfield')return this.higgsfield.models(kind);
    if (provider === 'magnific') return magnificModels(kind);
    if (provider === 'vidlab') {
      try { return { models: (await this.vidlabModels()).filter(model => model.kind === kind).map(describeVidLab), source: 'live' }; }
      catch { return { models: [], source: 'curated', warning: 'O catálogo do VidLab não respondeu. Tente de novo em instantes.' }; }
    }
    const key = `${provider}:${kind}`;
    const cached = this.cache.get(key);
    if (cached && cached.expires > Date.now()) return { models: cached.models, source: 'live' };
    if (provider === 'openrouter') {
      try {
        const path = kind === 'image' ? '/images/models' : kind === 'video' ? '/videos/models' : '/models';
        const result = await this.json(provider, path, 'GET', undefined, undefined, false);
        if (!Array.isArray(result.data)) throw new Error('Missing model catalog');
        const models = result.data.slice(0, 1000).filter((item): item is Json => Boolean(item && typeof item === 'object')).filter(item => {
          if (typeof item.id !== 'string') return false;
          if (kind !== 'motion') return true;
          const architecture = item.architecture as { output_modalities?: string[] } | undefined;
          return architecture?.output_modalities?.includes('text') ?? false;
        }).map(item => {
          const {capabilities,parameters}=describeOpenRouter(item);
          const parameterKey=`${kind}:${String(item.id)}`;
          this.openRouterPrices.set(parameterKey,item.pricing_skus);
          if(parameters)this.openRouterParameters.set(parameterKey,parameters);else this.openRouterParameters.delete(parameterKey);
          const upscales=/upscale/.test(String(item.id));
          return {id:String(item.id),name:String(item.name??item.id),provider,kind,...(upscales?{supported:false,unavailableReason:'Este modelo só aumenta um vídeo pronto, e o app ainda não tem essa ferramenta.'}:{}),...(capabilities?{capabilities}:{})};
        });
        this.cache.set(key, { expires: Date.now() + 300_000, models });
        return { models, source: 'live' };
      } catch { /* Catalog fallback remains explicitly labeled. */ }
    }
    return { models: curatedModels.filter(model => model.provider === provider && model.kind === kind), source: 'curated', warning: 'Catálogo ao vivo indisponível. Modelos abaixo são referências da documentação, sem disponibilidade confirmada.' };
  }

  assertConfigured(provider: Provider) { this.credentials.header(provider); }
  configured(provider: Provider) { try { this.credentials.header(provider); return true; } catch { return false; } }

  private async vidlabModels() {
    if (!this.vidlab || this.vidlab.expires < Date.now()) this.vidlab = { expires: Date.now() + 300_000, models: readVidLab(await this.json('vidlab', '/models', 'GET', undefined, undefined, false)) };
    return this.vidlab.models;
  }
  private async vidlabModel(input: GenerationRequest) {
    const model = (await this.vidlabModels()).find(item => item.id === input.model && item.kind === input.kind);
    if (!model) throw new HttpError(400, 'Selecione um modelo do catálogo VidLab.', 'unsupported_model');
    return model;
  }
  /** Envia cada imagem uma vez só, mesmo repetida. */
  private upload(references: string[], send: (reference: string) => Promise<string>) {
    const uploaded = new Map<string, Promise<string>>();
    return Promise.all(references.map(reference => { let pending = uploaded.get(reference); if (!pending) { pending = send(reference); uploaded.set(reference, pending); } return pending; }));
  }
  private async vidlabReference(reference: string, signal: AbortSignal) {
    if (reference.startsWith('https://')) return reference;
    const { mime, bytes } = imageBytes(reference);
    if (bytes.length > 20_000_000) throw new HttpError(400, 'O VidLab aceita referências de até 20 MB.', 'invalid_reference');
    return this.vidlabUpload(mime, bytes, signal);
  }
  /** Só abre o arquivo na hora de enviar: vídeo não passa pela tela nem fica no histórico. */
  private async media(input: GenerationRequest, capabilities: CatalogModel['capabilities'], open: OpenMedia | undefined, send: (mime: string, bytes: Buffer, kind: 'video' | 'audio') => Promise<string>) {
    const [videos, audios] = await Promise.all([this.files('video', input.videos, capabilities?.videoReferences, open, send), this.files('audio', input.audios, capabilities?.audioReferences, open, send)]);
    return { ...(input.videos ? { videos } : {}), ...(input.audios ? { audios } : {}) };
  }
  private files(kind: 'video' | 'audio', urls: string[] = [], limits: VideoLimits | undefined, open: OpenMedia | undefined, send: (mime: string, bytes: Buffer, kind: 'video' | 'audio') => Promise<string>) {
    const name = kind === 'video' ? 'vídeo' : 'áudio';
    return this.upload(urls, async reference => {
      if (reference.startsWith('https://')) return reference;
      if (!open) throw new HttpError(400, `Arquivo de ${name} inválido.`, 'invalid_reference');
      const file = await open(reference, kind), mb = limits?.mb ?? 100;
      if (file.size > mb * 1_000_000) throw new HttpError(400, `Este modelo aceita ${name}s de referência de até ${mb} MB.`, 'invalid_reference');
      if (limits?.types?.length && !limits.types.includes(file.mime)) throw new HttpError(400, `Este modelo aceita ${name} de referência em ${[...new Set(limits.types.filter(type => type.startsWith(kind)).map(type => FORMATS[type] ?? type.slice(6).toUpperCase()))].join(' ou ')}.`, 'invalid_reference');
      return send(file.mime, await readFile(file.path), kind);
    });
  }
  /** Há provedor que só lê vídeo e áudio por link: o arquivo sobe por uma conta que já esteja conectada. */
  private publicLink(mime: string, bytes: Buffer, signal: AbortSignal) {
    if (this.configured('higgsfield')) return this.higgsfieldUpload(mime, bytes, signal);
    if (this.configured('vidlab')) return this.vidlabUpload(mime, bytes, signal);
    throw new HttpError(400, 'Este provedor só lê vídeo e áudio por link público. Conecte também o Higgsfield ou o VidLab, que o arquivo sobe por lá.', 'upload_needed');
  }
  private async vidlabUpload(mime: string, bytes: Buffer, signal: AbortSignal) {
    const url = ((await this.json('vidlab', '/uploads', 'POST', bytes, signal, true, { 'Content-Type': mime })).data as Json | undefined)?.url;
    if (typeof url !== 'string' || !url.startsWith('https://')) throw new HttpError(502, 'O provedor não retornou uma URL de upload válida.', 'invalid_upload');
    return url;
  }

  async submit(input: GenerationRequest, signal: AbortSignal, id: string = input.requestId ?? randomUUID(), open?: OpenMedia): Promise<Json> {
    const lost = input.kind === 'motion' ? '' : missingMention(input.prompt, input.references.length, input.videos?.length ?? 0, input.audios?.length ?? 0);
    if (lost) throw new HttpError(400, lost, 'missing_references');
    if (input.kind === 'motion') {
      if (input.assistant) {
        if (!this.assistants) throw new HttpError(400, 'Claude e GPT não estão disponíveis aqui.', 'unsupported_provider');
        return { choices: [{ message: { content: await this.assistants.write(input.assistant, input.model, MOTION_INSTRUCTIONS, input.prompt, signal) } }] };
      }
      if (input.provider !== 'openrouter') throw new HttpError(400, 'Use Claude, GPT, OpenRouter ou um agente MCP para criar cenas de motion.', 'unsupported_provider');
      return this.json('openrouter', '/chat/completions', 'POST', {
        model: input.model, max_tokens: 12000, response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: MOTION_INSTRUCTIONS },
          { role: 'user', content: input.prompt },
        ],
      }, signal);
    }
    if (input.provider === 'openrouter') {
      const catalog=await this.models('openrouter',input.kind);
      signal.throwIfAborted();
      const model=catalog.models.find(item=>item.id===input.model);
      const parameters=catalog.source==='live'&&model?this.openRouterParameters.get(`${input.kind}:${input.model}`):undefined;
      const capabilities=model?.capabilities as Parameters<typeof buildOpenRouterInput>[2];
      let sent=input;
      if(input.videos?.length||input.audios?.length){
        buildOpenRouterInput(stoodIn(input),parameters,capabilities); // Confere tudo antes de enviar arquivos.
        sent={...input,...await this.media(input,capabilities,open,async(mime,bytes,kind)=>inlineMedia(input.model,kind)?asData(mime,bytes):this.publicLink(mime,bytes,signal))};
      }
      const body=buildOpenRouterInput(sent,parameters,capabilities);
      return this.json('openrouter', input.kind === 'image' ? '/images' : '/videos', 'POST', body, signal);
    }
    if (input.provider === 'vidlab') {
      const model = await this.vidlabModel(input);
      buildVidLabInput(model, stoodIn(input)); // Confere tudo antes de enviar arquivos.
      const [references, media] = await Promise.all([this.upload(input.references, reference => this.vidlabReference(reference, signal)), this.media(input, describeVidLab(model).capabilities, open, (mime, bytes) => this.vidlabUpload(mime, bytes, signal))]);
      return vidLabResult(await this.json('vidlab', '/generations', 'POST', buildVidLabInput(model, { ...input, references, ...media }), signal, true, { 'Idempotency-Key': id }));
    }
    if (input.provider === 'magnific') {
      if (input.references.some(reference => reference.startsWith('data:') && imageBytes(reference).bytes.length > 10_000_000)) throw new HttpError(400, 'O Magnific aceita referências de até 10 MB.', 'invalid_reference');
      const model = selectMagnific(input.model, input.kind);
      buildMagnificInput(model, stoodIn(input)); // Confere tudo antes de enviar arquivos.
      // Cabe dentro do pedido até 10 MB; maior que isso vai por link.
      const media = await this.media(input, magnificModels(input.kind).models.find(item => item.id === model.id)?.capabilities, open, async (mime, bytes) => bytes.length <= 10_000_000 ? asData(mime, bytes) : this.publicLink(mime, bytes, signal));
      return magnificCreation(await this.json('magnific', magnificPath(model), 'POST', buildMagnificInput(model, { ...input, ...media }), signal));
    }
    const catalog=await this.higgsfield.entries();
    const model=selectHiggsfield(catalog.entries,input.model,input.kind,input.references.length,input.videos?.length,mentionsIn(input.prompt).length>0,input.audios?.length);
    buildHiggsfieldInput(model,stoodIn(input)); // Validate structure before uploading; local files become public URLs.
    const [publicReferences,media]=await Promise.all([this.upload(input.references,reference=>this.higgsfieldReference(reference,signal)),this.media(input,describeHiggsfield(model).capabilities as CatalogModel['capabilities'],open,(mime,bytes)=>this.higgsfieldUpload(mime,bytes,signal))]);
    const body=buildHiggsfieldInput(model,{...input,references:publicReferences,...media});
    return this.json('higgsfield', `/${model.id}`, 'POST', body, signal);
  }

  /** Preço para exatamente estes parâmetros, no provedor escolhido. Não gera nada e não cobra. */
  estimate(input: GenerationRequest): Promise<Cost | null> {
    // A mesma pergunta vem de várias telas ao mesmo tempo: guarda por alguns minutos para não bater no limite do provedor.
    const { provider, kind, model, aspectRatio, resolution, duration, generateAudio, count, videoSeconds } = input;
    const key = JSON.stringify([this.configured(provider), provider, kind, model, aspectRatio, resolution, duration, generateAudio, count, videoSeconds, input.references.map(item => item.startsWith('https://')), input.videos?.map(item => item.startsWith('https://')), input.audios?.map(item => item.startsWith('https://')), mentionsIn(input.prompt).length > 0]);
    const known = this.quotes.get(key);
    if (known && known.expires > Date.now()) return known.cost;
    const cost = this.quote(input);
    if (this.quotes.size > 500) this.quotes.clear();
    this.quotes.set(key, { expires: Date.now() + 300_000, cost });
    cost.catch(() => { if (this.quotes.get(key)?.cost === cost) this.quotes.delete(key); });
    return cost;
  }
  /** Consulta de preço é grátis: se o provedor pedir calma (429), espera e pergunta de novo. */
  private async price(provider: Provider, path: string, body?: unknown, authenticated = true): Promise<Json> {
    for (let attempt = 0; ; attempt++) {
      try { return await this.json(provider, path, body === undefined ? 'GET' : 'POST', body, undefined, authenticated); }
      catch (error) { if (!(error instanceof HttpError) || error.status !== 429 || attempt === this.waits.length) throw error; await new Promise(resolve => setTimeout(resolve, this.waits[attempt])); }
    }
  }
  /** Espera entre as tentativas; os testes zeram. */
  waits = [1500, 4000, 8000];
  private async quote(input: GenerationRequest): Promise<Cost | null> {
    if (input.kind === 'motion') return null;
    if (input.provider === 'vidlab') return vidLabCost(await this.price('vidlab', '/estimate', buildVidLabInput(await this.vidlabModel(input), stoodIn(input)), false));
    if (input.provider === 'magnific') {
      const model = selectMagnific(input.model, input.kind), path = magnificPath(model), body = buildMagnificInput(model, stoodIn(input));
      if ([...input.references, ...input.videos ?? [], ...input.audios ?? []].every(reference => reference.startsWith('https://'))) return magnificCost(await this.price('magnific', `${path}?dry_run=true`, body));
      if (!this.magnificPrices || this.magnificPrices.expires < Date.now()) this.magnificPrices = { expires: Date.now() + 600_000, table: await this.price('magnific', '/v2/credit-prices') };
      const films = input.videos?.length, perSecond = films && /^(?:wan-3|minimax-video-3)/.test(model.id);
      // Nestes, os segundos do vídeo de referência entram na conta, até 15.
      if (perSecond && !input.videoSeconds) throw new HttpError(422, 'O preço depende da duração do vídeo de referência, que ainda não foi lida.', 'price_needs_length');
      const cost = magnificTablePrice(this.magnificPrices.table, path, perSecond ? { ...body, duration: Number(body.duration) + Math.min(15, Math.ceil(input.videoSeconds!)) } : body);
      return cost && films ? { ...cost, estimated: true } : cost;
    }
    if (input.provider === 'openrouter') {
      if (input.kind === 'image') {
        const cost = openRouterImageCost(await this.price('openrouter', `/images/models/${input.model.split('/').map(encodeURIComponent).join('/')}/endpoints`, undefined, false), input);
        if (!cost) throw byUsage('OpenRouter');
        return cost;
      }
      const entry = (await this.models('openrouter', 'video')).models.find(model => model.id === input.model);
      if (input.videos?.length || input.audios?.length) buildOpenRouterInput(stoodIn(input), this.openRouterParameters.get(`video:${input.model}`), entry?.capabilities as Parameters<typeof buildOpenRouterInput>[2]);
      const table = this.openRouterPrices.get(`video:${input.model}`);
      if (!table) throw new HttpError(503, 'O OpenRouter não informou os preços agora. Tente de novo em instantes.', 'price_unavailable');
      const cost = openRouterVideoCost(table, input);
      if (!cost) throw byUsage('OpenRouter');
      return cost;
    }
    const catalog = await this.higgsfield.entries();
    const model = selectHiggsfield(catalog.entries, input.model, input.kind, input.references.length, input.videos?.length, mentionsIn(input.prompt).length > 0, input.audios?.length);
    const body = buildHiggsfieldInput(model, stoodIn(input));
    return higgsfieldCost(await this.price('higgsfield', `/estimate/${model.id}`, body), body, input.videoSeconds);
  }

  /** Baixa um resultado do provedor. Nenhuma chave é enviada para o servidor de arquivos. */
  async download(url: string, signal: AbortSignal): Promise<AsyncIterable<Uint8Array>> {
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.username || target.password) throw new HttpError(502, 'Endereço de resultado inválido.', 'invalid_output');
    const response = await this.request(target, { signal: AbortSignal.any([signal, AbortSignal.timeout(900_000)]) });
    if (!response.ok || !response.body) throw new HttpError(502, 'Não foi possível baixar o resultado.', 'download_failed');
    return response.body as unknown as AsyncIterable<Uint8Array>;
  }

  private async higgsfieldReference(reference:string,signal:AbortSignal){
    if(reference.startsWith('https://'))return reference;
    const{mime,bytes}=imageBytes(reference);
    return this.higgsfieldUpload(mime,bytes,signal);
  }
  private async higgsfieldUpload(mime:string,bytes:Buffer,signal:AbortSignal){
    const result=await this.json('higgsfield','/files/generate-upload-url','POST',{content_type:mime},signal);
    const validUrl=(value:unknown)=>{try{const url=new URL(String(value));return url.protocol==='https:'&&!url.username&&!url.password&&url.hostname!=='localhost'&&!url.hostname.endsWith('.local')?url.href:null;}catch{return null;}};
    const uploadUrl=validUrl(result.upload_url),publicUrl=validUrl(result.public_url);
    if(!uploadUrl||!publicUrl)throw new HttpError(502,'O provedor não retornou uma URL de upload válida.','invalid_upload');
    const headers=new Headers({'Content-Type':mime});
    for(const[name,value]of Object.entries((result.upload_headers??{})as Record<string,unknown>)){
      if(/^(authorization|proxy-authorization|cookie|host)$/i.test(name)||typeof value!=='string')throw new HttpError(502,'O provedor retornou cabeçalhos de upload inválidos.','invalid_upload');
      headers.set(name,value);
    }
    if(headers.get('Content-Type')!==mime)throw new HttpError(502,'O formato do upload não corresponde à referência.','invalid_upload');
    // Signed storage PUTs require a known byte length, including streamed transports.
    headers.set('Content-Length',String(bytes.byteLength));
    const response=await this.request(uploadUrl,{method:'PUT',headers,body:new Uint8Array(bytes),redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(900000)])});
    await response.body?.cancel();if(!response.ok)throw new HttpError(502,`Não foi possível enviar a referência ao provedor (HTTP ${response.status}).`,'upload_failed');
    return publicUrl;
  }

  async poll(provider: Provider, remoteId: string, signal: AbortSignal): Promise<Json> {
    if (provider === 'vidlab') return vidLabResult(await this.json(provider, `/generations/${encodeURIComponent(remoteId)}`, 'GET', undefined, signal));
    if (provider === 'magnific') {
      const path = `/v2/creations/${encodeURIComponent(remoteId)}`, creation = magnificCreation(await this.json(provider, path, 'GET', undefined, signal));
      if (creation.status !== 'completed') return creation;
      // O endereço da listagem pode ser uma prévia; o original vem daqui.
      const original = (await this.json(provider, `${path}/download`, 'GET', undefined, signal)).data as Json | undefined, url = original?.download_url ?? original?.url;
      return typeof url === 'string' ? { ...creation, images: [{ url }] } : creation;
    }
    return this.json(provider, provider === 'openrouter' ? `/videos/${encodeURIComponent(remoteId)}` : `/requests/${encodeURIComponent(remoteId)}/status`, 'GET', undefined, signal);
  }
  cancelHiggsfield(remoteId: string) { return this.json('higgsfield', `/requests/${encodeURIComponent(remoteId)}/cancel`, 'POST'); }
  async videoContent(remoteId: string, signal: AbortSignal, limit = 250_000_000) {
    const response = await this.request(`https://openrouter.ai/api/v1/videos/${encodeURIComponent(remoteId)}/content?index=0`, { headers: { Authorization: this.credentials.header('openrouter') }, signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]), redirect: 'error' });
    if (!response.ok) throw new HttpError(502, 'Não foi possível baixar o vídeo gerado.', 'download_failed');
    return limitedBody(response, limit);
  }
}
