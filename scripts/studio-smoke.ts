/** Abre o Estúdio de verdade num navegador, com provedores, Claude e GPT falsos: nenhuma chave, nenhum crédito.
 *  npm run test:estudio            roda e fecha
 *  npm run test:estudio -- fotos   também salva telas em artifacts/ */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../server/app.js';
import type { Assistants } from '../server/assistants.js';
import { Credentials } from '../server/credentials.js';
import { createEmptyMotionScene } from '../shared/emptyMotion.js';

const root = await mkdtemp(join(tmpdir(), 'estudio-tela-')), workspace = join(root, 'StareLore Studio'), photos = process.argv.includes('fotos') ? resolve('artifacts') : '';
if (photos) await mkdir(photos, { recursive: true });
const stills = ['epic', 'noir', 'drama', 'action', 'horror'], sent: { url: string; body: Record<string, unknown> }[] = [], ready = new Map<string, number>(), kinds = new Map<string, 'image' | 'video'>(); let count = 0;
const setups: string[] = [], asked: string[] = [], operating = new Set<string>(), assistants = { mcp: async (id: string) => ({ id, installed: true, state: operating.has(id) ? 'ligado' : 'desligado' }), setMcp: async (id: string, on: boolean) => { if (on) operating.add(id); else operating.delete(id); return { id, installed: true, state: on ? 'ligado' : 'desligado' }; }, setup: async (id: string, step: string) => { setups.push(`${id}/${step}`); }, accounts: async () => [{ id: 'claude', installed: true, loggedIn: true, plan: 'max', limits: [{ label: '5 horas', used: 38, resetsAt: new Date(Date.now() + 7200000).toISOString() }, { label: 'Semana', used: 84, resetsAt: new Date(Date.now() + 2 * 86400000).toISOString() }] }, { id: 'gpt', installed: false, loggedIn: false, limits: [] }], write: async (id: string, model: string, _: string, prompt: string) => { asked.push(`${id}/${model}: ${prompt}`); return `\`\`\`json\n${JSON.stringify({ ...createEmptyMotionScene(), name: 'Abertura' })}\n\`\`\``; } } as unknown as Assistants;
const vidlab = { data: [{ id: 'wan-4-preview', name: 'Wan 4 Preview', kind: 'video', params: { prompt: {}, images: { max: 9 }, image_mode: { values: ['first_frame', 'reference'] }, videos: { max: 10, file: { types: ['video/mp4', 'video/quicktime'], mb: 100, seconds: { min: .5, max: 45, total: 45 } } }, audios: { max: 10, file: { types: ['audio/mpeg', 'audio/wav'], mb: 15, seconds: { min: 2, max: 45, total: 45 } } }, extra: { keys: ['video_seconds'] }, duration: { min: 4, max: 45 }, resolution: { values: ['480p', '720p'] }, aspect_ratio: { values: ['16:9', '9:16'] } } }, { id: 'seedance-2.5', name: 'Seedance 2.5', kind: 'video', params: { prompt: {}, images: { max: 4 }, duration: { min: 4, max: 12 }, resolution: { values: ['720p', '1080p'] }, aspect_ratio: { values: ['16:9', '9:16'] } } }, { id: 'grok-imagine-image-2.0', name: 'Grok Imagine Image 2.0', kind: 'image', params: { prompt: {}, images: { max: 3 }, aspect_ratio: { values: ['16:9', '1:1'] } } }] };
const app = createApp({ assistants, pollIntervalMs: 300, dataDirectory: join(root, 'dados'), workspaceDirectory: workspace, staticDirectory: resolve('dist'), credentials: new Credentials({ HF_KEY: 'falso:falso', MAGNIFIC_API_KEY: 'falso-magnific', VIDLAB_API_KEY: 'vidlab_sk_falso' }), fetch: async (input, init) => {
  const url = String(input);
  if (url.startsWith('https://cdn.example.com/')) return new Response(await readFile(url.endsWith('.mp4') ? 'scripts/fixtures/plano.mp4' : `public/arte/generos/${url.split('/').at(-1)}`));
  if (url === 'https://vidlab.ai/v1/models') return Response.json(vidlab);
  if (url === 'https://vidlab.ai/v1/estimate') return Response.json({ data: { price_usd: .2 } });
  if (url === 'https://vidlab.ai/v1/uploads') { const type = new Headers(init?.headers).get('content-type'); sent.push({ url, body: { type } }); return Response.json({ data: { url: `https://files.vidlab.ai/ref.${type === 'audio/mpeg' ? 'mp3' : 'mp4'}` } }); }
  if (url === 'https://vidlab.ai/v1/generations') { sent.push({ url, body: JSON.parse(String(init?.body)) as Record<string, unknown> }); return Response.json({ data: { id: 'gen_1', status: 'queued' } }); }
  if (url.startsWith('https://vidlab.ai/v1/generations/')) return Response.json({ data: { id: 'gen_1', status: 'succeeded', outputs: [{ url: 'https://cdn.example.com/plano.mp4' }], price_usd: .2 } });
  if (url === 'https://vidlab.ai/v1/balance') return Response.json({ data: { available_usd: 18.4 } });
  if (url.startsWith('https://api.magnific.com/')) {
    if (url.endsWith('/v2/account')) return Response.json({ data: { plan: { product_name: 'Pro' }, credits: { available: 1200 } } });
    if (url.includes('dry_run')) return Response.json({ data: { credits: 700, certainty: 'exact' } });
    if (url.endsWith('/download')) return Response.json({ data: { download_url: 'https://cdn.example.com/plano.mp4' } });
    if (url.includes('/creations/')) return Response.json({ data: { creation_id: 'c1', status: 'completed', url: 'https://cdn.example.com/previa.mp4' } });
    sent.push({ url, body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> }); return Response.json({ data: [{ creation_id: 'c1', status: 'queued' }] }, { status: 202 });
  }
  if (url.startsWith('https://openrouter.ai/')) return Response.json({}, { status: 503 });
  if (url.includes('/estimate/')) return Response.json({ credits: '4', usd: '0.25' });
  if (url.endsWith('/files/generate-upload-url')) return Response.json({ upload_url: 'https://upload.example.com/x', public_url: 'https://cdn.example.com/epic.jpg' });
  if (url.startsWith('https://upload.example.com/')) return new Response(null, { status: 200 });
  const status = /requests\/([^/]+)\/status/.exec(url);
  if (status) return Response.json(Date.now() < ready.get(status[1])! ? { request_id: status[1], status: 'in_progress' } : { request_id: status[1], status: 'completed', ...(kinds.get(status[1]) === 'video' ? { video: { url: 'https://cdn.example.com/plano.mp4' } } : { images: [{ url: `https://cdn.example.com/${stills[count++ % stills.length]}.jpg` }] }) });
  const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>, id = crypto.randomUUID(); sent.push({ url, body }); ready.set(id, Date.now() + 500); kinds.set(id, /video|cinema-studio/.test(url) ? 'video' : 'image');
  return Response.json({ request_id: id, status: 'queued' });
} });
app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), problems: string[] = [];
page.setDefaultTimeout(15000);
page.on('pageerror', error => problems.push(error.message)); page.on('console', entry => { if (entry.type() === 'error') problems.push(entry.text()); });
const shot = async (name: string) => { if (photos) await page.screenshot({ path: join(photos, `${name}.png`) }); };
// As abas fechadas para o fundo continuam montadas; tudo aqui olha só para a que está na frente.
const front = page.locator('.st-page.on');
const mode = (name: string) => front.locator('.st-tabs').getByText(name, { exact: true }).click();
const pin = (name: string) => page.locator('.st-pins').getByRole('button', { name, exact: true }).click();
const create = async (name: string) => { await front.getByRole('button', { name: 'Criar no projeto' }).click(); await page.getByRole('menuitem', { name, exact: true }).click(); };
const cards = (total: number) => page.waitForFunction(value => document.querySelectorAll('.st-page.on .st-card:not(.st-working)').length === value, total);
try {
  await page.goto(base); await page.getByText('Crie o primeiro projeto').waitFor(); await shot('01-vazio');
  await front.getByRole('button', { name: 'Novo projeto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill('Curta Noir'); await page.getByLabel('Cliente ou categoria').fill('Pessoal'); await page.getByRole('button', { name: 'Criar', exact: true }).last().click();
  await front.getByRole('heading', { name: 'Curta Noir' }).waitFor();
  // Imagem, dois takes, numa aba própria
  await create('Imagem'); await front.getByLabel('Prompt').fill('Detetive parado na chuva'); await page.getByText('4 créditos').waitFor();
  await front.getByRole('button', { name: 'Nome da cena' }).click(); await page.getByLabel('Cena', { exact: true }).fill('S01 Detetive'); await page.getByRole('button', { name: 'Pronto' }).click();
  await front.getByRole('button', { name: 'Proporção', exact: true }).click(); await shot('04b-proporcao'); await page.keyboard.press('Escape');
  await front.getByRole('group', { name: 'Takes' }).getByRole('button', { name: 'Mais um' }).click(); await page.getByText('8 créditos').waitFor();
  await front.locator('.st-generate').click(); await front.locator('.st-working .brand-spin').first().waitFor(); await shot('02-gerando'); await cards(2); await shot('02-imagem');
  assert.equal((await readdir(join(workspace, 'Clientes/Pessoal/Curta Noir/Imagens'))).length, 2);
  // Animar leva a imagem para o Vídeo e troca a rota do modelo
  await front.locator('.st-card-media').first().click(); await page.getByText('Copiar', { exact: true }).waitFor(); await shot('03-detalhe');
  // No aplicativo, minimizar, maximizar e fechar ficam nos 47px de cima: nada da janela aberta pode entrar ali
  await page.evaluate(() => { document.documentElement.dataset.app = '1'; }); assert.ok((await page.locator('.st-detail').boundingBox())!.y >= 47); await shot('03b-detalhe-app'); await page.evaluate(() => { delete document.documentElement.dataset.app; });
  await page.locator('.st-info').getByRole('button', { name: 'Animar' }).click(); await front.locator('.st-refs img').waitFor();
  // Duração na régua
  const seconds = front.getByRole('button', { name: 'Duração', exact: true }), short = await seconds.innerText(); await seconds.click(); const ruler = page.getByRole('slider', { name: 'Duração' }); await ruler.press('End'); await shot('04a-duracao'); await page.waitForFunction(text => document.querySelector('.st-page.on [aria-label="Duração"]')?.textContent !== text, short);
  await ruler.press('Home'); await page.keyboard.press('Escape'); await ruler.waitFor({ state: 'detached' });
  await front.getByLabel('Prompt').fill('Ele vira o rosto devagar'); await front.locator('.st-look').click(); await page.waitForFunction(() => { const clips = [...document.querySelectorAll<HTMLVideoElement>('.st-choices video')]; return clips.length === 11 && clips.every(clip => clip.readyState >= 2 && !clip.paused); }); await shot('04-movimentos'); await page.getByRole('button', { name: 'Dolly zoom' }).click();
  await front.locator('.st-generate').click(); await cards(1); await shot('05-video');
  const video = sent.at(-1)!; assert.match(video.url, /image-to-video/); assert.match(String(video.body.prompt), /^Ele vira o rosto devagar\n\nDolly zoom/);
  assert.equal(await page.locator('.st-tab').count(), 2, 'Imagem e Vídeo em abas separadas');
  // Cinema
  await mode('Cinema'); await front.getByLabel('Prompt').fill('Carro atravessa a ponte'); await front.locator('.st-look').click(); await page.getByRole('button', { name: 'Noir' }).click();
  await front.getByRole('button', { name: 'Lente', exact: true }).click(); await page.getByRole('menuitemradio', { name: 'Anamórfica' }).click(); await front.locator('.st-generate').click(); await cards(1); await shot('06-cinema');
  assert.match(sent.at(-1)!.url, /cinema-studio/); assert.match(String(sent.at(-1)!.body.prompt), /Film noir.*Anamorphic/s);
  // Recriar preenche e não gasta
  const before = sent.length; await front.locator('.st-card').first().hover(); await front.locator('.st-recreate').first().click(); assert.equal(await front.getByLabel('Prompt').inputValue(), 'Carro atravessa a ponte'); assert.equal(sent.length, before);
  // SOUL Cinema não lê imagem pela API: avisa, oferece o parecido e envia a imagem por ele
  await front.locator('.st-kind').getByRole('button', { name: 'Imagem', exact: true }).click(); await front.getByRole('button', { name: 'Adicionar referência' }).click(); await page.getByRole('menuitem', { name: 'Dos meus projetos' }).click(); await page.locator('.st-pick button').first().click(); await front.getByText('O SOUL Cinema só recebe imagem no site do Higgsfield.').waitFor(); await shot('06b-soul-aviso');
  await front.getByRole('button', { name: 'Usar SOUL V2 no Higgsfield' }).click(); await front.locator('.st-film-note').waitFor({ state: 'detached' }); await front.locator('.st-model').getByText('SOUL V2').waitFor(); await front.locator('.st-generate').getByText('4 créditos').waitFor();
  // Favoritar um modelo: sobe na lista, filtra e continua depois de fechar
  await front.locator('.st-model').click(); const models = page.locator('.modal .model-row'); await models.first().waitFor(); await page.getByLabel('Pesquisar modelos').fill('soul v2'); await models.first().getByRole('button', { name: 'Favoritar SOUL V2' }).click(); await page.getByLabel('Pesquisar modelos').fill('');
  await models.first().getByText('SOUL V2', { exact: true }).waitFor(); await shot('06c-favorito'); await page.locator('.model-favorites').click(); assert.equal(await models.count(), 1); await page.keyboard.press('Escape'); await page.locator('.modal').waitFor({ state: 'detached' });
  await front.locator('.st-model').click(); await page.locator('.model-star.on').first().waitFor(); await page.keyboard.press('Escape'); await page.locator('.modal').waitFor({ state: 'detached' }); assert.equal(sent.length, before);
  // Projeto: importar, pasta, arrastar, seleção, tags
  await front.getByRole('button', { name: 'Ver projeto' }).click(); await cards(4); await shot('07-galeria');
  await front.locator('input[type=file]').first().setInputFiles('public/arte/generos/comedy.jpg'); await cards(5);
  await create('Nova pasta'); await page.getByLabel('Nome', { exact: true }).fill('Cena 01'); await page.getByRole('button', { name: 'Criar', exact: true }).last().click();
  await front.locator('.st-folder').waitFor(); await front.locator('.st-card').last().dragTo(front.locator('.st-folder')); await cards(4);
  await front.locator('.st-card').nth(0).hover(); await front.locator('.st-pickmark').nth(0).click(); await front.locator('.st-pickmark').nth(1).click(); await page.getByText('2 selecionados').waitFor();
  await page.getByRole('button', { name: 'Tags da seleção' }).click(); await page.getByLabel('Nova tag').fill('noite'); await page.locator('.st-pop').getByRole('button', { name: 'Criar' }).click(); await front.locator('.st-tags').getByText('noite').nth(1).waitFor(); await shot('08-selecao');
  await page.keyboard.press('Escape'); await page.keyboard.press('Delete'); await cards(2); await page.getByRole('button', { name: 'Desfazer' }).click(); await cards(4); assert.equal(await front.locator('.st-tags').getByText('noite').count(), 2, 'restaurar mantém as tags');
  await front.getByRole('button', { name: 'Filtros' }).click(); await page.locator('.st-pop').getByRole('button', { name: 'Vídeo', exact: true }).click(); await cards(2); await shot('09-filtros'); await page.getByRole('button', { name: 'Limpar filtros' }).click(); await page.keyboard.press('Escape');
  await front.locator('.st-folder button').first().click(); await front.getByRole('heading', { name: 'Cena 01' }).waitFor(); await cards(1); await page.locator('.st-nav').getByRole('button', { name: 'Voltar' }).click(); await cards(4);
  // Botão direito: abre no ponteiro, em um arquivo ou em vários de uma vez
  await front.locator('.st-card').first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Ver informações' }).waitFor(); await page.waitForTimeout(150); await shot('09b-botao-direito'); await page.getByRole('menuitem', { name: 'Ver informações' }).click(); await page.locator('.st-detail').waitFor(); await page.keyboard.press('Escape'); await page.locator('.st-detail').waitFor({ state: 'detached' });
  for (const index of [0, 1]) { await front.locator('.st-card').nth(index).hover(); await front.locator('.st-pickmark').nth(index).click(); }
  await front.locator('.st-card').first().click({ button: 'right' }); await page.getByRole('menuitem', { name: 'Mandar 2 para a Lixeira' }).click(); await cards(2); await page.getByRole('button', { name: 'Desfazer' }).click(); await cards(4);
  // Biblioteca
  await front.locator('.st-card').first().hover(); await front.locator('.st-more').nth(1).click(); await page.getByRole('menuitem', { name: 'Biblioteca' }).hover(); await page.getByRole('menuitemradio', { name: 'Personagem' }).click(); await page.getByText('Está na Biblioteca.').waitFor();
  await pin('Biblioteca'); await cards(1); await front.getByText('Personagens', { exact: true }).last().waitFor(); await shot('10-biblioteca'); await pin('Projetos'); await cards(4);
  // Space em aba: enviar, editar, voltar e fechar salvando
  await front.locator('.st-card').last().hover(); await front.locator('.st-card').last().locator('.st-more').click(); await page.getByRole('menuitem', { name: 'Enviar ao Space' }).click(); await page.getByText('Enviado ao Space.').waitFor();
  await front.locator('.st-space-cover').click(); const frame = front.frameLocator('iframe'); await frame.locator('.canvas-node').first().waitFor(); await page.waitForTimeout(600); await shot('11-space');
  // Botão direito, duplo clique e N abrem o menu no ponteiro; o nó nasce ali
  const nodes = frame.locator('.canvas-node'), many = await nodes.count(), area = (await frame.locator('.canvas-area').boundingBox())!, menu = frame.locator('.add-panel.at-pointer'), spot = { x: 180, y: area.height - 160 };
  await frame.locator('.canvas-area').click({ button: 'right', position: spot }); await menu.waitFor(); await page.waitForTimeout(200); await shot('11b-menu'); await menu.press('Escape'); await menu.waitFor({ state: 'detached' });
  for (let step = 0; step < 5; step++) await frame.getByRole('button', { name: 'Diminuir zoom' }).click();
  await frame.locator('.canvas-area').dblclick({ position: { x: 140, y: 120 } }); await menu.waitFor(); await page.waitForTimeout(100); await page.keyboard.type('texto'); await page.keyboard.press('Enter'); await menu.waitFor({ state: 'detached' });
  await page.waitForTimeout(400); assert.equal(await nodes.count(), many + 1); const born = (await nodes.last().boundingBox())!; assert.ok(Math.abs(born.x - area.x - 140) < 6 && Math.abs(born.y - area.y - 120) < 6, `nó longe do clique: ${JSON.stringify([born, area])}`); await shot('11c-no');
  // Fio solto no vazio abre o menu e já nasce ligado; em cima de um bloco, liga nele
  const wires = frame.locator('.edge-line'), wired = await wires.count(), out = (await nodes.last().locator('.port[data-port="out"]').boundingBox())!, pull = async (x: number, y: number) => { await page.mouse.move(out.x + out.width / 2, out.y + out.height / 2); await page.mouse.down(); await page.mouse.move(out.x + 60, out.y + 20); await page.mouse.move(x, y, { steps: 4 }); await page.mouse.up(); };
  await pull(area.x + 460, area.y + 90); await menu.waitFor(); assert.equal(await menu.getByText('Carregar').count(), 0); await page.waitForTimeout(150); await shot('11d-fio'); await page.keyboard.type('imagem'); await page.keyboard.press('Enter'); await menu.waitFor({ state: 'detached' }); await page.waitForTimeout(500);
  assert.equal(await nodes.count(), many + 2); assert.equal(await wires.count(), wired + 1); await shot('11e-ligado');
  await frame.getByRole('button', { name: 'Desfazer' }).click(); await page.waitForFunction(total => (document.querySelector('.st-page.on iframe') as HTMLIFrameElement).contentDocument!.querySelectorAll('.canvas-node').length === total, many + 1); assert.equal(await wires.count(), wired);
  await frame.locator('.canvas-area').click({ position: { x: 100, y: 60 } }); await page.keyboard.press('n'); await menu.waitFor(); await page.keyboard.press('Escape'); await menu.waitFor({ state: 'detached' });
  await frame.getByRole('button', { name: 'Voltar ao Estúdio' }).first().click(); await front.getByRole('heading', { name: 'Curta Noir' }).waitFor(); assert.equal(await page.locator('.st-tab').count(), 3);
  await create('Motion'); await front.frameLocator('iframe').locator('.app-header').waitFor(); await page.waitForTimeout(900); await shot('12-motion');
  const motion = front.frameLocator('iframe'); await motion.getByRole('button', { name: 'Criar com IA' }).first().click(); await motion.getByLabel('Prompt').fill('Abertura de 3 segundos'); await motion.getByText('84% usado').waitFor(); await shot('12b-motion-claude');
  await motion.getByRole('button', { name: 'Criar cena com IA' }).click(); await motion.getByText('Cena criada. Ela já está aberta no editor.').waitFor(); assert.deepEqual(asked, ['claude/padrao: Abertura de 3 segundos']); await page.keyboard.press('Escape');
  await page.locator('.st-tab.on .st-tab-close').click(); await page.waitForFunction(() => document.querySelectorAll('.st-tab').length === 3);
  // As abas voltam depois de recarregar
  await page.goto(base); await page.locator('.st-tab').nth(2).waitFor(); await front.locator('.st-card').first().waitFor(); await shot('13-inicio');
  // Ferramentas do início abrem no projeto pessoal, não no último projeto
  await front.locator('.st-tiles').getByRole('button', { name: 'Vídeo', exact: true }).click(); await front.getByRole('button', { name: 'Trocar de projeto' }).getByText('Projeto pessoal').waitFor(); assert.equal(await front.locator('.brand-spin').count(), 0); await shot('13b-pessoal'); await page.locator('.st-tab.on .st-tab-close').click(); await pin('Início');
  // Space no início abre a lista, numa aba. Nova aba nasce no último projeto aberto e cria nele
  await front.locator('.st-tiles').getByRole('button', { name: 'Space', exact: true }).click(); await front.getByRole('heading', { name: 'Todos os Spaces' }).waitFor(); await front.locator('.st-space').first().waitFor(); await shot('13c-spaces');
  await front.getByRole('button', { name: 'Trocar de projeto' }).click(); await page.getByRole('menuitemradio', { name: 'Projeto pessoal' }).click(); await front.getByText('Clique em Novo Space').waitFor(); await front.getByRole('button', { name: 'Trocar de projeto' }).click(); await page.getByRole('menuitemradio', { name: 'Curta Noir' }).click(); await front.locator('.st-space').first().waitFor(); await page.locator('.st-tab.on .st-tab-close').click();
  await page.getByRole('button', { name: 'Nova aba (Alt T)' }).click(); await front.getByRole('button', { name: 'Trocar de projeto' }).getByText('Curta Noir').waitFor(); await front.locator('.st-card').first().waitFor(); await shot('13d-nova-aba');
  await front.locator('.st-tool-list').getByRole('button', { name: 'Space' }).click(); await front.getByRole('heading', { name: 'Todos os Spaces' }).waitFor(); await front.getByRole('button', { name: 'Trocar de projeto' }).getByText('Curta Noir').waitFor(); await page.locator('.st-tab.on .st-tab-close').click(); await pin('Início');
  await page.keyboard.press('Control+k'); await page.getByLabel('Buscar em tudo').fill('detetive'); await page.getByRole('option').nth(1).waitFor(); await shot('14-busca'); await page.keyboard.press('Enter'); await page.locator('.st-detail').waitFor(); await page.keyboard.press('Escape');
  await pin('Projetos'); await front.locator('.st-project').first().waitFor(); await shot('15-projetos');
  // Dois projetos abertos ao mesmo tempo, cada um na sua aba; trocar guarda onde cada um estava
  await front.getByRole('button', { name: 'Novo projeto' }).first().click(); await page.getByLabel('Nome', { exact: true }).fill('Trailer Neon'); await page.getByRole('button', { name: 'Criar', exact: true }).last().click(); await front.getByRole('heading', { name: 'Trailer Neon' }).waitFor();
  for (const name of ['Curta Noir', 'Trailer Neon']) { await front.locator('.st-side-list').getByRole('button', { name, exact: true }).click({ modifiers: ['Control'] }); await page.locator('.st-tab.on').getByText(name, { exact: true }).waitFor(); }
  assert.equal(await page.locator('.st-tab').count(), 5); await page.keyboard.press('Alt+4'); await front.getByRole('heading', { name: 'Curta Noir' }).waitFor(); await front.getByRole('button', { name: 'Histórico' }).click();
  await page.keyboard.press('Alt+5'); await front.getByRole('heading', { name: 'Trailer Neon' }).waitFor(); await page.keyboard.press('Alt+4'); await front.getByText('Tudo, do mais novo ao mais antigo').waitFor(); await shot('15-duas-abas');
  await page.keyboard.press('Alt+w'); await page.waitForFunction(() => document.querySelectorAll('.st-tab').length === 4); await page.keyboard.press('Alt+Shift+T'); await page.waitForFunction(() => document.querySelectorAll('.st-tab').length === 5); await pin('Projetos');
  // Space pelo botão direito: duplicar, renomear, mover e Lixeira com desfazer. Aberto em aba, não deixa mexer
  await front.locator('.st-side').getByRole('button', { name: 'Todos os Spaces' }).click(); const spaces = front.locator('.st-space'), pick = async (card: ReturnType<typeof spaces.filter>, item: string) => { await card.click({ button: 'right' }); await page.getByRole('menuitem', { name: item }).click(); };
  await spaces.first().waitFor(); assert.equal(await spaces.count(), 1); await pick(spaces.first(), 'Renomear'); await page.getByText('Feche a aba deste Space').waitFor();
  await pick(spaces.first(), 'Duplicar'); const copy = spaces.filter({ hasText: 'cópia' }); await copy.waitFor(); await copy.click({ button: 'right' }); await page.waitForTimeout(150); await shot('16b-space-menu'); await page.keyboard.press('Escape');
  await pick(copy, 'Renomear'); await page.getByLabel('Nome', { exact: true }).fill('Storyboard'); await page.getByRole('button', { name: 'Renomear', exact: true }).click(); const board = spaces.filter({ hasText: 'Storyboard' }); await board.waitFor();
  await pick(board, 'Mover para outro projeto'); const where = page.locator('.modal select'); await where.selectOption({ label: (await where.locator('option', { hasText: 'Trailer Neon' }).textContent())! }); await page.getByRole('button', { name: 'Mover', exact: true }).click(); await board.getByText('Trailer Neon').waitFor();
  await pick(board, 'Ver informações'); await page.locator('.st-facts-list').getByText('Trailer Neon').waitFor(); await shot('16c-space-info'); await page.keyboard.press('Escape');
  await pick(board, 'Mandar para a Lixeira'); await board.waitFor({ state: 'detached' }); await front.locator('.st-side').getByRole('button', { name: 'Lixeira' }).click(); await front.getByText('Storyboard').waitFor(); await page.getByRole('button', { name: 'Desfazer' }).click(); await front.getByText('Storyboard').waitFor({ state: 'detached' });
  for (const [name, file] of [['Todos os Spaces', '16-spaces'], ['Lixeira', '17-lixeira']]) { await front.locator('.st-side').getByRole('button', { name }).click(); await front.getByRole('heading', { name }).waitFor(); await page.waitForTimeout(300); await shot(file); }
  await pin('Criar'); await front.locator('.st-tool-list').getByRole('button', { name: 'Importar' }).waitFor(); await shot('18-criar');
  // Trocar de provedor: compara preços, mostra o saldo, avisa quando não cobre e gera por lá
  await pin('Projetos'); await front.locator('.st-side-list').getByRole('button', { name: 'Trailer Neon', exact: true }).click(); await front.getByRole('heading', { name: 'Trailer Neon' }).waitFor(); await create('Vídeo'); await front.getByLabel('Prompt').fill('Letreiro acende na chuva');
  await front.locator('.st-provider').click(); await page.locator('.st-route').getByText('700 créditos').waitFor(); await page.locator('.st-route').getByText('US$ 0,20').waitFor(); await shot('18b-provedores'); await page.keyboard.press('Escape');
  // Nome de cena comprido cabe, e o painel de criar vai para o lado que a pessoa escolher
  await front.getByRole('button', { name: 'Nome da cena' }).click(); await page.getByLabel('Cena', { exact: true }).fill('Um quarto no interior do Brasil com a janela aberta e chuva'); await page.getByRole('button', { name: 'Pronto' }).click(); await page.locator('.modal').waitFor({ state: 'detached' });
  const side = async (name: string) => { await front.getByRole('button', { name: 'Layout', exact: true }).click(); await page.locator('.st-sides').getByRole('button', { name }).click(); await page.keyboard.press('Escape'); await page.locator('.st-sides').waitFor({ state: 'detached' }); return (await front.locator('.st-composer').boundingBox())!; };
  await shot('18h-esquerda'); const right = await side('Direita'); assert.ok(right.x > 1000); await shot('18h-direita'); const top = await side('Em cima'); assert.ok(top.width > 1300 && top.y < 200); await shot('18h-cima'); const bottom = await side('Embaixo'); assert.ok(bottom.width > 1300 && bottom.y > 450); await shot('18h-baixo');
  for (const name of ['Cinema', 'Vídeo']) { await mode(name); await page.waitForTimeout(300); if (name === 'Cinema') await shot('18h-baixo-cinema'); } assert.ok((await side('Esquerda')).x < 40);
  await front.locator('.st-scene').click(); await page.getByLabel('Cena', { exact: true }).fill(''); await page.getByRole('button', { name: 'Pronto' }).click(); await page.locator('.modal').waitFor({ state: 'detached' }); await front.locator('.st-provider').click();
  await page.locator('.st-route', { hasText: 'OpenRouter' }).click(); await front.locator('.st-price-note').getByText('O OpenRouter não informou os preços agora.').waitFor(); await front.locator('.st-generate').getByText('sem preço antes').waitFor().catch(() => undefined); await shot('18b2-sem-preco'); await front.locator('.st-provider').click();
  await page.locator('.st-route', { hasText: 'Magnific' }).click(); await front.locator('.st-provider').getByText('1.200 créditos').waitFor(); await front.locator('.st-generate').getByText('700 créditos').waitFor();
  await front.getByRole('group', { name: 'Takes' }).getByRole('button', { name: 'Mais um' }).click(); await front.getByText('Saldo menor que o preço').waitFor(); await shot('18c-saldo');
  await front.getByRole('group', { name: 'Takes' }).getByRole('button', { name: 'Menos um' }).click(); await front.locator('.st-generate').click(); await cards(1);
  assert.match(sent.at(-1)!.url, /api\.magnific\.com\/v2\/videos\/generate\//);
  // Vídeo de referência: o modelo que não aceita avisa e oferece a troca; o que aceita envia o arquivo
  const magnific = await front.locator('.st-provider').innerText(); assert.match(magnific, /Magnific/);
  await front.locator('.st-composer input[type=file]').setInputFiles('scripts/fixtures/plano.mp4'); await front.locator('.st-film').waitFor(); await front.getByText('Este modelo não aceita vídeo de referência.').waitFor(); await shot('18e-video-aviso');
  await front.locator('.st-film-note button').click(); await front.locator('.st-film-note').waitFor({ state: 'detached' }); await front.locator('.st-provider').click(); await page.locator('.st-route', { hasText: 'VidLab' }).click(); await front.locator('.st-model').getByText('Wan 4 Preview').waitFor(); await front.locator('.st-generate').getByText('US$ 0,20').waitFor(); await shot('18f-video-referencia');
  // @ no prompt: lista as referências, escolhe com Enter e o provedor recebe o nome certo
  const prompt = front.getByLabel('Prompt'); await prompt.click(); await prompt.press('Control+End'); await prompt.pressSequentially(' como em @'); await front.locator('.mention-list').getByText('@video1').waitFor(); await shot('18g-citar'); await prompt.press('Enter'); await front.locator('.mention-list').waitFor({ state: 'detached' }); assert.equal(await prompt.inputValue(), 'Letreiro acende na chuva como em @video1 ');
  await prompt.pressSequentially('e @imagem2'); await front.getByText('Você citou @imagem2').waitFor(); for (let step = 0; step < 10; step++) await prompt.press('Backspace'); await front.locator('.st-film-note').waitFor({ state: 'detached' }); await front.locator('.st-generate').getByText('US$ 0,20').waitFor(); await front.locator('.st-generate').click(); await cards(2);
  assert.equal(sent.at(-2)!.body.type, 'video/mp4'); const filmed = sent.at(-1)!.body as { model: string; input: Record<string, unknown> }; assert.equal(filmed.model, 'wan-4-preview'); assert.equal(filmed.input.prompt, 'Letreiro acende na chuva como em reference video 1'); assert.deepEqual(filmed.input.videos, ['https://files.vidlab.ai/ref.mp4']); console.log('vídeo enviado com', JSON.stringify(filmed.input.extra));
  // Áudio de referência: entra pelo mesmo botão, mostra a duração, é citado como @audio1 e chega ao provedor
  await front.locator('.st-composer input[type=file]').setInputFiles('scripts/fixtures/trilha.mp3'); await front.locator('.st-film .st-sound').waitFor(); await front.locator('.st-film', { has: page.locator('.st-sound') }).getByText('3s').waitFor();
  await prompt.fill('Letreiro pulsa no ritmo de @'); await front.locator('.mention-list').getByText('@audio1').click(); assert.equal(await prompt.inputValue(), 'Letreiro pulsa no ritmo de @audio1 '); await front.locator('.st-generate').getByText('US$ 0,20').waitFor(); await shot('18i-audio-referencia');
  await front.locator('.st-generate').click(); await cards(3); const sounded = sent.at(-1)!.body as { input: Record<string, unknown> }; assert.deepEqual([sounded.input.audios, sounded.input.prompt], [['https://files.vidlab.ai/ref.mp3'], 'Letreiro pulsa no ritmo de reference audio 1']);
  await front.getByRole('button', { name: 'Remover áudio 1' }).click(); await front.locator('.st-sound').waitFor({ state: 'detached' });
  await front.getByRole('button', { name: 'Remover vídeo 1' }).click(); await front.locator('.st-provider').click(); await page.locator('.st-route', { hasText: 'Magnific' }).click(); await front.locator('.st-provider').getByText('1.200 créditos').waitFor();
  await page.locator('.st-bar').getByRole('button', { name: 'Saldos e limites' }).hover(); await page.locator('.st-accounts').getByText('84% usado').waitFor(); await page.locator('.st-accounts').getByText('US$ 18,40').waitFor(); assert.match(await page.locator('.st-account.on').innerText(), /Magnific/); await page.waitForTimeout(200); await shot('18d-saldos');
  await front.getByLabel('Prompt').hover(); await page.locator('.st-accounts').waitFor({ state: 'detached' });
  // Configurações: marca e cor valem na hora, também dentro do Space, e ficam salvas
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase());
  const settings = async (name: string) => { await page.locator('.st-bar').getByRole('button', { name: 'Menu', exact: true }).click(); await page.getByRole('menuitem', { name, exact: true }).click(); await page.getByRole('heading', { name: 'Configurações' }).waitFor(); };
  assert.equal(await accent(), '#D1FE17'); await settings('Aparência'); await shot('22-aparencia');
  for (const [name, file] of [['Chaves de IA', '23-chaves'], ['Claude e GPT', '24-claude'], ['Avisos e abas', '25-avisos'], ['Pasta', '26-pasta']]) { await page.locator('.settings-tabs').getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(150); await shot(file);
    if (name === 'Chaves de IA') { await page.locator('.provider-options').getByRole('button', { name: /OpenRouter/ }).click(); assert.equal(await page.locator('.settings-steps li').count(), 3); assert.match(await page.locator('.settings-steps a').last().getAttribute('href') ?? '', /openrouter\.ai\/settings\/keys/); await shot('23b-passos'); }
    if (name === 'Claude e GPT') { await page.getByRole('button', { name: 'Ativar Codex' }).click(); await page.getByText('Feche e abra o Codex').waitFor(); assert.deepEqual([...operating], ['gpt']); await page.locator('.settings-operators').scrollIntoViewIfNeeded(); await shot('24c-operar'); await page.getByRole('button', { name: 'Desativar Codex' }).click(); await page.getByText('Conversas que já estavam abertas').waitFor(); assert.equal(operating.size, 0); assert.ok(await page.getByRole('button', { name: 'Entrar', exact: true }).isDisabled()); await page.getByRole('button', { name: 'Instalar', exact: true }).click(); await page.getByText('Continue na janela que abriu').waitFor(); assert.deepEqual(setups, ['gpt/instalar']); await shot('24b-instalando'); } }
  await page.locator('.settings-tabs').getByRole('button', { name: 'Aparência' }).click(); await page.getByRole('button', { name: 'Cor #7C5CFF' }).click(); assert.equal(await accent(), '#7C5CFF');
  await page.getByRole('button', { name: /StareLore Studio/ }).click(); assert.equal(await accent(), '#FF1F5A', 'cada marca guarda a sua cor'); await page.keyboard.press('Escape');
  await page.locator('.brand-logo').first().waitFor(); await page.locator('.st-tab').getByText('Space principal').click(); await front.frameLocator('iframe').locator('.app-header').waitFor(); await page.waitForTimeout(500); await shot('27-starelore-space');
  assert.equal(await front.frameLocator('iframe').locator('html').getAttribute('data-brand'), 'starelore');
  await page.locator('.st-tab').getByText('Trailer Neon · Vídeo').click(); await page.locator('.st-bar').getByRole('button', { name: 'Saldos e limites' }).hover(); await page.locator('.st-accounts').getByText('84% usado').waitFor(); await page.waitForTimeout(300); await shot('27b-starelore-saldos'); await front.getByLabel('Prompt').hover(); await page.locator('.st-accounts').waitFor({ state: 'detached' }); await front.locator('.st-model').click(); await page.locator('.model-star.on').first().waitFor(); await page.waitForTimeout(200); await shot('27c-starelore-modelos'); await page.keyboard.press('Escape'); await page.locator('.modal').waitFor({ state: 'detached' });
  await settings('Aparência'); await page.getByRole('button', { name: /Estúdio IA/ }).click(); assert.equal(await accent(), '#7C5CFF'); await page.keyboard.press('Escape'); await pin('Projetos'); await page.waitForTimeout(200); await shot('28-roxo'); await settings('Aparência'); await page.getByRole('button', { name: 'Voltar à cor original' }).click(); await page.keyboard.press('Escape');
  // Endereço da versão 1.1 continua valendo
  await page.goto(`${base}/?aba=custos`); await front.getByText('16 créditos').first().waitFor(); await shot('19-gastos');
  await page.setViewportSize({ width: 390, height: 844 }); await pin('Projetos'); await front.getByRole('button', { name: 'Abrir Curta Noir' }).click(); await front.getByRole('heading', { name: 'Curta Noir' }).waitFor(); await page.waitForTimeout(400); await shot('20-celular');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'sem rolagem lateral no celular');
  await create('Cinema'); await front.locator('.st-generate').waitFor(); await page.waitForTimeout(300); await shot('21-celular-criar');
  assert.deepEqual(problems, []);
  console.log('Estúdio ok: abas, pastas, tags, seleção, Lixeira, Biblioteca, busca, criar, animar, cinema, Space, Motion, gastos e celular.');
} catch (error) { await shot('erro'); console.error(problems); throw error; }
finally { await browser.close(); app.server.close(); app.server.closeAllConnections(); await rm(root, { recursive: true, force: true }); }
