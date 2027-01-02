/** Space de verdade num navegador: seleção por caixa, mover juntos, grupos, organizar, páginas e gerar vários. Provedor falso, nenhum crédito.
 *  npm run test:space            roda e fecha
 *  npm run test:space -- fotos   também salva telas em artifacts/ */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../server/app.js';
import { Credentials } from '../server/credentials.js';
import type { CanvasNode, Project } from '../shared/project.js';

const root = await mkdtemp(join(tmpdir(), 'estudio-space-')), photos = process.argv.includes('fotos') ? resolve('artifacts') : ''; if (photos) await mkdir(photos, { recursive: true });
let sent = 0, filmed: Record<string, unknown> = {}; const films = new Set<string>(), prompts: string[] = [], ready = new Map<string, number>(), stills = ['epic', 'noir', 'drama'];
const app = createApp({ pollIntervalMs: 200, dataDirectory: join(root, 'dados'), workspaceDirectory: join(root, 'trabalho'), staticDirectory: resolve('dist'), credentials: new Credentials({ HF_KEY: 'falso:falso' }), fetch: async (input, init) => {
  const url = String(input), status = /requests\/([^/]+)\/status/.exec(url);
  if (url.startsWith('https://cdn.example.com/')) return new Response(await readFile(url.endsWith('.mp4') ? 'scripts/fixtures/plano.mp4' : `public/arte/generos/${url.split('/').at(-1)}`));
  if (url.includes('/estimate/')) return Response.json({ credits: '4', usd: '0.25' });
  if (url.endsWith('/files/generate-upload-url')) return Response.json({ upload_url: 'https://upload.example.com/x', public_url: 'https://cdn.example.com/epic.jpg' });
  if (url.startsWith('https://upload.example.com/')) return new Response(null, { status: 200 });
  if (status) return Response.json(Date.now() < ready.get(status[1])! ? { request_id: status[1], status: 'in_progress' } : { request_id: status[1], status: 'completed', ...(films.has(status[1]) ? { video: { url: 'https://cdn.example.com/plano.mp4' } } : { images: [{ url: `https://cdn.example.com/${stills[ready.size % 3]}.jpg` }] }) });
  if (!url.includes('higgsfield')) return Response.json({}, { status: 503 });
  if (init?.body) prompts.push(String((JSON.parse(String(init.body)) as { prompt?: string }).prompt));
  const id = crypto.randomUUID(); sent++; if (url.includes('-to-video')) { films.add(id); filmed = { url, ...JSON.parse(String(init!.body)) as object }; } ready.set(id, Date.now() + 300); return Response.json({ request_id: id, status: 'queued' });
} });
app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`, headers = { 'Content-Type': 'application/json', 'X-Onun-Client': 'studio' };
const call = async <T>(path: string, method = 'GET', body?: unknown) => { const response = await fetch(`${base}/api${path}`, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }); if (!response.ok) throw new Error(`${path}: ${await response.text()}`); return await response.json() as T; };
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), problems: string[] = []; page.setDefaultTimeout(8000);
page.on('pageerror', error => problems.push(error.message)); page.on('console', entry => { if (entry.type() === 'error') problems.push(entry.text()); });
const shot = async (name: string) => { if (photos) { await page.waitForTimeout(200); await page.screenshot({ path: join(photos, `space-${name}.png`) }); } };
const total = (selector: string, count: number) => page.waitForFunction(([css, want]) => document.querySelectorAll(css as string).length === want, [selector, count] as const, { timeout: 8000 }).catch(async () => { throw new Error(`${selector}: esperado ${count}, veio ${await page.locator(selector).count()}`); });
try {
  // Space no formato antigo: sem páginas nem grupos
  const project = await call<{ id: string }>('/studio/projects', 'POST', { name: 'Curta' }), created = await call<{ id: string }>(`/studio/projects/${project.id}/spaces`, 'POST', { name: 'Episódios' }), document = await call<Project>(`/projects/${created.id}`);
  const node = (id: string, kind: CanvasNode['kind'], x: number, y: number, extra: Partial<CanvasNode> = {}): CanvasNode => ({ id, kind, title: id, x, y, width: kind === 'image' ? 350 : 250, prompt: '', model: 'recraft/v4.1/text-to-image', provider: 'higgsfield', aspectRatio: '1:1', resolution: '1k', count: 1, status: 'none', ...extra });
  await call(`/projects/${created.id}`, 'PUT', { expectedRevision: document.revision, project: { ...document, nodes: [node('nota', 'text', 40, 60, { prompt: 'Rua molhada, luz de neon' }), node('ref', 'reference', 90, 420, { media: '/arte/generos/noir.jpg', aspectRatio: '3:2' }), node('cena-1', 'image', 520, 30, { prompt: 'Rua molhada à noite' }), node('cena-2', 'image', 1010, 110, { prompt: 'Detetive na esquina' })], edges: [{ id: 'l1', source: 'nota', target: 'cena-1' }] } });
  const address = `${base}/space?project=${created.id}`, nodes = page.locator('.canvas-node'), bar = page.locator('.selection-bar'), pagesButton = page.locator('.page-switch'), panel = page.locator('.pages-panel');
  await page.goto(address); await total('.canvas-node', 4); await page.waitForTimeout(500); for (let step = 0; step < 2; step++) await page.getByRole('button', { name: 'Diminuir zoom' }).click();
  const area = (await page.locator('.canvas-area').boundingBox())!, boxes = () => nodes.evaluateAll(list => list.map(item => { const box = item.getBoundingClientRect(); return { x: box.x, y: box.y, right: box.right, bottom: box.bottom }; }));
  // Caixa de seleção
  await page.mouse.move(area.x + area.width - 40, area.y + 40); await page.mouse.down(); await page.mouse.move(area.x + 500, area.y + 300, { steps: 3 }); await page.mouse.move(area.x + 90, area.y + area.height - 80, { steps: 3 }); await page.locator('.marquee').waitFor(); await shot('01-caixa'); await page.mouse.up();
  await bar.waitFor(); await total('.canvas-node.selected', 4); await shot('02-selecao');
  // Mover juntos
  const before = await boxes(); await page.mouse.move(before[0].x + 40, before[0].y + 20); await page.mouse.down(); await page.mouse.move(before[0].x + 100, before[0].y + 50, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(100);
  for (const [index, box] of (await boxes()).entries()) assert.ok(Math.abs(box.x - before[index].x - 60) < 3 && Math.abs(box.y - before[index].y - 30) < 3, `bloco ${index} não acompanhou`);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100); assert.ok(Math.abs((await boxes())[3].x - before[3].x) < 2, 'um Ctrl Z desfaz o movimento inteiro');
  // Shift soma e tira
  await page.locator('.canvas-area').click({ position: { x: area.width / 2, y: 30 } }); await total('.canvas-node.selected', 0);
  const pick = async (index: number, keys: 'Shift'[] = []) => { const box = (await boxes())[index]; for (const key of keys) await page.keyboard.down(key); await page.mouse.click(box.x + 30, box.y + 20); for (const key of keys) await page.keyboard.up(key); };
  await pick(0); await pick(2, ['Shift']); await total('.canvas-node.selected', 2); await pick(2, ['Shift']); await total('.canvas-node.selected', 1); await pick(1, ['Shift']); await total('.canvas-node.selected', 2);
  // Grupo, cópia e organizar
  await page.keyboard.press('Control+g'); await total('.canvas-group.selected', 1); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+d'); await total('.canvas-node', 8); await total('.canvas-group', 2);
  await page.keyboard.press('Control+a'); await total('.canvas-node.selected', 8); await bar.getByRole('button', { name: 'Organizar' }).click(); await shot('03-organizar'); await bar.getByRole('button', { name: 'Grade' }).click(); await page.waitForTimeout(150);
  const placed = await boxes(); for (const [index, a] of placed.entries()) for (const b of placed.slice(index + 1)) assert.ok(a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y, 'bloco em cima de bloco');
  await bar.getByRole('button', { name: 'Alinhar' }).click(); await shot('04-alinhar'); await page.keyboard.press('Escape'); await page.keyboard.press('Control+a'); await bar.getByRole('button', { name: 'Aproximar na seleção' }).click(); await page.waitForTimeout(450); await shot('05-grupos');
  await bar.getByRole('button', { name: 'Mais opções' }).click(); await shot('06-mais'); await page.keyboard.press('Escape'); await page.locator('.dropdown').waitFor({ state: 'detached' });
  // Nome do grupo
  await page.locator('.group-title strong').first().dblclick(); await page.keyboard.type('Abertura'); await page.keyboard.press('Enter'); await page.locator('.group-title').getByText('Abertura').waitFor();
  // Páginas: criar, ordenar arrastando, trocar, mandar um grupo para outra
  await pagesButton.click(); for (const [index, name] of ['Ep01 - Imagens', 'Ep01 - Vídeos', 'Canal - Identidade'].entries()) { await panel.getByRole('button', { name: 'Nova', exact: true }).click(); await page.keyboard.type(name); await page.keyboard.press('Enter'); await total('.canvas-node', 0); await total('.page-row', index + 2); }
  const rows = page.locator('.page-row'); await rows.nth(3).dragTo(rows.nth(0)); await rows.first().getByText('Canal - Identidade').waitFor(); await rows.getByText('Página 1').click(); await total('.canvas-node', 8); await shot('07-paginas'); await page.keyboard.press('Escape'); await panel.waitFor({ state: 'detached' });
  await page.locator('.group-title small').first().click(); await bar.waitFor(); await total('.canvas-node.selected', 2); await bar.getByRole('button', { name: 'Mover para página' }).click(); await shot('08-mover'); await page.getByRole('menuitem', { name: 'Ep01 - Imagens' }).click(); await total('.canvas-node', 6);
  await pagesButton.click(); await rows.getByText('Ep01 - Imagens').click(); await total('.canvas-node', 2); await total('.canvas-group', 1); await page.locator('.group-title').getByText('Abertura').waitFor();
  // Recarregar volta na mesma página, já salva
  await page.waitForFunction(() => window.document.querySelector('[data-save-state]')?.getAttribute('data-save-state') !== 'Salvando…'); await page.waitForTimeout(1200); await page.reload(); await total('.canvas-node', 2); assert.equal(await pagesButton.innerText(), 'Ep01 - Imagens');
  const saved = await call<Project>(`/projects/${created.id}`); assert.deepEqual(saved.pages!.map(item => item.name), ['Canal - Identidade', 'Página 1', 'Ep01 - Imagens', 'Ep01 - Vídeos']); assert.equal(saved.nodes.length, 8);
  // Gerar vários: preço primeiro, cancelar não gasta, resultado nasce na mesma página
  await pagesButton.click(); await rows.getByText('Página 1').click(); await total('.canvas-node', 6); await page.keyboard.press('Escape'); await page.keyboard.press('Control+a'); const runs = 4;
  await bar.getByRole('button', { name: 'Gerar os selecionados' }).click(); const ask = page.getByRole('dialog'), go = ask.locator('.button.primary'); await ask.locator('.run-total').waitFor(); await ask.getByText('16 créditos').waitFor(); await shot('09-preco'); await ask.getByRole('button', { name: 'Cancelar' }).click(); await ask.waitFor({ state: 'detached' }); assert.equal(sent, 0, 'ver o preço não gera');
  await bar.getByRole('button', { name: 'Gerar os selecionados' }).click(); await go.click(); await total('.canvas-node', 6 + runs); assert.equal(sent, runs); assert.ok(prompts.includes('Rua molhada à noite\n\nRua molhada, luz de neon'), `o texto ligado entra no prompt: ${JSON.stringify(prompts)}`); assert.ok(prompts.includes('Detetive na esquina')); await page.waitForTimeout(400); await page.getByRole('button', { name: 'Ajustar ao conteúdo', exact: true }).click(); await shot('10-gerado');
  // O preço aparece no botão do bloco, e os gastos do Space levam até ele
  await page.locator('.canvas-node[data-node-id="cena-1"] .node-price').getByText('4 créditos').waitFor(); await page.getByRole('button', { name: 'Gastos deste Space' }).click(); const costs = page.locator('.space-costs'); await costs.locator('li').nth(runs - 1).waitFor(); await costs.locator('.space-costs-total').getByText('16 créditos').waitFor(); await costs.locator('li img').first().waitFor(); await page.waitForTimeout(300); await shot('13-gastos');
  await costs.locator('li button').last().click(); await total('.canvas-node.selected', 1); await page.waitForTimeout(900); await shot('14-gasto-bloco'); await costs.getByRole('button', { name: 'Fechar gastos' }).click(); await costs.waitFor({ state: 'detached' });
  // Excluir página pergunta, e Ctrl Z traz de volta
  await pagesButton.click(); await rows.getByText('Ep01 - Imagens').hover(); await rows.filter({ hasText: 'Ep01 - Imagens' }).getByRole('button', { name: 'Opções da página' }).click(); await page.getByRole('menuitem', { name: 'Excluir' }).click(); await ask.waitFor(); await shot('11-excluir'); await ask.getByRole('button', { name: 'Excluir página' }).click(); await total('.page-row', 3);
  await page.keyboard.press('Escape'); await page.locator('.canvas-area').click({ position: { x: area.width / 2, y: 20 } }); await page.keyboard.press('Control+z'); await pagesButton.click(); await total('.page-row', 4);
  // A outra marca
  await page.evaluate(() => localStorage.setItem('estudio-aparencia', JSON.stringify({ brand: 'starelore' }))); await page.waitForTimeout(1200); const last = await call<Project>(`/projects/${created.id}`), first = last.pages!.find(item => item.name === 'Ep01 - Vídeos')!.id; await call(`/projects/${created.id}`, 'PUT', { expectedRevision: last.revision, project: { ...last, nodes: [...last.nodes, { ...node('filme', 'video', 100, 100, { model: 'bytedance/seedance-2.5/text-to-video', prompt: 'Trem chega', resolution: '720p', duration: 15, aspectRatio: '16:9', page: first }), width: 400 }] } });
  await page.goto(address); await nodes.first().waitFor(); await page.waitForTimeout(400); await page.keyboard.press('Control+a'); await bar.waitFor(); await pagesButton.click(); await shot('12-starelore');
  await rows.getByText('Ep01 - Vídeos').click(); await page.keyboard.press('Escape'); const film = page.locator('.canvas-node[data-node-id="filme"]'); await film.locator('.node-price').getByText('US$').waitFor(); await page.getByRole('button', { name: 'Ajustar ao conteúdo', exact: true }).click(); await page.getByRole('button', { name: 'Gastos deste Space' }).click(); await page.locator('.space-costs li').first().waitFor(); await page.waitForTimeout(500); await shot('15-video-starelore');
  // A rodinha rola o prompt clicado; fora dele, ou sem clicar, move o Space
  const long = film.getByLabel('Prompt'), at = () => page.locator('.canvas-world').evaluate(element => element.style.transform), top = () => long.evaluate(element => element.scrollTop), until = async (done: () => Promise<boolean>, what: string) => { for (let step = 0; step < 40; step++) { if (await done()) return; await page.waitForTimeout(50); } assert.fail(what); };
  await long.fill(Array.from({ length: 30 }, (_, line) => `Linha ${line + 1} do plano.`).join('\n')); await long.evaluate(element => { element.scrollTop = 0; element.blur(); }); await long.hover(); let place = await at(); await page.mouse.wheel(0, 20); await until(async () => await at() !== place, 'sem clicar, a rodinha move o Space'); assert.equal(await top(), 0); await page.mouse.wheel(0, -20);
  await long.click(); await long.evaluate(element => { element.scrollTop = 0; }); await page.waitForTimeout(300); place = await at(); await page.mouse.wheel(0, 200); await until(async () => await top() > 100, 'o prompt rola'); assert.equal(await at(), place, 'o Space fica parado'); await shot('16-prompt-rolagem');
  await page.mouse.wheel(0, 9000); await page.waitForTimeout(300); await page.mouse.wheel(0, 200); await page.waitForTimeout(200); assert.equal(await at(), place, 'no fim do texto também');
  const card = (await film.locator('.node-compose').boundingBox())!, button = (await film.locator('.generate-button').boundingBox())!; assert.ok(button.x + button.width <= card.x + card.width, 'o preço cabe no bloco');
  // Áudio de referência: entra pelo + do bloco, toca no próprio bloco, é citado e chega ao provedor
  const fit = async () => { await page.getByRole('button', { name: 'Ajustar ao conteúdo', exact: true }).click(); await page.waitForTimeout(400); };
  await long.fill('Trem chega no ritmo de '); await fit(); await film.getByRole('button', { name: 'Adicionar referências' }).click(); const picker = page.getByRole('dialog'); await picker.locator('input[type=file]').setInputFiles('scripts/fixtures/trilha.mp3'); await picker.getByText('1 conectada').waitFor(); await shot('17-audio-seletor'); await picker.getByRole('button', { name: 'Concluir' }).click(); await picker.waitFor({ state: 'detached' });
  await total('.node-sound audio', 2); await fit(); await long.click(); await page.keyboard.press('Control+End'); await page.keyboard.type('@'); await film.locator('.mention-list').getByText('@audio1').click(); await film.locator('.node-price').getByText('US$').waitFor(); await fit(); await shot('18-audio-bloco');
  // O primeiro clique só acerta as opções antigas do bloco ao modelo; o segundo gera
  await film.locator('.generate-button').click(); await page.getByText('Confira antes de gerar').waitFor(); assert.equal(filmed.url, undefined); await film.locator('.generate-button').click(); await until(async () => !!filmed.url, 'o pedido do vídeo sai'); assert.match(String(filmed.url), /seedance-2\.5\/reference-to-video/); assert.deepEqual([filmed.audio_urls, filmed.prompt], [['https://cdn.example.com/epic.jpg'], 'Trem chega no ritmo de @Audio1']); await total('.canvas-node', 3);
  assert.deepEqual(problems, []);
  console.log('Space ok: caixa, mover juntos, grupos, organizar, alinhar, páginas e gerar vários com preço.');
} catch (error) { await shot('erro'); console.error(problems); throw error; }
finally { await browser.close(); app.server.close(); app.server.closeAllConnections(); await rm(root, { recursive: true, force: true }); }
