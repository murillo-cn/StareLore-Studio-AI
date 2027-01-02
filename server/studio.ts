import type { IncomingMessage } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { z } from 'zod';
import { CATEGORIES, LIBRARY_KINDS, NAMING_TOKENS, type StudioOverview } from '../shared/studio.js';
import type { Accounts } from './accounts.js';
import { HttpError } from './errors.js';
import type { GenerationJobs } from './jobs.js';
import type { Library } from './library.js';
import { generationSchema, type Providers } from './providers.js';
import type { WorkspaceStore } from './workspace.js';

const name = z.string().trim().min(1).max(120);
const category = z.enum(CATEGORIES);
const naming = z.string().trim().min(1).max(200).refine(value => [...value.matchAll(/\{(\w+)\}/g)].every(match => (NAMING_TOKENS as readonly string[]).includes(match[1])), 'Campo desconhecido no padrão de nome.');
const status = z.enum(['none', 'review', 'progress', 'approved', 'rejected']), folder = z.string().trim().min(1).max(200);
const action = z.discriminatedUnion('action', [
  z.object({ action: z.literal('annotate'), path: z.string(), favorite: z.boolean().optional(), status: status.optional(), tags: z.array(z.string().max(40)).max(20).optional(), library: z.enum(LIBRARY_KINDS).nullable().optional() }),
  z.object({ action: z.enum(['move', 'copy']), path: z.string(), projectId: z.string().optional(), category: category.optional(), folder: z.string().max(200).optional(), name: name.optional() }),
  z.object({ action: z.literal('trash'), path: z.string() }),
]);
interface Context { store: WorkspaceStore; library: Library; generation: GenerationJobs; providers: Providers; accounts: Accounts; dataDirectory: string; version: string; readJson: (request: IncomingMessage) => Promise<unknown> }

/** Abre a pasta no Explorer/Finder. O caminho vem sempre do índice, nunca do navegador. */
function openFolder(path: string) {
  const command = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(command, [path], { detached: true, stdio: 'ignore' });
  child.on('error', () => undefined); child.unref();
}

export function createStudioRoutes({ store, library, generation, providers, accounts, dataDirectory, version, readJson }: Context) {
  const overview = async (): Promise<StudioOverview> => (store.ensurePersonal(), { version, workspace: store.directory, clients: store.clients(), projects: (await Promise.all(store.projects().map(project => library.summary(project)))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) });
  const summary = (id: string) => library.summary(store.project(id));

  return async (request: IncomingMessage, url: URL): Promise<{ status: number; body: unknown } | null> => {
    const method = request.method, path = url.pathname.slice('/api/studio'.length);
    const ok = (body: unknown, status = 200) => ({ status, body });
    if (path === '/overview' && method === 'GET') return ok(await overview());
    if (path === '/refresh' && method === 'POST') { store.scan(true); const recovered = await generation.retryPending(); return ok({ ...await overview(), recovered }); }
    if (path === '/clients' && method === 'POST') return ok({ name: store.createClient(z.object({ name }).parse(await readJson(request)).name) }, 201);
    if (path === '/projects' && method === 'POST') { const input = z.object({ name, client: z.string().trim().max(120).optional() }).parse(await readJson(request)); return ok(await library.summary(store.createProject(input.name, input.client)), 201); }
    if (path === '/files' && method === 'GET') return ok({ files: await library.allFiles() });
    if (path === '/trash' && method === 'GET') return ok({ items: await library.trashList() });
    if (path === '/trash/restore' && method === 'POST') return ok(await library.restore(z.object({ id: z.string().max(4000) }).parse(await readJson(request)).id));
    if (path === '/costs' && method === 'GET') return ok({ rows: await library.costs(url.searchParams.get('space') ?? undefined) });
    if (path === '/estimate' && method === 'POST') {
      try { return ok({ cost: await providers.estimate(generationSchema.parse(await readJson(request))) }); }
      // Não ter preço antes de gerar é uma resposta possível, não uma falha: a tela mostra o motivo.
      catch (error) { if (error instanceof HttpError && error.code?.startsWith('price_')) return ok({ cost: null, error: error.message }); throw error; }
    }
    if (path === '/accounts' && method === 'GET') return ok(await accounts.list(url.searchParams.has('fresh')));
    if (path === '/accounts/mcp' && method === 'GET') return ok({ assistants: await accounts.mcp() });
    if (path === '/accounts/mcp' && method === 'POST') return ok(await accounts.setMcp(await readJson(request)));
    if (path === '/accounts/setup' && method === 'POST') { await accounts.setup(await readJson(request)); return ok({ opened: true }); }
    if (path === '/accounts/balance' && method === 'PUT') { await accounts.type(await readJson(request)); return ok(await accounts.list()); }
    if (path === '/open-folder' && method === 'POST') { const input = z.object({ projectId: z.string().optional(), trash: z.boolean().optional() }).parse(await readJson(request)); const trash = join(store.directory, 'Lixeira'); if (input.trash) await mkdir(trash, { recursive: true }); openFolder(input.trash ? trash : input.projectId ? store.project(input.projectId).path : store.directory); return ok({ ok: true }); }
    if (path === '/workspace' && method === 'PUT') {
      const raw = z.object({ path: z.string().trim().min(1).max(1000) }).parse(await readJson(request)).path;
      const target = raw.startsWith('~') ? join(homedir(), raw.slice(1)) : raw;
      if (!isAbsolute(target)) throw new HttpError(400, 'Informe o caminho completo da pasta.', 'invalid_workspace');
      try { await mkdir(resolve(target), { recursive: true }); } catch { throw new HttpError(400, 'Não foi possível usar essa pasta.', 'invalid_workspace'); }
      await mkdir(dataDirectory, { recursive: true });
      await writeFile(join(dataDirectory, 'workspace.json'), JSON.stringify({ path: resolve(target) }, null, 2));
      return ok({ path: resolve(target), restart: resolve(target) !== store.directory });
    }
    const match = /^\/projects\/([a-zA-Z0-9][a-zA-Z0-9_-]{0,100})(\/files|\/actions|\/spaces|\/generations|\/folders)?$/.exec(path);
    if (!match) return null;
    const id = store.project(match[1]).id;
    if (!match[2]) {
      if (method === 'GET') return ok(await summary(id));
      if (method === 'PATCH') { const input = z.object({ name: name.optional(), client: z.string().trim().max(120).optional(), naming: naming.optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), pinned: z.boolean().optional() }).parse(await readJson(request)); return ok(await library.summary(await store.updateProject(id, input))); }
      if (method === 'DELETE') {
        if ((await generation.list()).some(job => ['queued', 'running'].includes(job.status) && job.projectId && store.has(job.projectId) && store.project(job.projectId).id === id)) throw new HttpError(409, 'Há gerações em andamento neste projeto. Espere terminar.', 'project_busy');
        return ok({ trash: await library.trashProject(id) });
      }
    }
    if (match[2] === '/files' && method === 'GET') return ok({ files: await library.files(id) });
    if (match[2] === '/files' && method === 'POST') {
      const chosen = url.searchParams.get('category');
      return ok(await library.import(id, request, z.string().min(1).max(300).parse(url.searchParams.get('name')), { category: chosen ? category.parse(chosen) : undefined, folder: url.searchParams.get('folder') ?? undefined }), 201);
    }
    if (match[2] === '/generations' && method === 'GET') return ok({ generations: (await library.records(id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
    if (match[2] === '/spaces') {
      const own = (space: string) => { if (!store.project(id).spaces.includes(space)) throw new HttpError(404, 'Space não encontrado.', 'project_not_found'); return space; };
      const still = async (space: string) => { if ((await generation.list()).some(job => ['queued', 'running'].includes(job.status) && job.projectId === space)) throw new HttpError(409, 'Há gerações em andamento neste Space. Espere terminar.', 'project_busy'); };
      if (method === 'POST') { const input = z.object({ name: name.optional(), from: z.string().optional() }).parse(await readJson(request)); return ok(input.from ? { id: await library.copySpace(own(input.from), id) } : await store.createSpace(id, input.name ?? 'Novo Space'), 201); }
      if (method === 'PATCH') {
        const input = z.object({ spaceId: z.string(), status: status.optional(), name: name.optional(), projectId: z.string().optional() }).parse(await readJson(request)); own(input.spaceId);
        if (input.status) store.updateInfo(id, { spaceStatus: { [input.spaceId]: input.status } });
        if (input.name) await store.mutate(input.spaceId, document => ({ ...document, name: input.name! }));
        if (input.projectId) { await still(input.spaceId); await library.moveSpace(input.spaceId, input.projectId); }
        return ok(await summary(id));
      }
      if (method === 'DELETE') { const space = own(z.string().parse(url.searchParams.get('id'))); await still(space); return ok(await library.trashSpace(space)); }
    }
    if (match[2] === '/folders' && method === 'POST') return ok(await library.createFolder(id, z.object({ name: folder }).parse(await readJson(request)).name), 201);
    if (match[2] === '/folders' && method === 'PATCH') { const input = z.object({ name: folder, to: folder }).parse(await readJson(request)); return ok(await library.renameFolder(id, input.name, input.to)); }
    if (match[2] === '/folders' && method === 'DELETE') return ok(await library.trashFolder(id, folder.parse(url.searchParams.get('name'))));
    if (match[2] === '/actions' && method === 'POST') {
      const input = action.parse(await readJson(request));
      if (input.action === 'annotate') return ok(await library.annotate(id, input.path, Object.fromEntries(Object.entries({ favorite: input.favorite, status: input.status, tags: input.tags, library: input.library }).filter(([, value]) => value !== undefined))));
      if (input.action === 'trash') return ok(await library.trash(id, input.path));
      return ok(await library.transfer(id, input.path, input, input.action === 'move'));
    }
    return null;
  };
}
