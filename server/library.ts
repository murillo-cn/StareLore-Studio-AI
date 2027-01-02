import { createWriteStream } from 'node:fs';
import { copyFile, cp, link, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, dirname, extname, join, sep } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { replaceFile, whenFree } from './replaceFile.js';
import { CATEGORIES, LIBRARY_KINDS, MAIN_SPACE, NO_CLIENT, fileUrl, parseFileUrl, slug, titleFromPrompt, type Category, type Cost, type GenerationRecord, type StudioFile, type StudioProject, type StudioSpace, type TrashItem } from '../shared/studio.js';
import { HttpError } from './errors.js';
import type { ProjectDocument } from './store.js';
import { folderName, type ProjectFolder, type WorkspaceStore } from './workspace.js';

const KINDS: Record<string, StudioFile['kind']> = { '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.webp': 'image', '.gif': 'image', '.mp4': 'video', '.webm': 'video', '.mov': 'video', '.mp3': 'audio', '.wav': 'audio', '.m4a': 'audio', '.ogg': 'audio', '.aac': 'audio', '.flac': 'audio' };
const MAX_FILE = 2 * 1024 ** 3;
const noteSchema = z.object({ favorite: z.boolean().optional(), status: z.enum(['none', 'review', 'progress', 'approved', 'rejected']).optional(), generation: z.string().optional(), tags: z.array(z.string().max(40)).max(20).optional(), library: z.enum(LIBRARY_KINDS).optional() });
const trashSchema = z.object({ path: z.string(), kind: z.enum(['file', 'project', 'space']), projectId: z.string(), client: z.string(), project: z.string(), name: z.string(), original: z.string().optional(), deletedAt: z.string(), note: noteSchema.optional() });
type TrashEntry = z.infer<typeof trashSchema>;
type Notes = Record<string, z.infer<typeof noteSchema>>;

export const MEDIA_TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.aac': 'audio/aac', '.flac': 'audio/flac' };
export function mediaExtension(bytes: Uint8Array) {
  const text = Buffer.from(bytes.subarray(0, 32)).toString('latin1');
  if (text.startsWith('\x89PNG')) return '.png';
  if (text.startsWith('\xff\xd8\xff')) return '.jpg';
  if (text.startsWith('GIF8')) return '.gif';
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP') return '.webp';
  if (text.startsWith('RIFF') && text.slice(8, 12) === 'WAVE') return '.wav';
  if (text.startsWith('\x1aE\xdf\xa3')) return '.webm';
  if (text.slice(4, 8) === 'ftyp') return text.slice(8, 10) === 'qt' ? '.mov' : text.slice(8, 11) === 'M4A' ? '.m4a' : '.mp4';
  if (text.startsWith('ID3') || bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0 ? '.aac' : '.mp3';
  if (text.startsWith('OggS')) return '.ogg';
  if (text.startsWith('fLaC')) return '.flac';
  return undefined;
}

export class Library {
  private locks = new Map<string, Promise<unknown>>();
  constructor(readonly store: WorkspaceStore, private temporary: string) {}

  private exclusive<T>(key: string, action: () => Promise<T>): Promise<T> {
    const next = (this.locks.get(key) ?? Promise.resolve()).catch(() => undefined).then(action);
    this.locks.set(key, next);
    void next.catch(() => undefined).finally(() => { if (this.locks.get(key) === next) this.locks.delete(key); });
    return next;
  }
  private async writeJson(path: string, value: unknown) {
    await mkdir(dirname(path), { recursive: true });
    const temporary = `${path}.${randomUUID()}.tmp`;
    try { await writeFile(temporary, JSON.stringify(value, null, 2)); await replaceFile(temporary, path); } finally { await unlink(temporary).catch(() => undefined); }
  }
  private async notes(project: ProjectFolder): Promise<Notes> {
    // Arquivo ocupado não é arquivo vazio: tratar como vazio apagaria favoritos, status e tags na próxima gravação.
    const text = await whenFree(() => readFile(join(project.config, 'arquivos.json'), 'utf8')).catch(error => { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '{}'; throw error; });
    try { return z.record(z.string(), noteSchema).parse(JSON.parse(text)); } catch { return {}; }
  }
  private changeNotes(project: ProjectFolder, change: (notes: Notes) => void) {
    return this.exclusive(`notes:${project.id}`, async () => { const notes = await this.notes(project); change(notes); await this.writeJson(join(project.config, 'arquivos.json'), notes); });
  }

  // ---------------------------------------------------------------- arquivos
  /** Resolve um caminho relativo sem nunca sair da pasta do projeto. */
  locate(projectId: string, path: string) {
    const parts = path.split('/');
    if (!CATEGORIES.includes(parts[0] as Category) || parts.length < 2 || parts.length > 5 || parts.some(part => !part || part.startsWith('.') || /[\\:*?"<>|]/.test(part) || [...part].some(char => char.charCodeAt(0) < 32))) throw new HttpError(400, 'Caminho de arquivo inválido.', 'invalid_path');
    const project = this.store.project(projectId);
    return { project, absolute: join(project.path, ...parts), category: parts[0] as Category };
  }
  async open(projectId: string, path: string) {
    const { project, absolute } = this.locate(projectId, path);
    const info = await lstat(absolute).catch(() => null);
    if (!info?.isFile() || info.isSymbolicLink() || !KINDS[extname(absolute).toLowerCase()] || !(await realpath(absolute)).startsWith(await realpath(project.path) + sep)) throw new HttpError(404, 'Arquivo não encontrado.', 'file_not_found');
    return { absolute, info, project };
  }
  private async walk(root: string, prefix: string, depth = 0): Promise<string[]> {
    const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
    const nested = await Promise.all(entries.filter(entry => !entry.name.startsWith('.')).map(entry => {
      const path = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) return depth < 3 ? this.walk(join(root, entry.name), path, depth + 1) : [];
      return entry.isFile() && KINDS[extname(entry.name).toLowerCase()] ? [path] : [];
    }));
    return nested.flat();
  }
  async files(projectId: string): Promise<StudioFile[]> {
    const project = this.store.project(projectId);
    const [notes, records, paths] = await Promise.all([this.notes(project), this.records(project.id), Promise.all(CATEGORIES.map(category => this.walk(join(project.path, category), category)))]);
    const byId = new Map(records.map(record => [record.id, record])), byShort = new Map(records.map(record => [record.id.slice(0, 8), record]));
    const items = await Promise.all(paths.flat().map(path => this.describe(project, path, notes[path] ?? {}, (id, short) => byId.get(id) ?? byShort.get(short))));
    return items.filter(item => item !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name));
  }
  private async describe(project: ProjectFolder, path: string, note: Notes[string], find: (id: string, short: string) => GenerationRecord | undefined): Promise<StudioFile | null> {
    const info = await stat(join(project.path, ...path.split('/'))).catch(() => null);
    if (!info) return null;
    const name = basename(path), parts = path.split('/');
    // Arquivo movido pelo Explorer: o id curto no nome ainda leva à geração certa.
    const generation = find(note.generation ?? '', shortId(name));
    return { path, name, url: fileUrl(project.id, path), category: parts[0] as Category, ...(parts.length > 2 ? { folder: parts.slice(1, -1).join('/') } : {}), kind: KINDS[extname(name).toLowerCase()], bytes: info.size, createdAt: generation?.createdAt ?? info.mtime.toISOString(), favorite: note.favorite ?? false, status: note.status ?? 'none', tags: note.tags ?? [], ...(note.library ? { library: note.library } : {}), projectId: project.id, projectName: project.name, client: project.client, ...(generation ? { generation } : {}) };
  }
  async allFiles() { return (await Promise.all(this.store.projects().map(project => this.files(project.id)))).flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }

  /** Grava sem sobrescrever: em caso de nome repetido acrescenta ` 2`, ` 3`… */
  private async place(source: string, directory: string, name: string, move = true) {
    await mkdir(directory, { recursive: true });
    const extension = extname(name), stem = name.slice(0, name.length - extension.length);
    for (let index = 1; index < 1000; index++) {
      const target = join(directory, index === 1 ? name : `${stem} ${index}${extension}`);
      try {
        // `link` é atômico; Google Drive e exFAT não têm, então cai para a cópia exclusiva.
        if (move) try { await link(source, target); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw error; await copyFile(source, target, 1); }
        else await copyFile(source, target, 1);
        if (move) await unlink(source).catch(() => undefined);
        return basename(target);
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    }
    throw new HttpError(409, 'Há arquivos demais com o mesmo nome.', 'name_conflict');
  }
  private async receive(source: AsyncIterable<Uint8Array>) {
    await mkdir(this.temporary, { recursive: true });
    const path = join(this.temporary, randomUUID()); let size = 0;
    const limit = new Transform({ transform(chunk, _encoding, done) { size += chunk.length; done(size > MAX_FILE ? new HttpError(413, 'O arquivo passa de 2 GB.', 'file_too_large') : null, chunk); } });
    try {
      await pipeline(Readable.from(source), limit, createWriteStream(path, { flags: 'wx' }));
      const handle = await open(path, 'r');
      try { const head = Buffer.alloc(32); await handle.read(head, 0, 32, 0); return { path, size, extension: mediaExtension(head) }; } finally { await handle.close(); }
    } catch (error) { await rm(path, { force: true }); throw error; }
  }
  async import(projectId: string, source: AsyncIterable<Uint8Array>, fileName: string, options: { category?: Category; folder?: string } = {}) {
    const project = this.store.project(projectId);
    const received = await this.receive(source);
    try {
      if (!received.extension) throw new HttpError(415, 'Use PNG, JPG, WebP, GIF, MP4, MOV, WebM, MP3, WAV, M4A, OGG, AAC ou FLAC.', 'unsupported_file');
      const category = options.category ?? (KINDS[received.extension] === 'audio' ? 'Audios' : 'Referencias');
      const stem = folderName((basename(fileName).replace(/\.[^.]+$/, '') || 'arquivo'));
      const directory = join(project.path, category, ...this.subfolder(options.folder));
      const name = await this.place(received.path, directory, stem + received.extension);
      return this.file(project.id, [category, ...this.subfolder(options.folder), name].join('/'));
    } finally { await rm(received.path, { force: true }); }
  }
  private subfolder(folder?: string) { return folder?.trim() ? folder.split('/').slice(0, 3).map(folderName) : []; }
  async file(projectId: string, path: string) {
    // Só este arquivo: mover ou marcar centenas não pode reler o projeto inteiro a cada um.
    const { project } = this.locate(projectId, path), note = (await this.notes(project))[path] ?? {}, short = shortId(basename(path));
    let record = note.generation ? await this.record(project.id, note.generation).catch(() => null) : null;
    if (!record && short) { const match = (await readdir(join(project.config, 'geracoes')).catch(() => [])).find(name => name.startsWith(short) && /^[a-f0-9-]{36}\.json$/.test(name)); if (match) record = await this.record(project.id, match.slice(0, -5)); }
    const item = await this.describe(project, path, note, () => record ?? undefined);
    if (!item) throw new HttpError(404, 'Arquivo não encontrado.', 'file_not_found');
    return item;
  }

  async annotate(projectId: string, path: string, change: { favorite?: boolean; status?: StudioFile['status']; tags?: string[]; library?: StudioFile['library'] | null }) {
    const { project } = await this.open(projectId, path), { library, tags, ...plain } = change;
    await this.changeNotes(project, notes => {
      const next = { ...notes[path], ...plain, ...(tags ? { tags: [...new Set(tags.map(tag => tag.trim()).filter(Boolean))] } : {}), ...(library ? { library } : {}) };
      if (library === null) delete next.library;
      notes[path] = next;
    });
    return this.file(projectId, path);
  }
  /** Copia ou move, dentro do projeto ou para outro, levando as anotações e o prompt junto. */
  async transfer(projectId: string, path: string, target: { projectId?: string; category?: Category; folder?: string; name?: string }, move: boolean) {
    const { absolute, project } = await this.open(projectId, path);
    const destination = this.store.project(target.projectId ?? projectId), current = path.split('/');
    const category = target.category ?? current[0] as Category;
    const folders = target.folder === undefined ? current.slice(1, -1) : this.subfolder(target.folder);
    const extension = extname(absolute), name = target.name === undefined ? basename(path) : folderName(target.name.replace(new RegExp(`\\${extension}$`, 'i'), '')) + extension;
    if (move && destination.id === project.id && [category, ...folders, name].join('/') === path) return this.file(projectId, path);
    const note = (await this.notes(project))[path], original = await this.file(project.id, path).catch(() => null);
    const placed = await this.place(absolute, join(destination.path, category, ...folders), name, move);
    if (move && await stat(absolute).catch(() => null)) throw new HttpError(409, 'O arquivo está em uso por outro programa. A cópia foi feita, mas o original continua no lugar.', 'file_busy');
    const next = [category, ...folders, placed].join('/');
    const generation = original?.generation;
    if (generation && destination.id !== project.id && !(await this.record(destination.id, generation.id))) await this.writeRecord(destination.id, { ...generation, cost: undefined, files: [next] });
    await this.changeNotes(destination, notes => { notes[next] = { ...note, ...(generation ? { generation: generation.id } : {}) }; });
    if (move) await this.changeNotes(project, notes => { if (destination.id !== project.id || next !== path) delete notes[path]; });
    if (move && generation && destination.id === project.id) await this.updateRecord(project.id, generation.id, record => ({ ...record, files: record.files.map(file => file === path ? next : file) }));
    return this.file(destination.id, next);
  }
  async trash(projectId: string, path: string) {
    const { absolute, project } = await this.open(projectId, path);
    const note = (await this.notes(project))[path], original = await this.file(project.id, path).catch(() => null);
    const placed = await this.place(absolute, join(this.store.directory, 'Lixeira', project.client, project.name), basename(path));
    await this.remember({ path: ['Lixeira', project.client, project.name, placed].join('/'), kind: 'file', projectId: project.id, client: project.client, project: project.name, name: basename(path), original: path, deletedAt: new Date().toISOString(), note: { ...note, ...(original?.generation ? { generation: original.generation.id } : {}) } });
    await this.changeNotes(project, notes => { delete notes[path]; });
    return { ok: true, id: Buffer.from(['Lixeira', project.client, project.name, placed].join('/')).toString('base64url') };
  }

  // ----------------------------------------------------------------- pastas
  /** Uma pasta do projeto reúne `Imagens/X`, `Videos/X`… numa coisa só. */
  async folders(projectId: string) {
    const project = this.store.project(projectId), found = new Set<string>();
    const visit = async (root: string, prefix: string[]): Promise<void> => {
      if (prefix.length >= 3) return;
      for (const entry of await readdir(root, { withFileTypes: true }).catch(() => [])) if (entry.isDirectory() && !entry.name.startsWith('.')) { const next = [...prefix, entry.name]; found.add(next.join('/')); await visit(join(root, entry.name), next); }
    };
    await Promise.all(CATEGORIES.map(category => visit(join(project.path, category), [])));
    return [...found].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }
  async createFolder(projectId: string, name: string) {
    const project = this.store.project(projectId), parts = this.subfolder(name);
    if (!parts.length) throw new HttpError(400, 'Escolha um nome para a pasta.', 'invalid_name');
    // As outras categorias ganham a pasta quando o primeiro arquivo chegar.
    await mkdir(join(project.path, 'Imagens', ...parts), { recursive: true });
    return { folder: parts.join('/') };
  }
  async renameFolder(projectId: string, from: string, to: string) {
    const source = this.subfolder(from), target = this.subfolder(to);
    if (!source.length || !target.length) throw new HttpError(400, 'Escolha um nome para a pasta.', 'invalid_name');
    if (source.join('/') === target.join('/')) return { folder: target.join('/') };
    if (`${target.join('/')}/`.startsWith(`${source.join('/')}/`)) throw new HttpError(400, 'Uma pasta não pode ir para dentro dela mesma.', 'invalid_name');
    const inner = (await this.folders(projectId)).filter(item => item.startsWith(`${source.join('/')}/`));
    if (inner.some(item => target.length + item.split('/').length - source.length > 3)) throw new HttpError(400, 'Use no máximo 3 níveis de pasta.', 'invalid_name');
    await this.createFolder(projectId, target.join('/'));
    for (const file of await this.inFolder(projectId, source)) await this.transfer(projectId, file.path, { folder: [...target, ...file.path.split('/').slice(1 + source.length, -1)].join('/') }, true);
    await this.dropEmpty(projectId, source);
    return { folder: target.join('/') };
  }
  /** Os arquivos vão para a Lixeira e podem voltar; só pastas vazias são removidas. */
  async trashFolder(projectId: string, name: string) {
    const parts = this.subfolder(name);
    if (!parts.length) throw new HttpError(400, 'Pasta inválida.', 'invalid_name');
    const files = await this.inFolder(projectId, parts);
    for (const file of files) await this.trash(projectId, file.path);
    await this.dropEmpty(projectId, parts);
    return { files: files.length };
  }
  private async inFolder(projectId: string, parts: string[]) { return (await this.files(projectId)).filter(file => `${file.folder ?? ''}/`.startsWith(`${parts.join('/')}/`)); }
  private async dropEmpty(projectId: string, parts: string[]) {
    const project = this.store.project(projectId);
    const clear = async (path: string): Promise<void> => {
      for (const entry of await readdir(path, { withFileTypes: true }).catch(() => [])) if (entry.isDirectory()) await clear(join(path, entry.name));
      // `rmdir` recusa pasta com conteúdo: um arquivo que o app não conhece fica onde está.
      await rmdir(path).catch(() => undefined);
    };
    for (const category of CATEGORIES) await clear(join(project.path, category, ...parts));
  }

  // ----------------------------------------------------------------- spaces
  private spacePath(project: ProjectFolder, id: string) { return join(project.config, 'spaces', id); }
  private async renamed(from: string, to: string) {
    await mkdir(dirname(to), { recursive: true });
    try { await whenFree(() => rename(from, to)); } catch { throw new HttpError(409, 'Os arquivos deste Space estão em uso. Tente de novo em instantes.', 'folder_busy'); }
  }
  /** Grava o canvas numa pasta nova. As mídias que moram dentro do Space vão junto; as da pasta do projeto continuam lá. */
  private async writeSpace(document: ProjectDocument, assets: string, directory: string, id: string, name: string) {
    await mkdir(directory, { recursive: true });
    if (await stat(assets).catch(() => null)) await cp(assets, join(directory, 'assets'), { recursive: true });
    const own = JSON.parse(JSON.stringify(document).replaceAll(`/api/projects/${document.id}/assets/`, `/api/projects/${id}/assets/`)) as ProjectDocument;
    await this.writeJson(join(directory, 'project.json'), { ...own, id, name: name.slice(0, 200), nodes: own.nodes.map(node => node.generationStatus === 'running' ? { ...node, generationStatus: 'idle' } : node), revision: 1, updatedAt: new Date().toISOString() });
  }
  private async uniqueSpace(project: ProjectFolder, name: string) {
    const names = new Set(await Promise.all(this.store.project(project.id).spaces.map(id => this.store.get(id).then(item => item.name, () => ''))));
    let final = name; for (let index = 2; names.has(final); index++) final = `${name} ${index}`;
    return final;
  }
  async copySpace(id: string, targetId: string) {
    const source = this.store.project(id), target = this.store.project(targetId), document = await this.store.get(id), next = randomUUID();
    await this.writeSpace(document, join(this.spacePath(source, id), 'assets'), this.spacePath(target, next), next, await this.uniqueSpace(target, source.id === target.id ? `${document.name} (cópia)` : document.name === MAIN_SPACE ? source.name : document.name));
    this.store.scan(); return next;
  }
  /** O Space principal tem o id do projeto e guarda o Motion: ele esvazia, não some. */
  private async emptySpace(id: string) {
    await this.store.mutate(id, document => ({ ...document, name: MAIN_SPACE, nodes: [], edges: [], pages: undefined, groups: undefined }));
    this.store.updateInfo(id, { spaceStatus: { [id]: 'none' } });
  }
  async moveSpace(id: string, targetId: string) {
    const source = this.store.project(id), target = this.store.project(targetId);
    if (source.id === target.id) return id;
    const status = source.info.spaceStatus?.[id]; let next = id;
    if (id === source.id) { next = await this.copySpace(id, target.id); await this.emptySpace(id); }
    else { await this.renamed(this.spacePath(source, id), this.spacePath(target, id)); this.store.scan(); }
    if (status) this.store.updateInfo(target.id, { spaceStatus: { [next]: status } });
    return next;
  }
  async trashSpace(id: string) {
    const project = this.store.project(id), document = await this.store.get(id), root = join(this.store.directory, 'Lixeira', 'Spaces');
    const folder = folderName(`${project.name.slice(0, 26)} - ${document.name.slice(0, 26)}`) + ` ${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')} ${randomUUID().slice(0, 4)}`, target = join(root, folder);
    if (id === project.id) { await this.writeSpace(document, join(this.spacePath(project, id), 'assets'), target, id, document.name); }
    else await this.renamed(this.spacePath(project, id), target);
    await this.remember({ path: ['Lixeira', 'Spaces', folder].join('/'), kind: 'space', projectId: project.id, client: project.client, project: project.name, name: document.name, original: id, deletedAt: new Date().toISOString() });
    if (id === project.id) await this.emptySpace(id);
    this.store.scan();
    return { id: Buffer.from(['Lixeira', 'Spaces', folder].join('/')).toString('base64url') };
  }
  private async restoreSpace(project: ProjectFolder, id: string, absolute: string) {
    const document = JSON.parse(await readFile(join(absolute, 'project.json'), 'utf8')) as ProjectDocument;
    if (id && id !== project.id && !this.store.has(id)) await this.renamed(absolute, this.spacePath(project, id));
    else {
      const main = id === project.id ? await this.store.get(id) : null;
      // As mídias do principal nunca saíram do lugar, então basta devolver os blocos.
      if (main && !main.nodes.length) await this.store.mutate(id, current => ({ ...current, name: document.name, nodes: document.nodes, edges: document.edges, pages: document.pages, groups: document.groups }));
      else { const next = randomUUID(); await this.writeSpace(document, join(absolute, 'assets'), this.spacePath(project, next), next, await this.uniqueSpace(project, document.name)); }
      await rm(absolute, { recursive: true, force: true });
    }
    this.store.scan();
  }

  // ---------------------------------------------------------------- lixeira
  private get trashIndex() { return join(this.store.directory, 'Lixeira', '.indice.json'); }
  private async trashEntries(): Promise<TrashEntry[]> {
    try { const raw = JSON.parse(await readFile(this.trashIndex, 'utf8')) as unknown[]; return raw.flatMap(item => { const parsed = trashSchema.safeParse(item); return parsed.success ? [parsed.data] : []; }); } catch { return []; }
  }
  private changeTrash(change: (items: TrashEntry[]) => TrashEntry[]) { return this.exclusive('trash', async () => this.writeJson(this.trashIndex, change(await this.trashEntries()))); }
  private remember(entry: TrashEntry) { return this.changeTrash(items => [entry, ...items.filter(item => item.path !== entry.path)]); }
  async trashProject(id: string) {
    const project = this.store.project(id), target = await this.store.trashProject(id);
    await this.remember({ path: ['Lixeira', 'Projetos', basename(target)].join('/'), kind: 'project', projectId: project.id, client: project.client, project: project.name, name: project.name, deletedAt: new Date().toISOString() });
    return target;
  }
  /** Lista o que existe de verdade na pasta. O índice só diz de onde cada coisa veio. */
  private async trashContents(): Promise<TrashEntry[]> {
    const root = join(this.store.directory, 'Lixeira'), known = new Map((await this.trashEntries()).map(entry => [entry.path, entry])), found: TrashEntry[] = [];
    const list = async (path: string) => (await readdir(path, { withFileTypes: true }).catch(() => [])).filter(entry => !entry.name.startsWith('.'));
    for (const client of await list(root)) if (client.isDirectory()) for (const project of await list(join(root, client.name))) {
      if (!project.isDirectory()) continue;
      const path = ['Lixeira', client.name, project.name].join('/');
      if (client.name === 'Spaces' && known.get(path)?.kind === 'space') { found.push(known.get(path)!); continue; }
      const absolute = join(root, client.name, project.name), date = async (target: string) => (await stat(target).catch(() => null))?.mtime.toISOString() ?? new Date(0).toISOString();
      if (client.name === 'Projetos' && (known.get(path)?.kind === 'project' || await stat(join(absolute, '.estudio')).catch(() => null))) {
        const name = project.name.replace(/ \d{4}-\d\d-\d\d-\d\d-\d\d-\d\d$/, ''), split = name.indexOf(' - ');
        found.push(known.get(path) ?? { path, kind: 'project', projectId: '', client: split > 0 ? name.slice(0, split) : NO_CLIENT, project: split > 0 ? name.slice(split + 3) : name, name: split > 0 ? name.slice(split + 3) : name, deletedAt: await date(absolute) });
        continue;
      }
      for (const file of await list(absolute)) if (file.isFile() && KINDS[extname(file.name).toLowerCase()]) found.push(known.get(`${path}/${file.name}`) ?? { path: `${path}/${file.name}`, kind: 'file', projectId: '', client: client.name, project: project.name, name: file.name, deletedAt: await date(join(absolute, file.name)) });
    }
    return found.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }
  async trashList(): Promise<TrashItem[]> {
    return Promise.all((await this.trashContents()).map(async entry => {
      const id = Buffer.from(entry.path).toString('base64url'), base = { id, kind: entry.kind, name: entry.name, client: entry.client, project: entry.project, deletedAt: entry.deletedAt };
      if (entry.kind !== 'file') return base;
      const info = await stat(join(this.store.directory, ...entry.path.split('/'))).catch(() => null);
      return { ...base, ...(info ? { bytes: info.size } : {}), media: KINDS[extname(entry.path).toLowerCase()], url: `/api/studio/trash/${id}` };
    }));
  }
  /** O id só vale se estiver na listagem; nunca vira caminho direto. */
  private async trashEntry(id: string) {
    const entry = (await this.trashContents()).find(item => Buffer.from(item.path).toString('base64url') === id);
    if (!entry) throw new HttpError(404, 'Isso não está mais na Lixeira.', 'file_not_found');
    return { entry, absolute: join(this.store.directory, ...entry.path.split('/')) };
  }
  async openTrash(id: string) {
    const { entry, absolute } = await this.trashEntry(id);
    if (entry.kind !== 'file') throw new HttpError(404, 'Arquivo não encontrado.', 'file_not_found');
    return absolute;
  }
  async restore(id: string) {
    const { entry, absolute } = await this.trashEntry(id);
    if (entry.kind === 'project') {
      const project = this.store.restoreProject(absolute, entry.client, entry.project);
      await this.changeTrash(items => items.filter(item => item.path !== entry.path));
      return { projectId: project.id };
    }
    const project = this.store.projects().find(item => item.id === entry.projectId) ?? this.store.projects().find(item => item.client === entry.client && item.name === entry.project);
    if (!project) throw new HttpError(409, `O projeto ${entry.project} não existe mais. Restaure o projeto primeiro.`, 'project_not_found');
    if (entry.kind === 'space') {
      await this.restoreSpace(project, entry.original ?? '', absolute);
      await this.changeTrash(items => items.filter(item => item.path !== entry.path));
      return { projectId: project.id };
    }
    const kind = KINDS[extname(entry.path).toLowerCase()], parts = entry.original?.split('/') ?? [kind === 'video' ? 'Videos' : kind === 'audio' ? 'Audios' : 'Imagens', entry.name];
    const placed = await this.place(absolute, join(project.path, ...parts.slice(0, -1)), parts.at(-1)!), path = [...parts.slice(0, -1), placed].join('/');
    if (entry.note) await this.changeNotes(project, notes => { notes[path] = entry.note!; });
    await this.changeTrash(items => items.filter(item => item.path !== entry.path));
    return { projectId: project.id, path };
  }

  // ---------------------------------------------------------------- gerações
  private recordPath(projectId: string, id: string) { return join(this.store.project(projectId).config, 'geracoes', `${z.string().uuid().parse(id)}.json`); }
  async record(projectId: string, id: string): Promise<GenerationRecord | null> { try { return JSON.parse(await readFile(this.recordPath(projectId, id), 'utf8')) as GenerationRecord; } catch { return null; } }
  private writeRecord(projectId: string, record: GenerationRecord) { return this.writeJson(this.recordPath(projectId, record.id), record); }
  updateRecord(projectId: string, id: string, change: (record: GenerationRecord) => GenerationRecord) {
    return this.exclusive(`record:${id}`, async () => { const record = await this.record(projectId, id); if (!record) return null; const next = change(record); await this.writeRecord(projectId, next); return next; });
  }
  async records(projectId: string): Promise<GenerationRecord[]> {
    const directory = join(this.store.project(projectId).config, 'geracoes');
    const names = (await readdir(directory).catch(() => [])).filter(name => /^[a-f0-9-]{36}\.json$/.test(name));
    const records = await Promise.all(names.map(async name => { try { return JSON.parse(await readFile(join(directory, name), 'utf8')) as GenerationRecord; } catch { return null; } }));
    return records.filter((record): record is GenerationRecord => typeof record?.id === 'string' && typeof record.createdAt === 'string');
  }
  /** Numera a versão pelo título da cena: `S03 Robin` vira v01, v02… */
  begin(projectId: string, draft: Omit<GenerationRecord, 'title' | 'version' | 'status' | 'files'> & { title?: string }) {
    const project = this.store.project(projectId);
    return this.exclusive(`begin:${project.id}`, async () => {
      const title = draft.title?.trim() || titleFromPrompt(draft.basePrompt), key = slug(title).toLowerCase();
      const versions = (await this.records(project.id)).filter(record => slug(record.title).toLowerCase() === key && record.kind === draft.kind).map(record => record.version);
      const record: GenerationRecord = { ...draft, title, version: Math.max(0, ...versions) + 1, status: 'gerando', files: [] };
      await this.writeRecord(project.id, record);
      return record;
    });
  }
  private fileName(project: ProjectFolder, record: GenerationRecord, index: number, total: number) {
    const values: Record<string, string> = { titulo: slug(record.title), versao: String(record.version).padStart(2, '0'), modelo: slug(record.model.split('/').slice(1).filter(part => !/^(text|image|reference)-to-/.test(part)).join('-') || record.model, 24), data: record.createdAt.slice(0, 10), projeto: slug(project.name, 30), cliente: slug(project.client, 30) };
    const template = project.info.naming.replaceAll('{id}', '');
    const stem = template.replace(/\{(\w+)\}/g, (_match, key: string) => values[key] ?? '').replace(/[_ -]{2,}/g, '_').replace(/^[_ -]+|[_ -]+$/g, '');
    // O id curto fica sempre no fim: é o que religa o arquivo ao prompt se ele for movido fora do app.
    return `${folderName(stem || 'geracao')}_${record.id.slice(0, 8)}${total > 1 ? `-${index + 1}` : ''}`;
  }
  /** Guarda um resultado do provedor na pasta do projeto e devolve a URL local. */
  async keep(projectId: string, id: string, source: AsyncIterable<Uint8Array>, index: number, total: number) {
    const project = this.store.project(projectId), record = await this.record(project.id, id);
    if (!record) throw new HttpError(404, 'Geração não encontrada.', 'job_not_found');
    const received = await this.receive(source);
    try {
      if (!received.extension || KINDS[received.extension] === 'audio') throw new HttpError(502, 'O provedor devolveu um arquivo que não é imagem nem vídeo.', 'invalid_output');
      const category: Category = KINDS[received.extension] === 'video' ? 'Videos' : 'Imagens', folders = this.subfolder(record.folder);
      const name = await this.place(received.path, join(project.path, category, ...folders), this.fileName(project, record, index, total) + received.extension);
      const path = [category, ...folders, name].join('/');
      await this.updateRecord(project.id, id, current => ({ ...current, files: [...current.files, path], pending: current.pending?.filter(item => item.index !== index) }));
      await this.changeNotes(project, notes => { notes[path] = { generation: id }; });
      return fileUrl(project.id, path);
    } finally { await rm(received.path, { force: true }); }
  }

  // ---------------------------------------------------------------- resumo
  async summary(project: ProjectFolder): Promise<StudioProject> {
    const [files, records, folders] = await Promise.all([this.files(project.id), this.records(project.id), this.folders(project.id)]);
    const count = (kind: StudioFile['kind']) => files.filter(file => file.kind === kind && file.category !== 'Referencias').length;
    const cover = files.find(file => file.favorite && file.kind !== 'audio') ?? files.find(file => file.kind !== 'audio' && file.category !== 'Referencias') ?? files.find(file => file.kind !== 'audio');
    const total = sumCosts(records);
    const spaces = await Promise.all(project.spaces.map(async (id): Promise<StudioSpace> => {
      const document = await this.store.get(id).catch(() => null), media = document?.nodes.filter(node => node.media && ['image', 'video', 'reference'].includes(node.kind) && !/\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(node.media)).at(-1);
      return { id, name: document?.name ?? 'Space', updatedAt: document?.updatedAt ?? project.info.createdAt, status: project.info.spaceStatus?.[id] ?? 'none', nodes: document?.nodes.length ?? 0, ...(media?.media ? { cover: { url: media.media, kind: media.kind === 'video' ? 'video' as const : 'image' as const } } : {}) };
    }));
    return { id: project.id, name: project.name, client: project.client, folder: project.path, updatedAt: files[0]?.createdAt ?? project.info.createdAt, naming: project.info.naming, images: count('image'), videos: count('video'), audios: count('audio'), ...(cover ? { cover: { url: cover.url, kind: cover.kind as 'image' | 'video' } } : {}), ...total, spaces, color: this.store.color(project), pinned: project.info.pinned ?? false, folders };
  }
  /** Com `space`, só o que foi gerado nos blocos dele, mesmo que ele tenha mudado de projeto. */
  async costs(space?: string) {
    const rows = await Promise.all(this.store.projects().map(async project => (await this.records(project.id)).filter(record => record.status === 'pronto' && record.cost && (!space || record.spaceId === space)).map(record => ({ id: record.id, projectId: project.id, project: project.name, client: project.client, title: record.title, version: record.version, model: record.model, provider: record.provider, kind: record.kind, createdAt: record.createdAt, outputs: record.files.length, spaceId: record.spaceId, nodeId: record.nodeId, file: record.files[0] ? fileUrl(project.id, record.files[0]) : undefined, ...record.cost as Cost }))));
    return rows.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Vídeo ou áudio de referência: diz onde está e o que é, sem carregar na memória. */
  async media(url: string, kind: 'video' | 'audio') {
    const target = parseFileUrl(url);
    if (!target) throw new HttpError(400, `${kind === 'video' ? 'Vídeo' : 'Áudio'} de referência inválido.`, 'invalid_reference');
    const { absolute, info } = await this.open(target.projectId, target.path), handle = await open(absolute, 'r');
    try {
      const head = Buffer.alloc(32); await handle.read(head, 0, 32, 0);
      const found = mediaExtension(head), mime = MEDIA_TYPES[kind === 'audio' && found === '.mp4' && extname(absolute).toLowerCase() === '.m4a' ? '.m4a' : found ?? ''];
      if (!mime?.startsWith(kind)) throw new HttpError(400, kind === 'video' ? 'Use um vídeo MP4, MOV ou WebM como referência.' : 'Use um áudio MP3, WAV, M4A, OGG, AAC ou FLAC como referência.', 'invalid_reference');
      return { path: absolute, size: info.size, mime };
    } finally { await handle.close(); }
  }
  /** Referência local vira bytes para o provedor. */
  async reference(url: string) {
    const target = parseFileUrl(url);
    if (!target) throw new HttpError(400, 'Referência local inválida.', 'invalid_reference');
    const { absolute, info } = await this.open(target.projectId, target.path);
    if (info.size > 25_000_000) throw new HttpError(400, 'A referência passa de 25 MB.', 'invalid_reference');
    const bytes = await readFile(absolute), extension = mediaExtension(bytes);
    const mime = extension === '.png' ? 'png' : extension === '.jpg' ? 'jpeg' : extension === '.webp' ? 'webp' : undefined;
    if (!mime) throw new HttpError(400, 'Use uma imagem PNG, JPG ou WebP como referência.', 'invalid_reference');
    return `data:image/${mime};base64,${bytes.toString('base64')}`;
  }
}
export function sumCosts(records: GenerationRecord[]) {
  const paid = records.filter(record => record.status === 'pronto');
  return { credits: round(paid.reduce((sum, record) => sum + (record.cost?.credits ?? 0), 0)), usd: round(paid.reduce((sum, record) => sum + (record.cost?.usd ?? 0), 0)) };
}
const shortId = (name: string) => /_([a-f0-9]{8})(?:-\d+)?(?: \d+)?\.\w+$/.exec(name)?.[1] ?? '';
const round = (value: number) => Math.round(value * 10000) / 10000;
