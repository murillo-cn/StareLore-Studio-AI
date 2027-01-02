import { useEffect, useMemo, useRef, useState } from 'react';
import type { Accounts, Cost, GenerationRecord, StudioFile, StudioMode } from '../../../shared/studio';

import { PROVIDER_IDS, PROVIDER_NAMES, missingInput, modelDisplayName, modelOn, modelSettings, videoDurationChoices, type AudioLimits, type CatalogModel, type ModelProvider, type VideoLimits } from '../../../shared/modelCatalog';
import { api } from '../../lib/api';
import { DurationPicker, QualityPicker, RatioPicker, Stepper } from '../../components/Options';
import { Icon } from '../../components/Icon';
import { Menu, Modal } from '../../components/ui';
import { ModelLogo } from '../../components/ModelLogo';
import { ModelPicker } from '../canvas/ModelPicker';
import { newNode } from '../canvas/seed';
import { AUDIO_ACCEPT, isAudioUrl, isVideoUrl, mediaLengths } from '../../lib/videoLength';
import { ProviderChip, pricesWithoutKey, type Route } from './ProviderChip';
import { MentionField } from '../../components/MentionField';
import { dropMention, mentionLabel, mentionsIn, missingMention } from '../../../shared/mentions';
import { CINEMA, DEFAULT_MODELS, PRESETS, composePrompt, money, routeFor, type ControlId } from './options';
import { fileAction, message, studio, uploadFile } from './studioApi';

export type ComposerMode = Exclude<StudioMode, 'space'>;
export interface Draft { kind: 'image' | 'video'; model: string; provider: ModelProvider; prompt: string; title: string; folder: string; references: string[]; videos: string[]; audios: string[]; aspectRatio: string; resolution: string; duration?: number; generateAudio?: boolean; takes: number; choices: Record<string, string> }
const blank = (mode: ComposerMode): Draft => { const kind = mode === 'imagem' ? 'image' : 'video'; return { kind, model: DEFAULT_MODELS[mode][kind], provider: 'higgsfield', prompt: '', title: '', folder: '', references: [], videos: [], audios: [], aspectRatio: '16:9', resolution: mode === 'imagem' ? '1k' : '720p', takes: 1, choices: {} }; };
const key = (projectId: string, mode: ComposerMode) => `estudio-rascunho-${projectId}-${mode}`;
export function loadDraft(projectId: string, mode: ComposerMode): Draft { try { return { ...blank(mode), ...JSON.parse(localStorage.getItem(key(projectId, mode)) ?? '{}') as Partial<Draft> }; } catch { return blank(mode); } }
export function storeDraft(projectId: string, mode: ComposerMode, draft: Draft) { try { localStorage.setItem(key(projectId, mode), JSON.stringify(draft)); } catch { /* O rascunho continua na tela. */ } }
/** Preenche tudo como na geração original. Não gera sozinho: quem gasta crédito é o botão Gerar. */
export function draftFrom(record: GenerationRecord): { mode: ComposerMode; draft: Draft } {
  const mode: ComposerMode = record.mode === 'cinema' ? 'cinema' : record.kind === 'image' ? 'imagem' : 'video';
  return { mode, draft: { kind: record.kind, model: record.model, provider: record.provider, prompt: record.basePrompt, title: record.title, folder: record.folder ?? '', references: record.references, videos: record.videos ?? [], audios: record.audios ?? [], aspectRatio: record.aspectRatio, resolution: record.resolution, duration: record.duration, generateAudio: record.generateAudio, takes: 1, choices: record.choices } };
}

const AUDIO_FORMATS: Record<string, RegExp> = { 'audio/mpeg': /\.mp3$/i, 'audio/wav': /\.wav$/i, 'audio/mp4': /\.m4a$/i, 'audio/ogg': /\.ogg$/i, 'audio/aac': /\.aac$/i, 'audio/flac': /\.flac$/i };
/** Por que estes arquivos não servem neste modelo; vazio quando servem. */
function mediaProblem(kind: 'video' | 'audio', urls: string[], limits: VideoLimits | AudioLimits | undefined, seconds: (number | undefined)[]) {
  const one = kind === 'video' ? 'vídeo' : 'áudio';
  if (!urls.length) return '';
  if (!limits) return `Este modelo não aceita ${one} de referência.`;
  if (urls.length > limits.max) return `Este modelo aceita até ${limits.max} ${one}${limits.max === 1 ? '' : 's'}.`;
  const types = kind === 'audio' ? (limits.types ?? []).filter(type => AUDIO_FORMATS[type]) : [];
  if (types.length && urls.some(url => url.startsWith('/') && !types.some(type => AUDIO_FORMATS[type].test(url)))) return `Este modelo aceita áudio em ${types.map(type => type === 'audio/mpeg' ? 'MP3' : type === 'audio/mp4' ? 'M4A' : type.slice(6).toUpperCase()).join(' ou ')}.`;
  if (seconds.some(length => length !== undefined && (length < (limits.minSeconds ?? 0) - .05 || length > (limits.maxSeconds ?? Infinity) + .05))) return limits.maxSeconds ? `Cada ${one} precisa ter de ${limits.minSeconds ?? 1} a ${limits.maxSeconds} segundos neste modelo.` : `Cada ${one} precisa ter pelo menos ${limits.minSeconds} segundos neste modelo.`;
  return seconds.reduce<number>((sum, length) => sum + (length ?? 0), 0) > (limits.totalSeconds ?? Infinity) + .05 ? `A soma dos ${one}s passa de ${limits.totalSeconds} segundos.` : '';
}
const MISSING = { video: 'Este modelo parte de um vídeo. Adicione um em Referência.', image: 'Este modelo parte de uma imagem. Adicione uma em Referência.', audio: 'Este modelo parte de um áudio. Adicione um em Referência.', visual: 'Neste modelo o áudio precisa de uma imagem ou de um vídeo junto.' };

/** O clipe mostra o que a câmera faz; quem pede menos movimento no sistema vê a imagem parada. */
function LoopVideo({ id }: { id: string }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return <video src={`/arte/movimentos/${id}.mp4`} poster={`/arte/movimentos/${id}.jpg`} autoPlay={!still} loop muted playsInline preload={still ? 'none' : 'auto'} aria-hidden="true"/>;
}
function ChoiceGrid({ title, open, onClose, folder, choices, value, onChange }: { title: string; open: boolean; onClose: () => void; folder: string; choices: { id: string; name: string }[]; value: string; onChange: (id: string) => void }) {
  return <Modal open={open} onOpenChange={next => !next && onClose()} title={title} wide><div className="st-choices">{choices.map(choice => <button key={choice.id} className={value === choice.id ? 'on' : ''} aria-pressed={value === choice.id} onClick={() => { onChange(choice.id); onClose(); }}>{folder === 'movimentos' && choice.id !== 'general' ? <LoopVideo id={choice.id}/> : <img src={`/arte/${folder}/${choice.id}.jpg`} alt="" loading="lazy"/>}<span>{choice.name}</span></button>)}</div></Modal>;
}

function ReferencePicker({ projectId, films, onClose, onPick }: { projectId: string; films: boolean; onClose: () => void; onPick: (url: string) => void }) {
  const [files, setFiles] = useState<StudioFile[]>([]), [query, setQuery] = useState(''), [scope, setScope] = useState<'projeto' | 'biblioteca' | 'todos'>('projeto'), [error, setError] = useState('');
  useEffect(() => { void studio<{ files: StudioFile[] }>('/files').then(result => setFiles(result.files.filter(file => /\.(png|jpe?g|webp)$/i.test(file.name) || films && (isVideoUrl(file.name) || isAudioUrl(file.name))))).catch(cause => setError(message(cause))); }, [films]);
  const term = query.toLowerCase(), shown = files.filter(file => (scope === 'todos' || (scope === 'biblioteca' ? !!file.library : file.projectId === projectId)) && (!term || [file.name, file.projectName, file.client, file.generation?.title].join(' ').toLowerCase().includes(term))).slice(0, 150);
  const pick = async (file: StudioFile) => {
    try { onPick(file.projectId === projectId ? file.url : (await fileAction(file, 'copy', { projectId, category: 'Referencias', folder: '' })).url); onClose(); } catch (cause) { setError(message(cause)); }
  };
  return <Modal open onOpenChange={next => !next && onClose()} title="Escolher referência" wide><div className="st-filters">{([['projeto', 'Este projeto'], ['biblioteca', 'Biblioteca'], ['todos', 'Todos os projetos']] as const).map(([id, label]) => <button key={id} className={scope === id ? 'on' : ''} aria-pressed={scope === id} onClick={() => setScope(id)}>{label}</button>)}<label className="st-search"><Icon name="search" size={14}/><input aria-label="Buscar referência" placeholder="Buscar" value={query} onChange={event => setQuery(event.target.value)}/></label></div>
    {scope !== 'projeto' && <p className="muted st-note">Arquivos de outro projeto são copiados para Referencias deste.</p>}{error && <p className="inline-error">{error}</p>}
    <div className="st-pick">{shown.map(file => <button key={file.projectId + file.path} title={`${file.projectName} · ${file.name}`} onClick={() => void pick(file)}>{isVideoUrl(file.name) ? <><video src={`${file.url}#t=0.1`} muted preload="metadata" aria-label={file.name}/><Icon name="play" size={13}/></> : isAudioUrl(file.name) ? <span className="st-sound"><Icon name="volume" size={20}/><small>{file.name}</small></span> : <img src={file.url} alt={file.name} loading="lazy"/>}</button>)}</div>{!shown.length && <p className="muted st-note">{films ? 'Nenhuma imagem, vídeo ou áudio aqui ainda.' : 'Nenhuma imagem aqui ainda.'}</p>}</Modal>;
}

export function Composer({ projectId, folders, mode, models, configured, accounts, draft, onDraft, onStarted, onConnect, notify }: {
  projectId: string; folders: string[]; mode: ComposerMode; models: CatalogModel[]; configured: Record<ModelProvider, boolean>; accounts: Accounts | null; draft: Draft; onDraft: (draft: Draft) => void; onStarted: () => void; onConnect: () => void; notify: (text: string) => void;
}) {
  const [busy, setBusy] = useState(false), [picker, setPicker] = useState<'model' | 'reference' | 'genre' | 'preset' | 'name' | null>(null), [quote, setQuote] = useState<{ key: string; cost: Cost | null; error?: string } | null>(null), [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null), latest = useRef(draft); latest.current = draft;
  const set = (change: Partial<Draft>) => { const next = { ...latest.current, ...change }; latest.current = next; onDraft(next); };
  const available = useMemo(() => models.filter(model => model.kind === draft.kind && model.provider === draft.provider), [models, draft.kind, draft.provider]);
  const films = draft.kind === 'video' ? draft.videos : [], sounds = draft.kind === 'video' ? draft.audios : [], filmKey = JSON.stringify([...films, ...sounds]);
  // Quem cita @imagem1 quer a imagem como referência, não como primeiro quadro.
  const cited = mentionsIn(draft.prompt).length > 0, model = routeFor(available, draft.model, draft.references.length, films.length, cited, sounds.length);
  const [lengths, setLengths] = useState<{ key: string; seconds: (number | undefined)[] }>({ key: '[]', seconds: [] }), measured = lengths.key === filmKey;
  useEffect(() => { let alive = true; void mediaLengths(JSON.parse(filmKey) as string[]).then(seconds => alive && setLengths({ key: filmKey, seconds })); return () => { alive = false; }; }, [filmKey]);
  const filmSeconds = measured ? lengths.seconds.slice(0, films.length) : [], soundSeconds = measured ? lengths.seconds.slice(films.length) : [];
  const total = !filmSeconds.includes(undefined) ? filmSeconds.reduce<number>((sum, seconds) => sum + seconds!, 0) : 0;
  const filmInput = { ...(films.length ? { videos: films, ...(total ? { videoSeconds: total } : {}) } : {}), ...(sounds.length ? { audios: sounds } : {}) };
  const caps = model?.capabilities, limits = caps?.videoReferences, soundLimits = caps?.audioReferences;
  const filmProblem = mediaProblem('video', films, limits, filmSeconds) || mediaProblem('audio', sounds, soundLimits, soundSeconds), refused = films.length > (limits?.max ?? 0) || sounds.length > (soundLimits?.max ?? 0);
  const acceptsReference = !caps?.referenceFields || caps.referenceFields.length > 0 || !!routeFor(available, draft.model, 1)?.capabilities?.referenceFields?.length;
  const missing = missingInput(model, draft.references.length, films.length, sounds.length);
  const imageProblem = draft.references.length && !acceptsReference ? model?.id === 'higgsfield-ai/soul/cinema' ? 'O SOUL Cinema só recebe imagem no site do Higgsfield. Pela chave de API, eles não aceitam.' : 'Este modelo não aceita imagem de referência.' : '';
  const problem = imageProblem || filmProblem || missingMention(draft.prompt, draft.references.length, films.length, sounds.length) || (missing ? MISSING[missing] : '');
  // Oferece um modelo que aceite: o mesmo em outra conta ou, se não houver, um equivalente.
  const swaps = imageProblem || filmProblem && refused ? [draft.provider, ...PROVIDER_IDS.filter(id => id !== draft.provider).sort((a, b) => Number(configured[b]) - Number(configured[a]))].map(provider => ({ provider, found: modelOn(models, provider, draft.kind, model, draft.references.length, films.length, sounds.length) })) : [];
  const swap = swaps.find(item => item.found?.same && configured[item.provider]) ?? swaps.find(item => item.found && configured[item.provider]) ?? swaps.find(item => item.found);
  const settings = model ? modelSettings(model, { aspectRatio: draft.aspectRatio, resolution: draft.resolution, count: 1, duration: draft.duration, generateAudio: draft.generateAudio }) : { aspectRatio: draft.aspectRatio, resolution: draft.resolution, duration: draft.duration, generateAudio: draft.generateAudio };
  const durations = model ? videoDurationChoices(model) : [];
  const request = { provider: draft.provider, kind: draft.kind, model: model?.id ?? draft.model, prompt: composePrompt(draft.prompt, mode, draft.kind, draft.choices), aspectRatio: settings.aspectRatio, resolution: settings.resolution, ...(settings.duration === undefined ? {} : { duration: settings.duration }), ...(settings.generateAudio === undefined ? {} : { generateAudio: settings.generateAudio }), count: 1, references: draft.references, ...filmInput, projectId, studio: { mode, basePrompt: draft.prompt.trim(), choices: draft.choices, ...(draft.title.trim() ? { title: draft.title.trim() } : {}), ...(draft.folder.trim() ? { folder: draft.folder.trim() } : {}) } };
  // O preço depende dos parâmetros, não do texto; sem prompt ainda dá para estimar.
  const quoteKey = JSON.stringify({ ...request, prompt: cited ? 'cena com @imagem1' : 'cena', studio: undefined });
  const ready = (configured[draft.provider] || pricesWithoutKey(draft.provider)) && !!model && measured && !problem;
  useEffect(() => {
    if (!ready) return; let active = true;
    const timer = setTimeout(() => { const body = JSON.parse(quoteKey) as object; void studio<{ cost: Cost | null; error?: string }>('/estimate', 'POST', body).then(result => active && setQuote({ key: quoteKey, ...result })).catch(error => active && setQuote({ key: quoteKey, cost: null, error: message(error) })); }, 500);
    return () => { active = false; clearTimeout(timer); };
  }, [quoteKey, ready]);
  const price = quote?.key === quoteKey ? quote : null;
  const balance = accounts?.providers.find(item => item.id === draft.provider)?.balance, unit = balance && price?.cost?.[balance.unit], short = configured[draft.provider] && !!balance && unit !== undefined && unit * draft.takes > balance.amount;
  const routes = () => Object.fromEntries(PROVIDER_IDS.flatMap(provider => {
    const found = provider === draft.provider && model ? { model, same: true } : modelOn(models, provider, draft.kind, model, draft.references.length, films.length, sounds.length); if (!found) return [];
    const { count: _, ...options } = modelSettings(found.model, { aspectRatio: draft.aspectRatio, resolution: draft.resolution, count: 1, duration: draft.duration, generateAudio: draft.generateAudio });
    return [[provider, { ...found, request: { provider, kind: draft.kind, model: found.model.id, prompt: draft.prompt.trim() || 'cena', ...options, count: 1, references: draft.references, ...filmInput } }]];
  })) as Partial<Record<ModelProvider, Route>>;
  // Rascunho vazio num provedor sem chave: começa por um que já esteja conectado.
  const settled = useRef(false), connected = PROVIDER_IDS.find(id => configured[id]);
  useEffect(() => {
    if (settled.current || !connected || !models.length) return; settled.current = true;
    if (configured[draft.provider] || draft.prompt || draft.references.length || draft.videos.length || draft.audios.length) return;
    const found = modelOn(models, connected, draft.kind, model, 0); if (found) set({ provider: connected, model: found.model.id });
  }, [connected, models]);
  const cite = (label: string) => set({ prompt: `${latest.current.prompt.trimEnd()} ${label} `.trimStart() });
  const [sending, setSending] = useState(0);
  const addReference = (url: string) => set(isVideoUrl(url) ? { videos: [...latest.current.videos.filter(item => item !== url), url].slice(0, 10) } : isAudioUrl(url) ? { audios: [...latest.current.audios.filter(item => item !== url), url].slice(0, 10) } : { references: [...latest.current.references, url].slice(0, 8) });
  const addFiles = async (files: File[]) => {
    const timed = (file: File) => isVideoUrl(file.name) || isAudioUrl(file.name), usable = files.filter(file => file.type.startsWith('image/') || timed(file));
    if (files.length && !usable.length) return notify('Use imagem (PNG, JPG, WebP), vídeo (MP4, MOV, WebM) ou áudio (MP3, WAV, M4A, OGG, AAC, FLAC).');
    if (draft.kind === 'image' && usable.some(timed)) notify('Vídeo e áudio de referência só valem para gerar vídeo.');
    setSending(count => count + 1);
    for (const file of usable.slice(0, 10)) { if (timed(file) && latest.current.kind === 'image') continue; try { addReference((await uploadFile(projectId, file, 'Referencias')).url); } catch (error) { notify(message(error)); } }
    setSending(count => count - 1);
    onStarted();
  };
  const generate = async () => {
    if (busy) return;
    if (!draft.prompt.trim()) return notify('Escreva o que você quer ver na cena.');
    if (!configured[draft.provider]) return onConnect();
    if (sending) return notify('Espere a referência terminar de carregar.');
    if (problem) return notify(problem);
    if (!model && draft.provider !== 'openrouter') { setPicker('model'); return notify('Este modelo saiu do catálogo. Escolha outro.'); }
    setBusy(true); let started = 0;
    try { for (let take = 0; take < draft.takes; take++) { await api('/generate', { method: 'POST', body: JSON.stringify({ ...request, requestId: crypto.randomUUID() }) }); started++; onStarted(); } }
    catch (error) { notify(started ? `${started} de ${draft.takes} takes enviados. ${message(error)}` : message(error)); } finally { setBusy(false); }
  };
  const genre = CINEMA[0].choices.find(choice => choice.id === draft.choices.genre) ?? CINEMA[0].choices[0], preset = PRESETS.find(choice => choice.id === draft.choices.preset) ?? PRESETS[0];
  const switchKind = (kind: 'image' | 'video') => { const other = draft.provider === 'higgsfield' ? undefined : modelOn(models, draft.provider, kind, undefined, draft.references.length); set({ kind, model: other?.model.id ?? DEFAULT_MODELS.cinema[kind], provider: other ? draft.provider : 'higgsfield' }); };
  return <section className={`st-composer ${dragging ? 'dragging' : ''}`} aria-label="Criar" onDragOver={event => { event.preventDefault(); event.stopPropagation(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); event.stopPropagation(); setDragging(false); void addFiles([...event.dataTransfer.files]); }}>
    <div className="st-composer-main">
      <div className="st-source">
      <button className="st-chip st-model" aria-label="Modelo" onClick={() => setPicker('model')}><ModelLogo model={draft.model}/><span>{model ? model.canonicalId || model.name : modelDisplayName(draft.model)}</span><Icon name="chevron-down" size={11}/></button>
      <ProviderChip provider={draft.provider} accounts={accounts} configured={configured} routes={routes} takes={draft.takes} short={short} onPick={(provider, route) => set({ provider, model: route.model.id })}/>
      {short && <span className="st-short" role="status">Saldo menor que o preço</span>}
      {mode === 'cinema' && <div className="st-kind" role="group" aria-label="Tipo">{([['video', 'Vídeo'], ['image', 'Imagem']] as const).map(([kind, label]) => <button key={kind} className={draft.kind === kind ? 'on' : ''} aria-pressed={draft.kind === kind} onClick={() => draft.kind !== kind && switchKind(kind)}>{label}</button>)}</div>}
      {mode !== 'imagem' && <button className="st-look" onClick={() => setPicker(mode === 'cinema' ? 'genre' : 'preset')}><img src={mode === 'cinema' ? `/arte/generos/${genre.id}.jpg` : `/arte/movimentos/${preset.id}.jpg`} alt=""/><span><small>{mode === 'cinema' ? 'Gênero' : 'Câmera'}</small>{mode === 'cinema' ? genre.name : preset.name}</span></button>}
      </div>
      <div className="st-write">
        <div className="st-refs"><Menu label="Adicionar referência" className="st-add" trigger={<><Icon name="plus" size={14}/>{!draft.references.length && !films.length && !sounds.length && (draft.kind === 'video' ? 'Imagem, vídeo ou áudio' : 'Referência')}</>} items={[{ label: 'Do computador', value: 'upload', icon: 'upload' }, { label: 'Dos meus projetos', value: 'pick', icon: 'folder' }]} onSelect={value => value === 'upload' ? input.current?.click() : setPicker('reference')}/>{draft.references.map((url, index) => <span key={url + index}><img src={url} alt={`Referência ${index + 1}`}/><button className="st-cite" title="Citar no prompt" aria-label={`Citar ${mentionLabel('image', index + 1)}`} onClick={() => cite(mentionLabel('image', index + 1))}>{mentionLabel('image', index + 1)}</button><button aria-label={`Remover referência ${index + 1}`} onClick={() => set({ references: draft.references.filter((_, item) => item !== index), prompt: dropMention(draft.prompt, 'image', index + 1) })}><Icon name="close" size={10}/></button></span>)}{films.map((url, index) => <span key={url} className="st-film"><video src={`${url}#t=0.1`} muted preload="metadata" aria-label={`Vídeo de referência ${index + 1}`}/>{!!filmSeconds[index] && <small>{Math.round(filmSeconds[index]!)}s</small>}<button className="st-cite" title="Citar no prompt" aria-label={`Citar ${mentionLabel('video', index + 1)}`} onClick={() => cite(mentionLabel('video', index + 1))}>{mentionLabel('video', index + 1)}</button><button aria-label={`Remover vídeo ${index + 1}`} onClick={() => set({ videos: draft.videos.filter(item => item !== url), prompt: dropMention(draft.prompt, 'video', index + 1) })}><Icon name="close" size={10}/></button></span>)}{sounds.map((url, index) => <span key={url} className="st-film"><button className="st-sound" title={`Ouvir ${decodeURIComponent(url.split('/').pop() ?? '')}`} aria-label={`Ouvir áudio de referência ${index + 1}`} onClick={event => { const player = event.currentTarget.querySelector('audio')!; if (player.paused) void player.play().catch(() => notify('Não consegui tocar este áudio aqui.')); else player.pause(); }}><Icon name="volume" size={17}/><audio src={url} preload="none"/></button>{!!soundSeconds[index] && <small>{Math.round(soundSeconds[index]!)}s</small>}<button className="st-cite" title="Citar no prompt" aria-label={`Citar ${mentionLabel('audio', index + 1)}`} onClick={() => cite(mentionLabel('audio', index + 1))}>{mentionLabel('audio', index + 1)}</button><button aria-label={`Remover áudio ${index + 1}`} onClick={() => set({ audios: draft.audios.filter(item => item !== url), prompt: dropMention(draft.prompt, 'audio', index + 1) })}><Icon name="close" size={10}/></button></span>)}{sending > 0 && <em role="status">Carregando…</em>}</div>
        {problem && <p className="st-film-note" role="status">{problem}{swap?.found && <button onClick={() => set({ provider: swap.provider, model: swap.found!.model.id })}>Usar {swap.found.model.canonicalId ?? swap.found.model.name} no {PROVIDER_NAMES[swap.provider]}</button>}</p>}
        {draft.provider === 'openrouter' && !problem && !/gemini-omni/.test(draft.model) && films.length + sounds.length > 0 && <p className="st-note muted">{configured.higgsfield || configured.vidlab ? `O OpenRouter só lê vídeo e áudio por link, então o arquivo sobe pela sua conta do ${configured.higgsfield ? 'Higgsfield' : 'VidLab'}.` : 'O OpenRouter só lê vídeo e áudio por link. Conecte também o Higgsfield ou o VidLab para o arquivo subir por lá.'}</p>}
        <MentionField aria-label="Prompt" media={[...draft.references.map(url => ({ url, kind: 'image' as const })), ...films.map(url => ({ url, kind: 'video' as const })), ...sounds.map(url => ({ url, kind: 'audio' as const }))]} onAdd={() => setPicker('reference')} placeholder={mode === 'cinema' ? 'Descreva o plano: quem, onde, o que acontece' : mode === 'video' ? 'Descreva o vídeo' : 'Descreva a imagem'} value={draft.prompt} maxLength={15000} rows={4} onChange={prompt => set({ prompt })} onPaste={event => { const files = [...event.clipboardData.files]; if (files.length) { event.preventDefault(); void addFiles(files); } }} onKeyDown={event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void generate(); } }}/>
      </div>
    <div className="st-chips">
      <RatioPicker label="Proporção" className="st-chip" value={settings.aspectRatio} options={caps?.aspectRatios ?? ['16:9', '9:16', '1:1', '4:3', '3:4']} onChange={aspectRatio => set({ aspectRatio })}/>
      <QualityPicker label="Qualidade" className="st-chip" value={settings.resolution} options={caps?.resolutions ?? ['1K', '2K', '4K']} onChange={resolution => set({ resolution })}/>
      <DurationPicker label="Duração" className="st-chip" value={settings.duration} choices={durations} onChange={duration => set({ duration })}/>
      {settings.generateAudio !== undefined && <button className={`st-chip ${settings.generateAudio ? 'on' : ''}`} aria-pressed={settings.generateAudio} onClick={() => set({ generateAudio: !settings.generateAudio })}><Icon name="volume" size={13}/>{settings.generateAudio ? 'Com som' : 'Sem som'}</button>}
      {mode === 'cinema' && CINEMA.slice(1).filter(control => draft.kind === 'video' || !control.videoOnly).map(control => { const value = draft.choices[control.id] ?? control.choices[0].id, choice = control.choices.find(item => item.id === value) ?? control.choices[0]; return <Menu key={control.id} label={control.label} className={`st-chip ${draft.choices[control.id] && choice.direction ? 'on' : ''}`} trigger={<><span>{draft.choices[control.id] && choice.direction ? choice.name : control.label}</span><Icon name="chevron-down" size={11}/></>} items={control.choices.map(item => ({ label: item.name, value: item.id, selected: item.id === value }))} onSelect={next => set({ choices: { ...draft.choices, [control.id satisfies ControlId]: next } })}/>; })}
      <button className={`st-chip st-scene ${draft.title ? 'on' : ''}`} title={draft.title || undefined} onClick={() => setPicker('name')}><Icon name="text" size={13}/><span>{draft.title || 'Nome da cena'}</span></button>
      <Menu label="Pasta de destino" className={`st-chip ${draft.folder ? 'on' : ''}`} trigger={<><Icon name="folder" size={13}/><span title={draft.folder || undefined}>{draft.folder || 'Pasta'}</span><Icon name="chevron-down" size={11}/></>} items={[{ label: 'Fora das pastas', value: '', selected: !draft.folder }, ...[...new Set([...folders, ...(draft.folder ? [draft.folder] : [])])].map(name => ({ label: name, value: name, selected: name === draft.folder }))]} onSelect={folder => set({ folder })}/>
      <Stepper label="Takes" icon="layers" className="st-chip" value={draft.takes} max={4} onChange={takes => set({ takes })}/>
    </div>
    </div>
    {ready && price?.error && <p className="st-price-note" role="status">{price.error}</p>}
    <button className="st-generate" disabled={busy} onClick={() => void generate()}><strong>{!configured[draft.provider] ? 'Conectar chave' : busy ? 'Enviando…' : 'Gerar'}</strong>{ready && <small title={price?.error}>{price ? price.cost ? `${price.cost.estimated ? '≈ ' : ''}${money(price.cost, draft.takes)}` : 'sem preço antes' : 'calculando…'}</small>}</button>
    <input ref={input} type="file" accept={`image/png,image/jpeg,image/webp${draft.kind === 'video' ? ',video/mp4,video/quicktime,video/webm,.mov,' + AUDIO_ACCEPT : ''}`} multiple hidden onChange={event => { void addFiles([...event.target.files ?? []]); event.target.value = ''; }}/>
    <ChoiceGrid title="Gênero" open={picker === 'genre'} onClose={() => setPicker(null)} folder="generos" choices={CINEMA[0].choices} value={genre.id} onChange={value => set({ choices: { ...draft.choices, genre: value } })}/>
    <ChoiceGrid title="Movimento de câmera" open={picker === 'preset'} onClose={() => setPicker(null)} folder="movimentos" choices={PRESETS} value={preset.id} onChange={value => set({ choices: { ...draft.choices, preset: value } })}/>
    <Modal open={picker === 'name'} onOpenChange={open => !open && setPicker(null)} title="Nome da cena"><form className="form-stack" onSubmit={event => { event.preventDefault(); setPicker(null); }}><label>Cena<input className="text-input" autoFocus maxLength={120} placeholder="Ex.: S03 Carro na chuva" value={draft.title} onChange={event => set({ title: event.target.value })}/></label><label>Pasta (opcional)<input className="text-input" maxLength={80} placeholder="Ex.: Keyframes" value={draft.folder} onChange={event => set({ folder: event.target.value })}/></label><p className="muted st-note">Cada geração com o mesmo nome vira v01, v02, v03. Sem nome, uso o começo do prompt.</p><button className="button primary">Pronto</button></form></Modal>
    {picker === 'reference' && <ReferencePicker projectId={projectId} films={draft.kind === 'video'} onClose={() => setPicker(null)} onPick={addReference}/>}
    <ModelPicker node={picker === 'model' ? { ...newNode(draft.kind), model: draft.model, provider: draft.provider } : null} hasReferences={draft.references.length + films.length + sounds.length > 0} onClose={() => setPicker(null)} onConnect={onConnect} onSelect={(id, provider, entry) => {
      const kind = entry?.kind === 'image' || entry?.kind === 'video' ? entry.kind : draft.kind;
      if (mode !== 'cinema' && kind !== (mode === 'imagem' ? 'image' : 'video')) return notify(kind === 'image' ? 'Esse é um modelo de imagem. Use a aba Imagem.' : 'Esse é um modelo de vídeo. Use a aba Vídeo.');
      set({ model: id, provider, kind }); }}/>
  </section>;
}
export function localReference(file: StudioFile, projectId: string) { return file.projectId === projectId ? Promise.resolve(file.url) : fileAction(file, 'copy', { projectId, category: 'Referencias', folder: '' }).then(copy => copy.url); }
