/** Abre o Estúdio de verdade num navegador, com um Higgsfield falso: nenhuma chave, nenhum crédito.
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
import { Credentials } from '../server/credentials.js';

const root = await mkdtemp(join(tmpdir(), 'estudio-tela-')), workspace = join(root, 'StareLore Studio'), photos = process.argv.includes('fotos') ? resolve('artifacts') : '';
if (photos) await mkdir(photos, { recursive: true });
const stills = ['epic', 'noir', 'drama', 'action', 'horror'], sent: { url: string; body: Record<string, unknown> }[] = [], ready = new Map<string, number>(), kinds = new Map<string, 'image' | 'video'>(); let count = 0;
const app = createApp({ pollIntervalMs: 300, dataDirectory: join(root, 'dados'), workspaceDirectory: workspace, staticDirectory: resolve('dist'), credentials: new Credentials({ HF_KEY: 'falso:falso' }), fetch: async (input, init) => {
  const url = String(input);
  if (url.startsWith('https://cdn.example.com/')) return new Response(await readFile(url.endsWith('.mp4') ? 'scripts/fixtures/plano.mp4' : `public/arte/generos/${url.split('/').at(-1)}`));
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
  await front.getByRole('button', { name: 'Takes', exact: true }).click(); await page.getByRole('menuitemradio', { name: '2 takes' }).click(); await page.getByText('8 créditos').waitFor();
  await front.locator('.st-generate').click(); await front.locator('.st-working .brand-spin').first().waitFor(); await shot('02-gerando'); await cards(2); await shot('02-imagem');
  assert.equal((await readdir(join(workspace, 'Clientes/Pessoal/Curta Noir/Imagens'))).length, 2);
  // Animar leva a imagem para o Vídeo e troca a rota do modelo
  await front.locator('.st-card-media').first().click(); await page.getByText('Copiar', { exact: true }).waitFor(); await shot('03-detalhe');
  await page.locator('.st-info').getByRole('button', { name: 'Animar' }).click(); await front.locator('.st-refs img').waitFor();
  await front.getByLabel('Prompt').fill('Ele vira o rosto devagar'); await front.locator('.st-look').click(); await shot('04-movimentos'); await page.getByRole('button', { name: 'Dolly zoom' }).click();
  await front.locator('.st-generate').click(); await cards(1); await shot('05-video');
  const video = sent.at(-1)!; assert.match(video.url, /image-to-video/); assert.match(String(video.body.prompt), /^Ele vira o rosto devagar\n\nDolly zoom/);
  assert.equal(await page.locator('.st-tab').count(), 2, 'Imagem e Vídeo em abas separadas');
  // Cinema
  await mode('Cinema'); await front.getByLabel('Prompt').fill('Carro atravessa a ponte'); await front.locator('.st-look').click(); await page.getByRole('button', { name: 'Noir' }).click();
  await front.getByRole('button', { name: 'Lente', exact: true }).click(); await page.getByRole('menuitemradio', { name: 'Anamórfica' }).click(); await front.locator('.st-generate').click(); await cards(1); await shot('06-cinema');
  assert.match(sent.at(-1)!.url, /cinema-studio/); assert.match(String(sent.at(-1)!.body.prompt), /Film noir.*Anamorphic/s);
  // Recriar preenche e não gasta
  const before = sent.length; await front.locator('.st-card').first().hover(); await front.locator('.st-recreate').first().click(); assert.equal(await front.getByLabel('Prompt').inputValue(), 'Carro atravessa a ponte'); assert.equal(sent.length, before);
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
  // Biblioteca
  await front.locator('.st-card').first().hover(); await front.locator('.st-more').nth(1).click(); await page.getByRole('menuitem', { name: 'Biblioteca' }).hover(); await page.getByRole('menuitemradio', { name: 'Personagem' }).click(); await page.getByText('Está na Biblioteca.').waitFor();
  await pin('Biblioteca'); await cards(1); await front.getByText('Personagens', { exact: true }).last().waitFor(); await shot('10-biblioteca'); await pin('Projetos'); await cards(4);
  // Space em aba: enviar, editar, voltar e fechar salvando
  await front.locator('.st-card').last().hover(); await front.locator('.st-card').last().locator('.st-more').click(); await page.getByRole('menuitem', { name: 'Enviar ao Space' }).click(); await page.getByText('Enviado ao Space.').waitFor();
  await front.locator('.st-space-cover').click(); const frame = front.frameLocator('iframe'); await frame.locator('.canvas-node').first().waitFor(); await page.waitForTimeout(600); await shot('11-space');
  await frame.getByRole('button', { name: 'Voltar ao Estúdio' }).first().click(); await front.getByRole('heading', { name: 'Curta Noir' }).waitFor(); assert.equal(await page.locator('.st-tab').count(), 3);
  await create('Motion'); await front.frameLocator('iframe').locator('.app-header').waitFor(); await page.waitForTimeout(900); await shot('12-motion');
  await page.locator('.st-tab.on .st-tab-close').click(); await page.waitForFunction(() => document.querySelectorAll('.st-tab').length === 3);
  // As abas voltam depois de recarregar
  await page.goto(base); await page.locator('.st-tab').nth(2).waitFor(); await front.locator('.st-card').first().waitFor(); await shot('13-inicio');
  await page.keyboard.press('Control+k'); await page.getByLabel('Buscar em tudo').fill('detetive'); await page.getByRole('option').nth(1).waitFor(); await shot('14-busca'); await page.keyboard.press('Enter'); await page.locator('.st-detail').waitFor(); await page.keyboard.press('Escape');
  await pin('Projetos'); await front.locator('.st-project').first().waitFor(); await shot('15-projetos');
  // Dois projetos abertos ao mesmo tempo, cada um na sua aba; trocar guarda onde cada um estava
  await front.getByRole('button', { name: 'Novo projeto' }).first().click(); await page.getByLabel('Nome', { exact: true }).fill('Trailer Neon'); await page.getByRole('button', { name: 'Criar', exact: true }).last().click(); await front.getByRole('heading', { name: 'Trailer Neon' }).waitFor();
  for (const name of ['Curta Noir', 'Trailer Neon']) { await front.locator('.st-side-list').getByRole('button', { name, exact: true }).click({ modifiers: ['Control'] }); await page.locator('.st-tab.on').getByText(name, { exact: true }).waitFor(); }
  assert.equal(await page.locator('.st-tab').count(), 5); await page.keyboard.press('Alt+4'); await front.getByRole('heading', { name: 'Curta Noir' }).waitFor(); await front.getByRole('button', { name: 'Histórico' }).click();
  await page.keyboard.press('Alt+5'); await front.getByRole('heading', { name: 'Trailer Neon' }).waitFor(); await page.keyboard.press('Alt+4'); await front.getByText('Tudo, do mais novo ao mais antigo').waitFor(); await shot('15-duas-abas');
  await page.keyboard.press('Alt+w'); await page.waitForFunction(() => document.querySelectorAll('.st-tab').length === 4); await page.keyboard.press('Alt+Shift+T'); await page.waitForFunction(() => document.querySelectorAll('.st-tab').length === 5); await pin('Projetos');
  for (const [name, file] of [['Todos os Spaces', '16-spaces'], ['Lixeira', '17-lixeira']]) { await front.locator('.st-side').getByRole('button', { name }).click(); await front.getByRole('heading', { name }).waitFor(); await page.waitForTimeout(300); await shot(file); }
  await pin('Criar'); await front.getByText('Canvas de blocos conectados').waitFor(); await shot('18-criar');
  // Configurações: marca e cor valem na hora, também dentro do Space, e ficam salvas
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase());
  const settings = async (name: string) => { await page.locator('.st-bar').getByRole('button', { name: 'Menu', exact: true }).click(); await page.getByRole('menuitem', { name, exact: true }).click(); await page.getByRole('heading', { name: 'Configurações' }).waitFor(); };
  assert.equal(await accent(), '#D1FE17'); await settings('Aparência'); await shot('22-aparencia');
  for (const [name, file] of [['Chaves de IA', '23-chaves'], ['Claude', '24-claude'], ['Avisos e abas', '25-avisos'], ['Pasta', '26-pasta']]) { await page.locator('.settings-tabs').getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(150); await shot(file); }
  await page.locator('.settings-tabs').getByRole('button', { name: 'Aparência' }).click(); await page.getByRole('button', { name: 'Cor #7C5CFF' }).click(); assert.equal(await accent(), '#7C5CFF');
  await page.getByRole('button', { name: /StareLore Studio/ }).click(); assert.equal(await accent(), '#FF1F5A', 'cada marca guarda a sua cor'); await page.keyboard.press('Escape');
  await page.locator('.brand-logo').first().waitFor(); await page.locator('.st-tab').getByText('Space principal').click(); await front.frameLocator('iframe').locator('.app-header').waitFor(); await page.waitForTimeout(500); await shot('27-starelore-space');
  assert.equal(await front.frameLocator('iframe').locator('html').getAttribute('data-brand'), 'starelore');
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
