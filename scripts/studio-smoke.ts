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
const tab = (name: string) => page.locator('.st-tabs').getByText(name, { exact: true }).click();
const cards = (total: number) => page.waitForFunction(value => document.querySelectorAll('.st-card:not(.st-working)').length === value, total);
try {
  await page.goto(base); await page.getByText('Crie o primeiro projeto').waitFor(); await shot('01-vazio');
  await page.getByRole('button', { name: 'Novo projeto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill('Curta Noir'); await page.getByLabel('Cliente ou categoria').fill('Pessoal'); await page.getByRole('button', { name: 'Criar', exact: true }).click();
  await page.getByRole('heading', { name: 'Curta Noir' }).waitFor();
  // Imagem, dois takes
  await tab('Imagem'); await page.getByLabel('Prompt').fill('Detetive parado na chuva'); await page.getByText('4 créditos').waitFor();
  await page.getByRole('button', { name: 'Nome da cena' }).click(); await page.getByLabel('Cena', { exact: true }).fill('S01 Detetive'); await page.getByRole('button', { name: 'Pronto' }).click();
  await page.getByRole('button', { name: 'Takes', exact: true }).click(); await page.getByRole('menuitemradio', { name: '2 takes' }).click(); await page.getByText('8 créditos').waitFor();
  await page.locator('.st-generate').click(); await page.locator('.st-working .brand-eye').first().waitFor(); await shot('02-gerando'); await cards(2); await shot('02-imagem');
  assert.equal((await readdir(join(workspace, 'Clientes/Pessoal/Curta Noir/Imagens'))).length, 2);
  // Animar leva a imagem para o Vídeo e troca a rota do modelo
  await page.locator('.st-card-media').first().click(); await page.getByText('Copiar', { exact: true }).waitFor(); await shot('03-detalhe');
  await page.locator('.st-info').getByRole('button', { name: 'Animar' }).click(); await page.locator('.st-refs img').waitFor();
  await page.getByLabel('Prompt').fill('Ele vira o rosto devagar'); await page.locator('.st-look').click(); await shot('04-movimentos'); await page.getByRole('button', { name: 'Dolly zoom' }).click();
  await page.locator('.st-generate').click(); await cards(1); await shot('05-video');
  const video = sent.at(-1)!; assert.match(video.url, /image-to-video/); assert.match(String(video.body.prompt), /^Ele vira o rosto devagar\n\nDolly zoom/);
  // Cinema
  await tab('Cinema'); await page.getByLabel('Prompt').fill('Carro atravessa a ponte'); await page.locator('.st-look').click(); await page.getByRole('button', { name: 'Noir' }).click();
  await page.getByRole('button', { name: 'Lente', exact: true }).click(); await page.getByRole('menuitemradio', { name: 'Anamórfica' }).click(); await page.locator('.st-generate').click(); await cards(1); await shot('06-cinema');
  assert.match(sent.at(-1)!.url, /cinema-studio/); assert.match(String(sent.at(-1)!.body.prompt), /Film noir.*Anamorphic/s);
  // Recriar preenche e não gasta
  const before = sent.length; await page.locator('.st-card').first().hover(); await page.locator('.st-recreate').first().click(); assert.equal(await page.getByLabel('Prompt').inputValue(), 'Carro atravessa a ponte'); assert.equal(sent.length, before);
  await tab('Galeria'); await cards(4); await shot('07-galeria');
  // Referência do computador vai para a pasta
  await page.locator('input[type=file]').first().setInputFiles('public/arte/generos/comedy.jpg'); await cards(5);
  // Space: enviar, abrir, voltar
  await page.locator('.st-card').first().locator('.st-more').click(); await page.getByRole('menuitem', { name: 'Enviar ao Space' }).click(); await page.getByText('Enviado ao Space.').waitFor();
  await tab('Space'); await page.locator('.canvas-node').first().waitFor(); assert.match(page.url(), /\/space\?project=/); await page.waitForTimeout(600); await shot('08-space');
  await page.getByRole('button', { name: 'Voltar ao Estúdio' }).first().click(); await page.getByRole('heading', { name: 'Curta Noir' }).waitFor();
  await page.goto(base.concat('/motion?', new URL(page.url()).search.slice(1).replace('projeto', 'project'))); await page.waitForTimeout(1200); await shot('09-motion'); await page.goBack();
  await page.goto(`${base}/?aba=custos`); await page.getByText('16 créditos').first().waitFor(); await shot('10-gastos');
  await page.goto(base); await page.locator('.st-project').waitFor(); await shot('11-inicio');
  await page.setViewportSize({ width: 390, height: 844 }); await page.locator('.st-project').click(); await tab('Cinema'); await page.waitForTimeout(400); await shot('12-celular');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'sem rolagem lateral no celular');
  assert.deepEqual(problems, []);
  console.log('Estúdio ok: criar, gerar, animar, cinema, recriar, importar, Space, Motion, gastos e celular.');
} catch (error) { await shot('erro'); console.error(problems); throw error; }
finally { await browser.close(); app.server.close(); app.server.closeAllConnections(); await rm(root, { recursive: true, force: true }); }
