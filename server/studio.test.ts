import { PERSONAL_PROJECT } from '../shared/studio.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createApp } from './app.js';
import { createMcpServer } from './mcp.js';
import { Credentials } from './credentials.js';
import type { GenerationRecord, StudioFile, StudioOverview, StudioProject, TrashItem } from '../shared/studio.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZasAAAAASUVORK5CYII=', 'base64');
const MODEL = 'xai/grok-imagine-image-2.0';

async function start(directory?: string, options: { failDownloads?: () => boolean } = {}) {
  const root = directory ?? await mkdtemp(join(tmpdir(), 'estudio-'));
  const sent: { url: string; body: unknown }[] = [];
  const app = createApp({ dataDirectory: join(root, 'dados'), workspaceDirectory: join(root, 'StareLore Studio'), credentials: new Credentials({ HF_KEY: 'fake-studio-key:secret' }), fetch: async (input, init) => {
    const url = String(input);
    if (init?.body) sent.push({ url, body: typeof init.body === 'string' ? JSON.parse(init.body) : 'bytes' });
    if (url.startsWith('https://cdn.example.com/')) {
      assert.equal(new Headers(init?.headers).get('authorization'), null, 'a chave nunca vai para o servidor de arquivos');
      if (options.failDownloads?.()) return new Response('erro', { status: 500 });
      return new Response(PNG);
    }
    if (url.includes('/estimate/')) return Response.json({ credits: '1.5', usd: '0.09' });
    if (url.endsWith('/files/generate-upload-url')) return Response.json({ upload_url: 'https://upload.example.com/x', public_url: 'https://cdn.example.com/ref.png' });
    if (url.startsWith('https://upload.example.com/')) return new Response(null, { status: 200 });
    return Response.json({ request_id: `remoto-${randomUUID()}`, status: 'completed', images: [{ url: 'https://cdn.example.com/a.png' }] });
  } });
  app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const call = async <T>(path: string, method = 'GET', body?: unknown): Promise<T> => {
    const response = await fetch(base + path, { method, headers: { 'X-Onun-Client': 'studio', 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const result = await response.json() as T & { error?: string };
    if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
    return result;
  };
  const upload = async (id: string, name: string, bytes: Uint8Array) => fetch(`${base}/api/studio/projects/${id}/files?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'X-Onun-Client': 'studio', 'Content-Type': 'application/octet-stream' }, body: bytes as unknown as BodyInit });
  const finish = async (id: string) => { for (let i = 0; i < 200; i++) { const job = await call<{ status: string; outputs: string[]; error?: string }>(`/api/jobs/${id}`); if (!['queued', 'running'].includes(job.status)) return job; await pause(10); } throw new Error('Tempo esgotado'); };
  const stop = () => new Promise<void>(resolve => { app.server.close(() => resolve()); app.server.closeAllConnections(); });
  return { root, base, sent, call, upload, finish, stop, app, workspace: join(root, 'StareLore Studio'), clean: async () => { await stop(); await rm(root, { recursive: true, force: true }); } };
}
const generation = (projectId: string, title: string, extra: object = {}) => ({ provider: 'higgsfield', kind: 'image', model: MODEL, prompt: 'Um carro vermelho. Direção: lente 35mm.', aspectRatio: '1:1', projectId, requestId: randomUUID(), studio: { mode: 'cinema', basePrompt: 'Um carro vermelho', choices: { lens: 'anamorphic' }, title }, ...extra });

test('projeto é pasta: gerar grava arquivo, prompt, versão e custo', async () => {
  const s = await start();
  try {
    const project = await s.call<StudioProject>('/api/studio/projects', 'POST', { name: 'Trailer: Ação?', client: 'Ações & Cia' });
    assert.equal(project.name, 'Trailer Ação');
    const folder = join(s.workspace, 'Clientes', 'Ações & Cia', 'Trailer Ação');
    assert.deepEqual((await readdir(folder)).sort(), ['.estudio', 'Audios', 'Imagens', 'Referencias', 'Videos']);
    for (let take = 1; take <= 2; take++) {
      const job = await s.call<{ id: string }>('/api/generate', 'POST', generation(project.id, 'S01 Carro'));
      assert.equal((await s.finish(job.id)).status, 'complete');
    }
    const files = (await s.call<{ files: StudioFile[] }>(`/api/studio/projects/${project.id}/files`)).files;
    assert.equal(files.length, 2);
    assert.deepEqual(files.map(file => file.generation?.version).sort(), [1, 2]);
    assert.match(files[0].name, /^S01-Carro_v0[12]_grok-imagine-image-2-0_[a-f0-9]{8}\.png$/);
    assert.deepEqual(await readFile(join(folder, ...files[0].path.split('/'))), PNG);
    assert.equal(files[0].generation?.basePrompt, 'Um carro vermelho'); assert.equal(files[0].generation?.choices.lens, 'anamorphic');
    assert.deepEqual(files[0].generation?.cost, { credits: 1.5, usd: 0.09, estimated: true });
    const summary = await s.call<StudioProject>(`/api/studio/projects/${project.id}`);
    assert.equal(summary.credits, 3); assert.equal(summary.images, 2); assert.equal(summary.cover?.kind, 'image');
    // Apagar arquivo vai para a Lixeira e não apaga o gasto.
    await s.call(`/api/studio/projects/${project.id}/actions`, 'POST', { action: 'trash', path: files[0].path });
    assert.equal((await readdir(join(s.workspace, 'Lixeira', 'Ações & Cia', 'Trailer Ação'))).length, 1);
    assert.equal((await s.call<StudioProject>(`/api/studio/projects/${project.id}`)).credits, 3);
    // A gravação de uma aba antiga não cria nem altera a galeria do canvas.
    assert.equal((await s.app.projects.get(project.id)).nodes.length, 0);
  } finally { await s.clean(); }
});

test('mudanças feitas no Explorer aparecem ao atualizar', async () => {
  const s = await start();
  try {
    const project = await s.call<StudioProject>('/api/studio/projects', 'POST', { name: 'Original' });
    const job = await s.call<{ id: string }>('/api/generate', 'POST', generation(project.id, 'Cena')); await s.finish(job.id);
    const clients = join(s.workspace, 'Clientes');
    await mkdir(join(clients, 'Cliente Novo'));
    await rename(join(clients, 'Sem cliente', 'Original'), join(clients, 'Cliente Novo', 'Renomeado'));
    const [name] = await readdir(join(clients, 'Cliente Novo', 'Renomeado', 'Imagens'));
    await mkdir(join(clients, 'Cliente Novo', 'Renomeado', 'Imagens', 'Aprovadas'));
    await rename(join(clients, 'Cliente Novo', 'Renomeado', 'Imagens', name), join(clients, 'Cliente Novo', 'Renomeado', 'Imagens', 'Aprovadas', name));
    await writeFile(join(clients, 'Cliente Novo', 'Renomeado', 'Referencias', 'foto do cliente.png'), PNG);
    await mkdir(join(clients, 'Cliente Novo', 'Pasta Solta'));
    await cp(join(clients, 'Cliente Novo', 'Renomeado'), join(clients, 'Cliente Novo', 'Renomeado - Copia'), { recursive: true });
    const overview = await s.call<StudioOverview>('/api/studio/refresh', 'POST', {});
    assert.deepEqual(overview.projects.map(item => item.name).sort(), ['Pasta Solta', 'Projeto pessoal', 'Renomeado', 'Renomeado - Copia']);
    assert.equal(new Set(overview.projects.map(item => item.id)).size, 4);
    const moved = overview.projects.find(item => item.name === 'Renomeado')!;
    assert.equal(moved.id, project.id); assert.equal(moved.client, 'Cliente Novo');
    const files = (await s.call<{ files: StudioFile[] }>(`/api/studio/projects/${project.id}/files`)).files;
    const image = files.find(file => file.category === 'Imagens')!;
    assert.equal(image.folder, 'Aprovadas'); assert.equal(image.generation?.title, 'Cena', 'o prompt continua ligado ao arquivo movido');
    const reference = files.find(file => file.category === 'Referencias')!;
    assert.equal((await fetch(s.base + reference.url)).status, 200);
    const copy = overview.projects.find(item => item.name === 'Renomeado - Copia')!;
    assert.equal((await s.app.projects.get(copy.id)).id, copy.id);
  } finally { await s.clean(); }
});

test('referência local é enviada e pode ser reutilizada em outro projeto', async () => {
  const s = await start();
  try {
    const a = await s.call<StudioProject>('/api/studio/projects', 'POST', { name: 'A', client: 'X' }), b = await s.call<StudioProject>('/api/studio/projects', 'POST', { name: 'B', client: 'X' });
    const imported = await (await s.upload(a.id, "personagem (v1) d'ouro.jpg", PNG)).json() as StudioFile;
    assert.equal(imported.name, "personagem (v1) d'ouro.png", 'a extensão segue o conteúdo real');
    assert.equal((await s.upload(a.id, 'virus.png', Buffer.from('MZ executavel'))).status, 415);
    const copied = await s.call<StudioFile>(`/api/studio/projects/${a.id}/actions`, 'POST', { action: 'copy', path: imported.path, projectId: b.id });
    assert.equal(copied.projectId, b.id); assert.equal(copied.category, 'Referencias');
    const job = await s.call<{ id: string }>('/api/generate', 'POST', generation(b.id, 'Com ref', { references: [copied.url] }));
    const result = await s.finish(job.id); assert.equal(result.status, 'complete');
    assert.ok(s.sent.some(item => item.url === 'https://upload.example.com/x'));
    const record = (await s.call<{ generations: GenerationRecord[] }>(`/api/studio/projects/${b.id}/generations`)).generations[0];
    assert.deepEqual(record.references, [copied.url]);
  } finally { await s.clean(); }
});

test('download que falha fica pendente e é recuperado depois', async () => {
  let failing = true; const s = await start(undefined, { failDownloads: () => failing });
  try {
    const project = await s.call<StudioProject>('/api/studio/projects', 'POST', { name: 'P' });
    const job = await s.call<{ id: string }>('/api/generate', 'POST', generation(project.id, 'Cena'));
    assert.deepEqual((await s.finish(job.id)).outputs, ['https://cdn.example.com/a.png']);
    assert.equal((await s.call<StudioProject>(`/api/studio/projects/${project.id}`)).images, 0);
    failing = false;
    assert.equal((await s.call<{ recovered: number }>('/api/studio/refresh', 'POST', {})).recovered, 1);
    assert.equal((await s.call<StudioProject>(`/api/studio/projects/${project.id}`)).images, 1);
    assert.equal((await s.call<{ recovered: number }>('/api/studio/refresh', 'POST', {})).recovered, 0);
  } finally { await s.clean(); }
});

test('renomear, mover, apagar, Range e caminhos hostis', async () => {
  const s = await start();
  try {
    const project = await s.call<StudioProject>('/api/studio/projects', 'POST', { name: 'P', client: 'A' });
    const file = await (await s.upload(project.id, 'x.png', PNG)).json() as StudioFile;
    const part = await fetch(s.base + file.url, { headers: { Range: 'bytes=0-7' } });
    assert.equal(part.status, 206); assert.equal((await part.arrayBuffer()).byteLength, 8);
    for (const path of ['Imagens/../../../../dados/x.png', '../x.png', '.estudio/projeto.json', 'Imagens/.oculto.png']) await assert.rejects(s.call(`/api/studio/projects/${project.id}/actions`, 'POST', { action: 'trash', path }));
    assert.equal((await fetch(`${s.base}/api/projects/${project.id}/files/Imagens/%2e%2e%2f%2e%2e%2f.estudio%2fprojeto.json`)).status >= 400, true);
    await writeFile(join(s.workspace, 'Clientes', 'A', 'P', 'Imagens', 'nota.txt'), 'texto');
    assert.equal((await fetch(`${s.base}/api/projects/${project.id}/files/Imagens/nota.txt`)).status, 404);
    const liked = await s.call<StudioFile>(`/api/studio/projects/${project.id}/actions`, 'POST', { action: 'annotate', path: file.path, favorite: true, status: 'approved' });
    assert.equal(liked.favorite, true);
    const renamed = await s.call<StudioFile>(`/api/studio/projects/${project.id}/actions`, 'POST', { action: 'move', path: file.path, name: 'Herói', folder: 'Personagens' });
    assert.equal(renamed.path, 'Referencias/Personagens/Herói.png'); assert.equal(renamed.status, 'approved');
    const moved = await s.call<StudioProject>(`/api/studio/projects/${project.id}`, 'PATCH', { name: 'Novo nome', client: 'B' });
    assert.equal(moved.id, project.id); assert.equal(moved.client, 'B');
    const space = await s.call<{ id: string }>(`/api/studio/projects/${project.id}/spaces`, 'POST', { name: 'Roteiro 2' });
    assert.equal((await s.call<StudioProject>(`/api/studio/projects/${project.id}`)).spaces.length, 2);
    const inSpace = await s.call<{ id: string }>('/api/generate', 'POST', generation(space.id, 'No space')); await s.finish(inSpace.id);
    assert.equal((await s.call<StudioProject>(`/api/studio/projects/${project.id}`)).images, 1, 'o que nasce num Space fica no projeto dono');
    await assert.rejects(s.call(`/api/studio/projects/${project.id}`, 'PATCH', { naming: '{hacker}' }));
    await s.call(`/api/studio/projects/${project.id}`, 'DELETE');
    // O projeto pessoal nasce sozinho, uma vez só, e não vai para a Lixeira.
    for (let time = 0; time < 2; time++) assert.deepEqual((await s.call<StudioOverview>('/api/studio/overview')).projects.map(item => item.id), [PERSONAL_PROJECT]);
    await assert.rejects(s.call(`/api/studio/projects/${PERSONAL_PROJECT}`, 'DELETE'), /fica sempre no app/);
    await assert.rejects(s.app.projects.save({ id: project.id, name: 'fantasma', nodes: [], edges: [], motion: (await import('../shared/emptyMotion.js')).createEmptyMotionScene() }), /não encontrado/);
  } finally { await s.clean(); }
});

test('Claude cria projeto, estima, gera e consulta gastos pelas ferramentas', async () => {
  const s = await start(), server = createMcpServer(s.base), client = new Client({ name: 'teste', version: '1.0.0' }), [near, far] = InMemoryTransport.createLinkedPair();
  await server.connect(far); await client.connect(near);
  const tool = async <T>(name: string, input: object = {}): Promise<T> => { const result = await client.callTool({ name, arguments: input as Record<string, unknown> }) as { isError?: boolean; content: { text: string }[] }; if (result.isError) throw new Error(result.content[0].text); return JSON.parse(result.content[0].text) as T; };
  try {
    const project = await tool<StudioProject>('studio_project_create', { name: 'Trailer', client: 'Marca' }), take = { projectId: project.id, kind: 'image', model: MODEL, prompt: 'Um farol' };
    assert.equal((await tool<{ cost: { credits: number } }>('studio_estimate', take)).cost.credits, 1.5);
    const { jobs } = await tool<{ jobs: { id: string }[] }>('studio_generate', { ...take, scene: 'S01 Farol', takes: 2 });
    for (const job of jobs) assert.equal((await s.finish(job.id)).status, 'complete');
    const listed = await tool<{ total: number; files: { path: string; reference: string; version: number }[] }>('studio_files', { projectId: project.id, search: 'farol' });
    assert.equal(listed.total, 2); assert.deepEqual(listed.files.map(file => file.version).sort(), [1, 2]);
    assert.equal((await tool<{ rows: unknown[] }>('studio_costs')).rows.length, 2);
    const other = await tool<StudioProject>('studio_project_create', { name: 'Outro' });
    await tool('studio_file_update', { projectId: project.id, path: listed.files[0].path, action: 'copy', toProjectId: other.id, category: 'Referencias' });
    assert.equal((await tool<{ total: number }>('studio_files', { projectId: other.id })).total, 1);
    const job = await tool<{ jobs: { id: string }[] }>('studio_generate', { ...take, scene: 'S02', references: [listed.files[0].reference] });
    assert.equal((await s.finish(job.jobs[0].id)).status, 'complete');
  } finally { await client.close(); await server.close(); await s.clean(); }
});

test('organização: pastas, tags, biblioteca, cor e lixeira que volta', async () => {
  const s = await start();
  try {
    const project = await s.call<StudioProject>('/api/studio/projects', 'POST', { name: 'Clipe', client: 'Banda' }), root = join(s.workspace, 'Clientes', 'Banda', 'Clipe'), at = `/api/studio/projects/${project.id}`;
    const act = <T = StudioFile>(body: object) => s.call<T>(`${at}/actions`, 'POST', body), files = async () => (await s.call<{ files: StudioFile[] }>(`${at}/files`)).files;
    const other = await s.call<StudioProject>('/api/studio/projects', 'POST', { name: 'Capa', client: 'Banda' });
    assert.equal(other.color, project.color, 'mesmo cliente, mesma cor');
    const painted = await s.call<StudioProject>(at, 'PATCH', { color: '#123456', pinned: true });
    assert.deepEqual([painted.color, painted.pinned, painted.name], ['#123456', true, 'Clipe']);
    await assert.rejects(s.call(at, 'PATCH', { color: 'red' }));

    const job = await s.call<{ id: string }>('/api/generate', 'POST', generation(project.id, 'S01')); await s.finish(job.id);
    await s.upload(project.id, 'ref.png', PNG);
    await s.call(`${at}/folders`, 'POST', { name: 'Cena 01' });
    assert.deepEqual((await s.call<StudioProject>(at)).folders, ['Cena 01']);
    for (const file of await files()) await act({ action: 'move', path: file.path, folder: 'Cena 01/Base' });
    const image = (await files()).find(file => file.category === 'Imagens')!;
    assert.equal(image.folder, 'Cena 01/Base');
    const tagged = await act({ action: 'annotate', path: image.path, tags: ['noite', ' noite ', 'final'], library: 'personagem', status: 'approved' });
    assert.deepEqual([tagged.tags, tagged.library, tagged.generation?.title], [['noite', 'final'], 'personagem', 'S01']);

    await assert.rejects(s.call(`${at}/folders`, 'PATCH', { name: 'Cena 01', to: 'Cena 01/Dentro' }));
    await s.call(`${at}/folders`, 'PATCH', { name: 'Cena 01', to: 'Abertura' });
    const renamed = (await files()).find(file => file.category === 'Imagens')!;
    assert.deepEqual([renamed.folder, renamed.tags, renamed.library, renamed.generation?.title], ['Abertura/Base', ['noite', 'final'], 'personagem', 'S01']);
    assert.deepEqual((await s.call<StudioProject>(at)).folders, ['Abertura', 'Abertura/Base']);
    assert.equal((await act({ action: 'annotate', path: renamed.path, library: null })).library, undefined);

    await writeFile(join(root, 'Imagens', 'Abertura', 'notas.txt'), 'não apague');
    assert.deepEqual(await s.call(`${at}/folders?name=Abertura`, 'DELETE'), { files: 2 });
    assert.equal(await readFile(join(root, 'Imagens', 'Abertura', 'notas.txt'), 'utf8'), 'não apague');
    const trash = async () => (await s.call<{ items: TrashItem[] }>('/api/studio/trash')).items;
    const items = await trash(); assert.equal(items.length, 2);
    const lost = items.find(item => item.name.startsWith('S01'))!;
    assert.equal((await fetch(s.base + lost.url)).status, 200);
    assert.equal((await fetch(`${s.base}/api/studio/trash/${Buffer.from('Lixeira/../../dados/x').toString('base64url')}`)).status, 404);
    await s.call('/api/studio/trash/restore', 'POST', { id: lost.id });
    const back = (await files())[0]; assert.deepEqual([back.folder, back.status, back.tags, back.generation?.title], ['Abertura/Base', 'approved', ['noite', 'final'], 'S01']);

    // Arquivo jogado na Lixeira por uma versão antiga, sem índice.
    await rename(join(s.workspace, 'Lixeira', '.indice.json'), join(s.root, 'fora.json'));
    const old = (await trash())[0]; await s.call('/api/studio/trash/restore', 'POST', { id: old.id }); assert.equal((await files()).length, 2);

    await s.call(at, 'DELETE');
    const gone = (await trash()).find(item => item.kind === 'project')!; assert.deepEqual([gone.name, gone.client], ['Clipe', 'Banda']);
    assert.deepEqual(await s.call('/api/studio/trash/restore', 'POST', { id: gone.id }), { projectId: project.id });
    const again = await s.call<StudioProject>(at); assert.deepEqual([again.name, again.color, (await files()).length], ['Clipe', '#123456', 2]);
    const spaces = await s.call<StudioProject>(`${at}/spaces`, 'PATCH', { spaceId: project.id, status: 'progress' }); assert.equal(spaces.spaces[0].status, 'progress');
    assert.equal(spaces.color, '#123456');
  } finally { await s.clean(); }
});

test('Space: duplicar, renomear, mover, Lixeira e restaurar, inclusive o principal', async () => {
  const s = await start();
  try {
    const a = await s.call<StudioProject>('/api/studio/projects', 'POST', { name: 'A' }), b = await s.call<StudioProject>('/api/studio/projects', 'POST', { name: 'B' });
    type Doc = { id: string; name: string; revision: number; nodes: { id: string; media?: string }[] };
    const read = (id: string) => s.call<Doc>(`/api/projects/${id}`), route = (project: string) => `/api/studio/projects/${project}/spaces`, spaces = async (project: string) => (await s.call<StudioOverview>('/api/studio/overview')).projects.find(item => item.id === project)!.spaces;
    const main = await read(a.id), media = `/api/projects/${a.id}/assets/foto.png`;
    await mkdir(join(s.workspace, 'Clientes', a.client, 'A', '.estudio', 'spaces', a.id, 'assets'), { recursive: true }); await writeFile(join(s.workspace, 'Clientes', a.client, 'A', '.estudio', 'spaces', a.id, 'assets', 'foto.png'), PNG);
    await s.call(`/api/projects/${a.id}`, 'PUT', { project: { ...main, nodes: [{ id: 'n1', kind: 'image', title: 'Foto', x: 0, y: 0, width: 300, prompt: '', model: 'm', provider: 'higgsfield', aspectRatio: '1:1', resolution: '1k', count: 1, status: 'none', media }] }, expectedRevision: main.revision });
    const { id: copy } = await s.call<{ id: string }>(route(a.id), 'POST', { from: a.id }), copied = await read(copy);
    assert.equal(copied.nodes[0].media, media.replace(a.id, copy), 'a cópia usa a mídia dela'); assert.equal((await fetch(s.base + copied.nodes[0].media)).status, 200);
    await s.call(route(a.id), 'PATCH', { spaceId: copy, name: 'Storyboard', status: 'review' }); await s.call(route(a.id), 'PATCH', { spaceId: copy, projectId: b.id });
    const moved = (await spaces(b.id)).find(item => item.id === copy)!; assert.deepEqual([moved.name, moved.status, (await spaces(a.id)).some(item => item.id === copy)], ['Storyboard', 'review', false]);
    await assert.rejects(s.call(route(a.id), 'PATCH', { spaceId: copy, name: 'Fora' }), /não encontrado/);
    const gone = await s.call<{ id: string }>(`${route(b.id)}?id=${copy}`, 'DELETE'); assert.ok(!(await spaces(b.id)).some(item => item.id === copy));
    const trash = await s.call<TrashItem[] | { items: TrashItem[] }>('/api/studio/trash'), item = (Array.isArray(trash) ? trash : trash.items).find(entry => entry.id === gone.id)!; assert.deepEqual([item.kind, item.name, item.project], ['space', 'Storyboard', 'B']);
    await s.call('/api/studio/trash/restore', 'POST', { id: gone.id }); assert.equal((await read(copy)).nodes.length, 1); assert.equal((await fetch(s.base + copied.nodes[0].media)).status, 200);
    // O principal tem o id do projeto: esvazia, mas o projeto e o Motion ficam
    const first = await s.call<{ id: string }>(`${route(a.id)}?id=${a.id}`, 'DELETE'); assert.equal((await read(a.id)).nodes.length, 0);
    await s.call('/api/studio/trash/restore', 'POST', { id: first.id }); assert.equal((await read(a.id)).nodes[0].media, media); assert.equal((await fetch(s.base + media)).status, 200);
    await s.call(route(a.id), 'PATCH', { spaceId: a.id, projectId: b.id }); assert.equal((await read(a.id)).nodes.length, 0); assert.ok((await spaces(b.id)).some(item => item.name === 'A' && item.nodes === 1));
  } finally { await s.clean(); }
});
