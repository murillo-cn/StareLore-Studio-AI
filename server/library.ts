import { createWriteStream } from 'node:fs';
import { copyFile, link, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, dirname, extname, join, sep } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { CATEGORIES, fileUrl, parseFileUrl, slug, titleFromPrompt, type Category, type Cost, type GenerationRecord, type StudioFile, type StudioProject } from '../shared/studio.js';
import { HttpError } from './errors.js';
import { folderName, type ProjectFolder, type WorkspaceStore } from './workspace.js';

const KINDS: Record<string, StudioFile['kind']> = { '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.webp': 'image', '.gif': 'image', '.mp4': 'video', '.webm': 'video', '.mov': 'video', '.mp3': 'audio', '.wav': 'audio', '.m4a': 'audio', '.ogg': 'audio', '.aac': 'audio', '.flac': 'audio' };
const MAX_FILE = 2 * 1024 ** 3;
const noteSchema = z.object({ favorite: z.boolean().optional(), status: z.enum(['none', 'review', 'progress', 'approved', 'rejected']).optional(), generation: z.string().optional() });
type Notes = Record<string, z.infer<typeof noteSchema>>;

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
    try { await writeFile(temporary, JSON.stringify(value, null, 2)); await rename(temporary, path); } finally { await unlink(temporary).catch(() => undefined); }
  }
  private async notes(project: ProjectFolder): Promise<Notes> {
    try { return z.record(z.string(), noteSchema).parse(JSON.parse(await readFile(join(project.config, 'arquivos.json'), 'utf8'))); } catch { return {}; }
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
    const items = await Promise.all(paths.flat().map(async (path): Promise<StudioFile | null> => {
      const info = await stat(join(project.path, ...path.split('/'))).catch(() => null);
      if (!info) return null;
      const name = basename(path), note = notes[path] ?? {}, parts = path.split('/');
      // Arquivo movido pelo Explorer: o id curto no nome ainda leva à geração certa.
      const generation = byId.get(note.generation ?? '') ?? byShort.get(/_([a-f0-9]{8})(?:-\d+)?(?: \d+)?\.\w+$/.exec(name)?.[1] ?? '');
      return { path, name, url: fileUrl(project.id, path), category: parts[0] as Category, ...(parts.length > 2 ? { folder: parts.slice(1, -1).join('/') } : {}), kind: KINDS[extname(name).toLowerCase()], bytes: info.size, createdAt: generation?.createdAt ?? info.mtime.toISOString(), favorite: note.favorite ?? false, status: note.status ?? 'none', projectId: project.id, projectName: project.name, client: project.client, ...(generation ? { generation } : {}) };
    }));
    return items.filter(item => item !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name));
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
    const item = (await this.files(projectId)).find(file => file.path === path);
    if (!item) throw new HttpError(404, 'Arquivo não encontrado.', 'file_not_found');
    return item;
  }

  async annotate(projectId: string, path: string, change: { favorite?: boolean; status?: StudioFile['status'] }) {
    const { project } = await this.open(projectId, path);
    await this.changeNotes(project, notes => { notes[path] = { ...notes[path], ...change }; });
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
    const note = (await this.notes(project))[path], original = (await this.files(project.id)).find(file => file.path === path);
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
    await this.place(absolute, join(this.store.directory, 'Lixeira', project.client, project.name), basename(path));
    await this.changeNotes(project, notes => { delete notes[path]; });
    return { ok: true };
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
    const [files, records] = await Promise.all([this.files(project.id), this.records(project.id)]);
    const count = (kind: StudioFile['kind']) => files.filter(file => file.kind === kind && file.category !== 'Referencias').length;
    const cover = files.find(file => file.favorite && file.kind !== 'audio') ?? files.find(file => file.kind !== 'audio' && file.category !== 'Referencias') ?? files.find(file => file.kind !== 'audio');
    const total = sumCosts(records);
    const spaces = await Promise.all(project.spaces.map(async id => ({ id, name: (await this.store.get(id).catch(() => null))?.name ?? 'Space' })));
    return { id: project.id, name: project.name, client: project.client, folder: project.path, updatedAt: files[0]?.createdAt ?? project.info.createdAt, naming: project.info.naming, images: count('image'), videos: count('video'), audios: count('audio'), ...(cover ? { cover: { url: cover.url, kind: cover.kind as 'image' | 'video' } } : {}), ...total, spaces };
  }
  async costs() {
    const rows = await Promise.all(this.store.projects().map(async project => (await this.records(project.id)).filter(record => record.status === 'pronto' && record.cost).map(record => ({ id: record.id, projectId: project.id, project: project.name, client: project.client, title: record.title, version: record.version, model: record.model, provider: record.provider, kind: record.kind, createdAt: record.createdAt, outputs: record.files.length, ...record.cost as Cost }))));
    return rows.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
const round = (value: number) => Math.round(value * 10000) / 10000;
