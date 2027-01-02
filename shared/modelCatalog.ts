/** Provedores que geram imagem e vídeo com chave de API. */
export const PROVIDER_IDS = ['higgsfield', 'magnific', 'vidlab', 'openrouter'] as const;
export type ModelProvider = typeof PROVIDER_IDS[number];
export const PROVIDER_NAMES: Record<ModelProvider, string> = { higgsfield: 'Higgsfield', magnific: 'Magnific', vidlab: 'VidLab', openrouter: 'OpenRouter' };
/** Assistentes que usam o login já feito no computador, sem chave. */
export const ASSISTANT_IDS = ['claude', 'gpt'] as const;
export type AssistantId = typeof ASSISTANT_IDS[number];
export const ASSISTANT_NAMES: Record<AssistantId, string> = { claude: 'Claude', gpt: 'GPT' };
/** Vídeos que servem de referência. Sem isto, o modelo só lê texto e imagem. */
export interface VideoLimits { max: number; /** O modelo só funciona a partir de um vídeo. */ min?: number; types?: string[]; mb?: number; minSeconds?: number; maxSeconds?: number; totalSeconds?: number }
/** Áudios que servem de referência: voz, música ou som para o vídeo seguir. */
export interface AudioLimits extends VideoLimits { /** O som só vale junto de uma imagem ou de um vídeo. */ needsVisual?: boolean }
export type CatalogModel = {
  id: string; name: string; provider: ModelProvider; kind: string;
  canonicalId?: string; supported?: boolean; unavailableReason?: string;
  capabilities?: {
    requiredInputs?: string[]; referenceFields?: string[]; videoReferences?: VideoLimits; audioReferences?: AudioLimits;
    aspectRatios?: string[]; resolutions?: string[]; counts?: number[]; durations?: (number | string)[]; durationRange?: { min?: number; max?: number; step?: number };
    /** O modelo gera som; para som de entrada, `audioReferences`. */
    audio?: boolean;
    defaults?: { generateAudio?: boolean; aspectRatio?: string; resolution?: string; count?: number; duration?: number };
  };
};
/** O que falta para este modelo rodar com as referências que já estão no pedido. */
export function missingInput(model: Pick<CatalogModel, 'capabilities'> | undefined, references: number, videos: number, audios = 0): 'image' | 'video' | 'audio' | 'visual' | undefined {
  const caps = model?.capabilities, film = caps?.videoReferences, sound = caps?.audioReferences;
  if ((film?.min ?? 0) > videos) return 'video';
  const image = (caps?.requiredInputs ?? []).some(input => caps?.referenceFields?.includes(input));
  // Sem vídeo obrigatório, um vídeo de referência serve no lugar da imagem.
  if (image && !references && !(videos && film && !film.min) && !(audios && sound && !sound.needsVisual)) return 'image';
  if ((sound?.min ?? 0) > audios) return 'audio';
  return audios && sound?.needsVisual && !references && !videos ? 'visual' : undefined;
}
export type ModelGroup = { key: string; model: CatalogModel; routes: CatalogModel[] };

/** Maior duração aceita num take; os modelos atuais vão até 60 s. */
export const MAX_VIDEO_SECONDS = 60;
export function videoDurationChoices(model: CatalogModel): number[] {
  if (model.kind !== 'video') return [];
  const caps = model.capabilities;
  const values = (caps?.durations ?? []).map(Number).filter(value => Number.isFinite(value) && value >= 1 && value <= MAX_VIDEO_SECONDS);
  if (values.length) return [...new Set(values)].sort((a,b) => a-b);
  const range = caps?.durationRange;
  if (range && Number.isFinite(range.min) && Number.isFinite(range.max)) {
    const step = range.step && range.step > 0 ? range.step : 1;
    const min = Math.max(1, range.min!), max = Math.min(MAX_VIDEO_SECONDS, range.max!);
    return Array.from({length: Math.min(120, Math.max(0, Math.floor((max-min)/step)+1))}, (_,i) => Number((min+i*step).toFixed(3)));
  }
  const fallback = caps?.defaults?.duration;
  return fallback && fallback >= 1 && fallback <= MAX_VIDEO_SECONDS ? [fallback] : [];
}

export function modelSettings(model: CatalogModel, current: { aspectRatio: string; resolution: string; count: number; duration?: number; generateAudio?: boolean }) {
  const capabilities = model.capabilities;
  const choices = videoDurationChoices(model);
  const defaultDuration = capabilities?.defaults?.duration;
  const duration = model.kind === 'video' ? choices.includes(current.duration!) ? current.duration : defaultDuration !== undefined && choices.includes(defaultDuration) ? defaultDuration : choices[0] ?? (capabilities?.durations === undefined ? current.duration : undefined) : undefined;
  const generateAudio = model.kind === 'video' && capabilities?.audio ? current.generateAudio ?? capabilities.defaults?.generateAudio ?? true : undefined;
  const audioSetting = generateAudio !== undefined || current.generateAudio !== undefined ? { generateAudio } : {};
  const durationSetting = duration !== undefined || current.duration !== undefined ? { duration } : {};
  if (!capabilities) return { aspectRatio: current.aspectRatio, resolution: current.resolution, count: current.count, ...durationSetting, ...audioSetting };
  const choose = <T extends string | number>(choices: T[] | undefined, value: T, fallback: T | undefined, automatic: T): T => {
    // An absent descriptor is unknown; an empty enum explicitly offers no control.
    // Clear values inherited from another provider instead of submitting a hidden, unsupported quality.
    if (choices === undefined) return value;
    if (!choices.length) return fallback ?? automatic;
    return choices.find(choice => String(choice).toLowerCase() === String(value).toLowerCase())
      ?? choices.find(choice => choice === fallback) ?? choices[0];
  };
  return {
    aspectRatio: choose(capabilities.aspectRatios, current.aspectRatio, capabilities.defaults?.aspectRatio, '1:1'),
    resolution: choose(capabilities.resolutions, current.resolution, capabilities.defaults?.resolution, '1K'),
    count: choose(capabilities.counts, current.count, capabilities.defaults?.count, 1),
    ...durationSetting, ...audioSetting,
  };
}

// Versions and quality variants remain distinct; only presentation differences
// and task suffixes are removed from names supplied by the providers.
export function canonicalModelKey(model: Pick<CatalogModel, 'id' | 'name' | 'kind' | 'canonicalId'>): string {
  const name = model.canonicalId || model.name;
  const normalized = name.toLowerCase()
    .replace(/^(?:openai|google|bytedance(?: seed)?|black forest labs|bfl|higgsfield(?: ai)?|recraft|kling(?: ai)?|kwaivgi|runway|luma|qwen|alibaba(?: cloud)?|xai|spacexs?ai|spacexsi|minimax|pixverse|lightricks|ideogram|krea|sourceful|microsoft(?: ai)?|meta|inclusionai)\s*:\s*/i, '')
    .replace(/^grok imagine image\b/i, 'grok image').replace(/^h3\b/, 'minimax h3')
    .replace(/\s*\(gemini[^)]*\)/, '')
    // 3 e 3.0 são a mesma versão; 3.1 não.
    .replace(/(\d)\.0\b/g, '$1')
    .replace(/\s*\(?\b(?:text[ -]to[ -](?:image|video)|image[ -]to[ -](?:image|video))\)?$/i, '')
    .replace(/[^a-z0-9]/g, '');
  return `${model.kind}:${normalized || model.id.toLowerCase()}`;
}

export function groupModels(models: CatalogModel[], preferred?: { id: string; provider: ModelProvider }, hasReferences = false): ModelGroup[] {
  const groups = new Map<string, CatalogModel[]>();
  for (const model of models) {
    const key = canonicalModelKey(model);
    const routes = groups.get(key) ?? [];
    if (!routes.some(route => route.provider === model.provider && route.id === model.id)) routes.push(model);
    groups.set(key, routes);
  }
  return [...groups].map(([key, routes]) => {
    const usable = routes.filter(route => route.supported !== false);
    const supported = usable.length ? usable : routes;
    const appropriate = supported.filter(route => hasReferences
      ? Boolean(route.capabilities?.referenceFields?.length)
      : !missingInput(route, 0, 0));
    const choices = appropriate.length ? appropriate : supported;
    const model = choices.find(route => route.id === preferred?.id && route.provider === preferred.provider)
      ?? choices.find(route => route.provider === preferred?.provider) ?? choices[0];
    return { key, model, routes };
  }).sort((a, b) => Number(a.model.supported === false) - Number(b.model.supported === false) || a.model.name.localeCompare(b.model.name));
}

export function modelDisplayName(id: string): string {
  const parts = id.split('/');
  const segments = parts.length > 1 ? parts.slice(1) : parts;
  const model = segments.filter(part => !/^(text-to-image|text-to-video|image-to-image|image-to-video|video-to-video|edit|upscale|inpaint|outpaint)$/.test(part)).join(' ') || id;
  return model.replace(/[-_]/g, ' ').replace(/\b\w+/g, word => /^(gpt|flux|ai|xl|hd|sd)$/i.test(word) ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1));
}

const FALLBACKS: Record<string, string[]> = { image: ['Nano Banana 3', 'Seedream 5.5', 'Seedream 5.0 Pro', 'Seedream 4.5'], video: ['Seedance 2.5', 'Seedance 2.0', 'Kling 3.0'] };
/** O mesmo modelo em outro provedor. Se ele não o tiver, um equivalente conhecido. */
export function modelOn(models: CatalogModel[], provider: ModelProvider, kind: string, current: CatalogModel | undefined, references: number, videos = 0, audios = 0): { model: CatalogModel; same: boolean } | undefined {
  const usable = groupModels(models.filter(model => model.provider === provider && model.kind === kind && (!videos || (model.capabilities?.videoReferences?.max ?? 0) >= videos) && (!audios || (model.capabilities?.audioReferences?.max ?? 0) >= audios)), undefined, references + videos + audios > 0)
    .filter(({ model }) => model.supported !== false && (!references || model.capabilities?.referenceFields?.length !== 0) && (!missingInput(model, references, videos, audios) || missingInput(model, references, videos, audios) === 'visual'));
  // Da família SOUL, o V2 é o que mais se parece e recebe imagem pela API.
  const similar = /^soul\b/i.test(current?.canonicalId ?? '') ? ['SOUL V2'] : [];
  const keys = [...(current ? [canonicalModelKey(current)] : []), ...[...similar, ...FALLBACKS[kind]].map(name => canonicalModelKey({ id: '', name, kind }))];
  for (const [index, key] of keys.entries()) { const found = usable.find(group => group.key === key); if (found) return { model: found.model, same: !!current && index === 0 }; }
  return usable[0] && { model: usable[0].model, same: false };
}
