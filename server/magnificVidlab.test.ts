import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { modelOn, type CatalogModel } from '../shared/modelCatalog.js';
import { Accounts } from './accounts.js';
import { Assistants } from './assistants.js';
import { Credentials } from './credentials.js';
import type { Library } from './library.js';
import { magnificModels } from './magnific.js';
import { openRouterImageCost, openRouterVideoCost } from './openrouterPricing.js';
import { generationSchema, Providers } from './providers.js';

const png = `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]).toString('base64')}`;
const catalog = { data: [
  { id: 'kling-3.0', name: 'Kling 3.0', kind: 'video', params: { prompt: { required: true }, images: { max: 2 }, image_mode: { values: ['first_frame', 'reference'] }, duration: { min: 3, max: 15 }, resolution: { values: ['720p', '1080p'] }, aspect_ratio: { values: ['16:9', '9:16'] }, generate_audio: { values: [true, false] } } },
  { id: 'motion-copy', name: 'Motion Copy', kind: 'video', params: { prompt: {}, video: { required: true } } },
  { id: 'voz', name: 'Voz', kind: 'audio', params: {} },
] };
function setup(answer: (url: string, init: RequestInit) => unknown, environment: NodeJS.ProcessEnv = { VIDLAB_API_KEY: 'vidlab_sk_teste', MAGNIFIC_API_KEY: 'chave-magnific', HF_KEY: 'a:bcdefgh', OPENROUTER_API_KEY: 'sk-or-teste' }) {
  const calls: { url: string; init: RequestInit; headers: Headers; body: Record<string, unknown> }[] = [];
  const providers = new Providers(new Credentials(environment), async (input, init = {}) => { const url = String(input); calls.push({ url, init, headers: new Headers(init.headers), body: typeof init.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : {} }); const result = url.endsWith('/v1/models') ? catalog : answer(url, init); return result instanceof Response ? result : Response.json(result); });
  return { providers, calls };
}
const take = (input: object) => generationSchema.parse({ kind: 'video', prompt: 'Carro na chuva', resolution: '720p', duration: 5, count: 1, ...input });
const signal = () => new AbortController().signal;

test('VidLab: catálogo, preço sem chave, upload, envio único e resultado', async () => {
  const { providers, calls } = setup(url => url.endsWith('/estimate') ? { data: { price_usd: .85 } } : url.endsWith('/uploads') ? { data: { url: 'https://files.vidlab.ai/a.png' } } : url.endsWith('/generations') ? { data: { id: 'gen_1', status: 'queued' } } : { data: { id: 'gen_1', status: 'succeeded', outputs: [{ url: 'https://files.vidlab.ai/v.mp4' }], price_usd: .85 } });
  const { models } = await providers.models('vidlab', 'video');
  assert.deepEqual(models.map(model => [model.id, model.supported]), [['kling-3.0', true], ['motion-copy', true]]);
  await assert.rejects(providers.estimate(take({ provider: 'vidlab', model: 'motion-copy', references: [] })), /parte de um vídeo/);
  const input = take({ provider: 'vidlab', model: 'kling-3.0', references: [png], generateAudio: true });
  assert.deepEqual(await providers.estimate(input), { usd: .85, estimated: false });
  assert.equal(calls.at(-1)!.headers.get('authorization'), null, 'preço não manda a chave');
  assert.ok(!JSON.stringify(calls.at(-1)!.body).includes('base64'), 'preço não manda a imagem');
  const sent = await providers.submit(input, signal(), 'abc');
  assert.deepEqual([sent.id, sent.status], ['gen_1', 'queued']);
  const upload = calls.find(call => call.url.endsWith('/uploads'))!; assert.equal(upload.headers.get('content-type'), 'image/png'); assert.equal(upload.headers.get('authorization'), 'Bearer vidlab_sk_teste');
  assert.equal(calls.at(-1)!.headers.get('idempotency-key'), 'abc');
  assert.deepEqual(calls.at(-1)!.body, { model: 'kling-3.0', input: { prompt: 'Carro na chuva', resolution: '720p', aspect_ratio: '16:9', duration: 5, generate_audio: true, images: ['https://files.vidlab.ai/a.png'], image_mode: 'first_frame' } });
  assert.deepEqual(await providers.poll('vidlab', 'gen_1', signal()), { id: 'gen_1', status: 'completed', images: [{ url: 'https://files.vidlab.ai/v.mp4' }], usage: { cost: .85 } });
  await assert.rejects(providers.submit(take({ provider: 'vidlab', model: 'kling-3.0', duration: 20 }), signal(), 'x'), /duração/);
});

test('Magnific: preço simulado, tabela com imagem local, envio e arquivo original', async () => {
  const table = { data: { endpoints: [{ path: '/v2/videos/generate/kling-30', credits: 100, quantity: { from_param: 'duration', default: 5 }, defaults: { resolution: '720p' }, variants: [{ when: [{ param: 'resolution', op: 'equals', value: '1080p' }], credits: 150, quantity: { from_param: 'duration' } }] }] } };
  const { providers, calls } = setup(url => url.includes('dry_run') ? { data: [{ slug: 'kling-30' }], meta: { credits: 700 } } : url.endsWith('/credit-prices') ? table : url.endsWith('/download') ? { data: { url: 'https://cdn.magnific.com/p.mp4', download_url: 'https://cdn.magnific.com/original.mp4' } } : url.includes('/creations/') ? { data: { creation_id: 'c1', status: 'completed', url: 'https://cdn.magnific.com/p.mp4' } } : { data: [{ creation_id: 'c1', status: 'queued' }] });
  assert.ok((await providers.models('magnific', 'video')).models.some(model => model.id === 'kling-30'));
  assert.deepEqual(await providers.estimate(take({ provider: 'magnific', model: 'kling-30' })), { credits: 700, estimated: false });
  assert.equal(calls.at(-1)!.headers.get('x-magnific-api-key'), 'chave-magnific'); assert.equal(calls.at(-1)!.headers.get('authorization'), null);
  assert.deepEqual(await providers.estimate(take({ provider: 'magnific', model: 'kling-30', references: [png] })), { credits: 500, estimated: false });
  assert.deepEqual(await providers.estimate(take({ provider: 'magnific', model: 'kling-30', resolution: '1080p', references: [png] })), { credits: 750, estimated: false });
  const sent = await providers.submit(take({ provider: 'magnific', model: 'kling-30', references: [png, png] }), signal());
  assert.equal(sent.id, 'c1'); assert.deepEqual(Object.keys(calls.at(-1)!.body.keyframes as object), ['start', 'end']);
  assert.deepEqual((await providers.poll('magnific', 'c1', signal())).images, [{ url: 'https://cdn.magnific.com/original.mp4' }]);
  const refused = setup(() => Response.json({ code: 'insufficient_credits', message: 'no' }, { status: 402 }));
  await assert.rejects(refused.providers.submit(take({ provider: 'magnific', model: 'kling-30' }), signal()), /Saldo insuficiente no Magnific/);
});

test('OpenRouter: preço de tabela por segundo, por token e por imagem', () => {
  const input = take({ provider: 'openrouter', model: 'google/veo-3.1', resolution: '1080p', duration: 8, generateAudio: true });
  assert.deepEqual(openRouterVideoCost({ duration_seconds_with_audio: '0.40', duration_seconds_with_audio_4k: '0.60', duration_seconds_without_audio: '0.20' }, input), { usd: 3.2, estimated: true });
  assert.equal(openRouterVideoCost({ duration_seconds_with_audio: '0.40', duration_seconds_without_audio: '0.20' }, { ...input, generateAudio: false })!.usd, 1.6);
  assert.equal(openRouterVideoCost({ cents_per_video_output_second_720p: '14' }, { ...input, resolution: '720p', duration: 10 })!.usd, 1.4);
  assert.equal(openRouterVideoCost({ video_tokens: '0.000007' }, { ...input, resolution: '720p', duration: 5 })!.usd, .756);
  assert.equal(openRouterVideoCost(undefined, input), null);
  const pricing = { data: { endpoints: [{ pricing: [{ billable: 'output_image', unit: 'image', cost_usd: .13 }, { billable: 'output_image', unit: 'image', cost_usd: .17, variant: '4k' }] }] } }, image = { ...input, kind: 'image' as const };
  assert.equal(openRouterImageCost(pricing, { ...image, resolution: '4K' })!.usd, .17); assert.equal(openRouterImageCost(pricing, { ...image, resolution: '1K' })!.usd, .13);
  assert.equal(openRouterImageCost(pricing, { ...image, resolution: '2K' }), null, 'sem preço certo, não invento');
});

test('Saldos: real, digitado menos gasto, e erro de uma conta não derruba as outras', async () => {
  const root = await mkdtemp(join(tmpdir(), 'saldos-'));
  try {
    const { providers } = setup(url => url.endsWith('/balance') ? { data: { available_usd: 12.5 } } : url.endsWith('/v2/account') ? { data: { profile: { email: 'pessoa@example.com' }, plan: { tier: 'pro', product_name: 'Pro' }, credits: { available: 4200 } } } : url.endsWith('/credits') ? Response.json({}, { status: 403 }) : url.endsWith('/key') ? Response.json({}, { status: 500 }) : {});
    const rows = [{ provider: 'higgsfield', createdAt: '2999-01-01', usd: 1.25 }, { provider: 'higgsfield', createdAt: '2000-01-01', usd: 9 }], assistants = { accounts: async () => [] } as unknown as Assistants;
    const accounts = new Accounts(providers, assistants, { costs: async () => rows } as unknown as Library, join(root, 'private', 'balances.json'));
    const by = async () => Object.fromEntries((await accounts.list()).providers.map(account => [account.id, account]));
    const first = await by(); assert.deepEqual(first.vidlab.balance, { amount: 12.5, unit: 'usd', source: 'api' }); assert.deepEqual(first.magnific.balance, { amount: 4200, unit: 'credits', source: 'api' }); assert.equal(first.higgsfield.balance, undefined); assert.ok(first.openrouter.error);
    assert.ok(!JSON.stringify(first).includes('pessoa@'), 'dados da conta não saem daqui');
    await accounts.type({ provider: 'higgsfield', amount: 20 }); assert.deepEqual((await by()).higgsfield.balance, { amount: 18.75, unit: 'usd', source: 'manual' });
    await accounts.type({ provider: 'higgsfield', amount: null }); assert.equal((await by()).higgsfield.balance, undefined);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Chaves novas ficam num arquivo à parte: a versão anterior continua abrindo as dela', async () => {
  const root = await mkdtemp(join(tmpdir(), 'chaves-')), path = join(root, 'private', 'credentials.json');
  try {
    const credentials = new Credentials({}, path); credentials.set({ provider: 'openrouter', apiKey: 'sk-or-12345678' }); credentials.set({ provider: 'vidlab', apiKey: 'vidlab_sk_12345678' });
    assert.deepEqual(Object.keys((JSON.parse(await readFile(path, 'utf8')) as { providers: object }).providers), ['openrouter']);
    const again = new Credentials({}, path); assert.equal(again.header('vidlab'), 'Bearer vidlab_sk_12345678'); assert.equal(again.header('openrouter'), 'Bearer sk-or-12345678');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Claude e GPT: login, limites e texto pelos programas instalados, sem chave no ambiente', { skip: process.platform === 'win32' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'programas-'));
  try {
    const program = async (name: string, code: string) => { const path = join(root, name); await writeFile(path, `#!${process.execPath}\n${code}`); await chmod(path, 0o755); return path; };
    const claude = await program('claude', `const a=process.argv.slice(2);let t='';if(process.env.ANTHROPIC_API_KEY)process.exit(9);
if(a[0]==='auth')console.log(JSON.stringify({loggedIn:true,subscriptionType:'max'}));
else process.stdin.on('data',d=>{t+=d;if(a.includes('stream-json')&&t.includes('\\n'))console.log(JSON.stringify({type:'control_response',response:{subtype:'success',request_id:'uso',response:{subscription_type:'max',rate_limits:{five_hour:{utilization:42,resets_at:'2030-01-01T00:00:00Z'},seven_day:{utilization:10,resets_at:null}}}}}));}).on('end',()=>{if(!a.includes('stream-json'))console.log(JSON.stringify({result:'{"pedido":'+t.includes('abertura')+',"modelo":"'+a[a.indexOf('--model')+1]+'"}'}))});`);
    const codex = await program('codex', `const a=process.argv.slice(2),fs=require('fs');if(a[0]==='exec'){fs.writeFileSync(a[a.indexOf('-o')+1],'{"gpt":true}');process.exit(0)}
require('readline').createInterface({input:process.stdin}).on('line',l=>{const m=JSON.parse(l);const r={1:{},2:{account:{type:'chatgpt',email:'pessoa@example.com',planType:'plus'}},3:{rateLimits:{primary:{usedPercent:81,windowDurationMins:300,resetsAt:1893456000},secondary:{usedPercent:5,windowDurationMins:10080,resetsAt:null}}}}[m.id];if(r)console.log(JSON.stringify({id:m.id,result:r}))});`);
    const assistants = new Assistants({ PATH: process.env.PATH, ESTUDIO_CLAUDE: claude, ESTUDIO_CODEX: codex, ANTHROPIC_API_KEY: 'nao-usar' });
    const accounts = await assistants.accounts();
    assert.deepEqual(accounts[0], { id: 'claude', installed: true, loggedIn: true, plan: 'max', limits: [{ label: '5 horas', used: 42, resetsAt: '2030-01-01T00:00:00Z' }, { label: 'Semana', used: 10 }] });
    assert.deepEqual(accounts[1].limits.map(limit => [limit.label, limit.used]), [['5 horas', 81], ['Semana', 5]]); assert.ok(!JSON.stringify(accounts).includes('pessoa@'));
    assert.equal(await assistants.write('claude', 'opus', 'Regras', 'Uma abertura', signal()), '{"pedido":true,"modelo":"opus"}');
    assert.equal(await assistants.write('gpt', 'padrao', 'Regras', 'Uma abertura', signal()), '{"gpt":true}');
    await assert.rejects(assistants.write('claude', '--dangerously', 'R', 'x', signal()), /Escolha um modelo/);
    assert.deepEqual(await new Assistants({ ESTUDIO_CLAUDE: '/nao/existe', ESTUDIO_CODEX: '/nao/existe' }).account('gpt'), { id: 'gpt', installed: false, loggedIn: false, limits: [] });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Trocar de provedor acha o mesmo modelo, ou um equivalente', () => {
  const magnific = magnificModels('video').models, other: CatalogModel = { id: 'kwaivgi/kling', name: 'Kling: Kling 3.0', provider: 'openrouter', kind: 'video' };
  assert.deepEqual([modelOn(magnific, 'magnific', 'video', other, 0)].map(found => [found?.model.id, found?.same]), [['kling-30', true]]);
  assert.equal(modelOn(magnific, 'magnific', 'video', { ...other, name: 'Só aqui' }, 0)?.same, false);
  assert.equal(modelOn(magnific, 'vidlab', 'video', other, 0), undefined);
});

test('Vídeo de referência: limites do modelo, preço com a duração e arquivo lido só no envio', async () => {
  const wan = { id: 'wan-4-preview', name: 'Wan 4 Preview', kind: 'video', params: { prompt: { required: true }, images: { max: 9 }, image_mode: { values: ['first_frame', 'reference'] }, videos: { max: 2, file: { types: ['video/mp4'], mb: 1, seconds: { min: 2, max: 45, total: 45 } } }, extra: { keys: ['video_seconds'] }, duration: { min: 4, max: 45 }, resolution: { values: ['480p'] } } }, single = { ...wan, id: 'um-so', name: 'Um só', params: { ...wan.params, videos: undefined, extra: undefined, video: {} } };
  const calls: { url: string; init: RequestInit }[] = [], providers = new Providers(new Credentials({ VIDLAB_API_KEY: 'vidlab_sk_teste', MAGNIFIC_API_KEY: 'chave-magnific' }), async (input, init = {}) => { const url = String(input); calls.push({ url, init }); return Response.json(url.endsWith('/models') ? { data: [...catalog.data, wan, single] } : url.endsWith('/uploads') ? { data: { url: 'https://files.vidlab.ai/v.mp4' } } : url.endsWith('/estimate') ? { data: { price_usd: .5 } } : { data: { id: 'g', status: 'queued' } }); });
  const input = (): { input: Record<string, unknown> } => JSON.parse(String(calls.at(-1)!.init.body)) as { input: Record<string, unknown> };
  assert.deepEqual(((await providers.models('vidlab', 'video')).models.find(model => model.id === wan.id)!.capabilities as { videoReferences?: object }).videoReferences, { max: 2, mb: 1, types: ['video/mp4'], minSeconds: 2, maxSeconds: 45, totalSeconds: 45 });
  const root = await mkdtemp(join(tmpdir(), 'video-')), path = join(root, 'a.mp4'); await writeFile(path, 'conteudo');
  try {
    const url = '/api/projects/p1/files/Referencias/a.mp4', base = { provider: 'vidlab', model: wan.id, resolution: '480p', videos: [url], videoSeconds: 9.2 }, open = (size: number, mime = 'video/mp4') => async () => ({ path, size, mime });
    assert.deepEqual(await providers.estimate(take(base)), { usd: .5, estimated: false }); assert.deepEqual(input().input.extra, { video_seconds: 10 }); assert.ok(!String(calls.at(-1)!.init.body).includes('Referencias'), 'preço não mostra o nome do arquivo');
    await providers.submit(take({ ...base, references: [png] }), signal(), 'id', open(8));
    assert.deepEqual([input().input.videos, input().input.image_mode], [['https://files.vidlab.ai/v.mp4'], 'reference'], 'com vídeo, a imagem é referência e não primeiro quadro');
    assert.equal(new Headers(calls.filter(call => call.url.endsWith('/uploads')).at(-1)!.init.headers).get('authorization'), 'Bearer vidlab_sk_teste');
    await providers.submit(take({ ...base, model: single.id }), signal(), 'id', open(8)); assert.equal(input().input.video, 'https://files.vidlab.ai/v.mp4'); assert.equal(input().input.extra, undefined);
    const before = calls.filter(call => call.url.endsWith('/generations')).length;
    await assert.rejects(providers.submit(take({ ...base, videos: [url, url, url] }), signal(), 'id', open(8)), /no máximo 2 vídeos/);
    await assert.rejects(providers.submit(take(base), signal(), 'id', open(2_000_000)), /até 1 MB/);
    await assert.rejects(providers.submit(take(base), signal(), 'id', open(8, 'video/webm')), /em MP4/);
    await assert.rejects(providers.submit(take({ ...base, model: 'kling-3.0', resolution: '720p' }), signal(), 'id', open(8)), /não aceita vídeo/);
    await assert.rejects(providers.submit(take({ ...base, provider: 'magnific', model: 'kling-30' }), signal(), 'id', open(8)), /não aceita vídeo/);
    assert.equal(calls.filter(call => call.url.endsWith('/generations')).length, before, 'nada recusado chega a ser cobrado');
    assert.throws(() => take({ ...base, videos: ['/etc/passwd'] })); assert.throws(() => take({ ...base, videos: ['/api/projects/p1/files/../../segredo.mp4'] }));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Áudio de referência: cada provedor recebe no campo certo, e o que não serve é recusado antes de cobrar', async () => {
  const sounds = { max: 2, file: { types: ['audio/mpeg', 'audio/wav'], mb: 1, seconds: { min: 2, max: 30, total: 30 } } }, params = { prompt: { required: true }, images: { max: 9 }, image_mode: { values: ['first_frame', 'reference'] }, audios: sounds, duration: { min: 4, max: 30 }, resolution: { values: ['720p'] } };
  const solo = { id: 'canta', name: 'Canta', kind: 'video', params }, paired = { ...solo, id: 'com-imagem', limits: [{ when: { audios: { min: 1 }, images: { max: 0 }, video: [false], videos: { max: 0 } }, then: { audios: { max: 0 } } }] };
  const modalities = (...types: string[]) => types.map(type => ({ type })), openrouter = { data: [{ id: 'bytedance/seedance-2.5', name: 'Seedance 2.5', input_modalities: modalities('text', 'image', 'video', 'audio'), supported_durations: [5], supported_resolutions: ['720p'], supported_aspect_ratios: ['16:9'], supported_frame_images: ['first_frame', 'last_frame'], supported_tasks: ['generate', 'edit'] }, { id: 'x-ai/grok-imagine-video', name: 'Grok', input_modalities: modalities('text', 'image', 'video'), supported_tasks: ['generate', 'edit'], supported_durations: [5], supported_resolutions: ['720p'], supported_aspect_ratios: ['16:9'] }] };
  const calls: { url: string; body: Record<string, unknown> }[] = [], make = (environment: NodeJS.ProcessEnv) => new Providers(new Credentials(environment), async (input, init = {}) => {
    const url = String(input); calls.push({ url, body: typeof init.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : {} });
    return Response.json(url.includes('openrouter.ai') ? url.includes('/models') ? openrouter : { id: 'or', status: 'pending' } : url.endsWith('/models') ? { data: [...catalog.data, solo, paired] } : url.endsWith('/uploads') ? { data: { url: 'https://files.vidlab.ai/a.mp3' } } : url.endsWith('/generate-upload-url') ? { upload_url: 'https://envio.example.com/x', public_url: 'https://arquivos.example.com/a.mp3' } : url.includes('magnific') ? { data: [{ creation_id: 'c', status: 'queued' }] } : { request_id: 'r', status: 'queued', data: { id: 'g', status: 'queued', price_usd: .5 } });
  });
  const providers = make({ VIDLAB_API_KEY: 'vidlab_sk_teste', MAGNIFIC_API_KEY: 'chave-magnific', HF_KEY: 'a:bcdefgh', OPENROUTER_API_KEY: 'sk-or-teste' }), root = await mkdtemp(join(tmpdir(), 'audio-')), path = join(root, 'a.mp3'); await writeFile(path, 'conteudo');
  try {
    const url = '/api/projects/p1/files/Referencias/a.mp3', open = (size = 8, mime = 'audio/mpeg') => async () => ({ path, size, mime }), send = (input: object, file = open()) => providers.submit(take({ audios: [url], ...input }), signal(), 'id', file), last = () => calls.at(-1)!.body as { input: Record<string, unknown>; references: unknown; input_references: unknown; task: unknown };
    const found = (await providers.models('vidlab', 'video')).models; assert.deepEqual(['canta', 'com-imagem'].map(id => found.find(model => model.id === id)!.capabilities as { audioReferences?: object }).map(caps => caps.audioReferences), [{ max: 2, mb: 1, types: ['audio/mpeg', 'audio/wav'], minSeconds: 2, maxSeconds: 30, totalSeconds: 30 }, { max: 2, mb: 1, types: ['audio/mpeg', 'audio/wav'], minSeconds: 2, maxSeconds: 30, totalSeconds: 30, needsVisual: true }]);
    await send({ provider: 'vidlab', model: 'canta', references: [png], prompt: 'Dança no ritmo de @audio1' }); assert.deepEqual([last().input.audios, last().input.image_mode, last().input.prompt], [['https://files.vidlab.ai/a.mp3'], 'reference', 'Dança no ritmo de reference audio 1']);
    await send({ provider: 'higgsfield', model: 'bytedance/seedance-2.5/text-to-video', prompt: 'Canta @audio1' }); assert.match(calls.at(-1)!.url, /seedance-2\.5\/reference-to-video/); assert.deepEqual([(calls.at(-1)!.body).audio_urls, (calls.at(-1)!.body).prompt], [['https://arquivos.example.com/a.mp3'], 'Canta @Audio1']);
    await send({ provider: 'magnific', model: 'bytedance-seedance-pro-2.5', references: [png] }); assert.deepEqual(last().references, [{ type: 'image', base64: png }, { type: 'audio', base64: `data:audio/mpeg;base64,${Buffer.from('conteudo').toString('base64')}` }]);
    await send({ provider: 'openrouter', model: 'bytedance/seedance-2.5', references: [png], videos: ['https://a.com/v.mp4'] }); assert.deepEqual([last().input_references, last().task], [[{ type: 'image_url', image_url: { url: png } }, { type: 'video_url', video_url: { url: 'https://a.com/v.mp4' } }, { type: 'audio_url', audio_url: { url: 'https://arquivos.example.com/a.mp3' } }], 'generate']);
    await send({ provider: 'openrouter', model: 'x-ai/grok-imagine-video', audios: [], videos: ['https://a.com/v.mp4'] }); assert.equal(last().task, 'edit'); assert.ok(!('duration' in last()) && !('resolution' in last()));
    const sent = calls.length, refused = async (input: object, reason: RegExp, file = open()) => assert.rejects(send(input, file), reason);
    await refused({ provider: 'vidlab', model: 'com-imagem' }, /precisa de uma imagem/); await refused({ provider: 'vidlab', model: 'kling-3.0' }, /não aceita áudio/); await refused({ provider: 'vidlab', model: 'canta', audios: [url, url, url] }, /no máximo 2 áudios/);
    await refused({ provider: 'vidlab', model: 'canta' }, /até 1 MB/, open(2_000_000)); await refused({ provider: 'vidlab', model: 'canta' }, /em MP3 ou WAV/, open(8, 'audio/ogg')); await refused({ provider: 'vidlab', model: 'canta', prompt: '@audio2' }, /@audio2/);
    await refused({ provider: 'higgsfield', model: 'bytedance/seedance-2.0/text-to-video' }, /precisa de uma imagem/); await refused({ provider: 'magnific', model: 'kling-30' }, /não aceita áudio/); await refused({ provider: 'openrouter', model: 'x-ai/grok-imagine-video' }, /não aceita áudio/);
    assert.ok(calls.slice(sent).every(call => call.url.endsWith('/models')), 'nada recusado envia arquivo nem cobra');
    await assert.rejects(make({ OPENROUTER_API_KEY: 'sk-or-teste' }).submit(take({ provider: 'openrouter', model: 'bytedance/seedance-2.5', audios: [url] }), signal(), 'id', open()), /Conecte também o Higgsfield ou o VidLab/);
    assert.throws(() => take({ provider: 'vidlab', model: 'canta', audios: ['/api/projects/p1/files/Referencias/a.txt'] }));
  } finally { await rm(root, { recursive: true, force: true }); }
});
