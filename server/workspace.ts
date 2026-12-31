import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { mkdir, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { basename, dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { replaceFileSync } from './replaceFile.js';
import { createEmptyMotionScene } from '../shared/emptyMotion.js';
import { CATEGORIES, DEFAULT_NAMING, NO_CLIENT, PERSONAL_PROJECT, clientColor, type FileStatus } from '../shared/studio.js';
import { HttpError } from './errors.js';
import { ProjectStore, identifier, projectSchema, type ProjectDocument } from './store.js';

const CONFIG = '.estudio';
const infoSchema = z.object({ id: identifier, folderName: z.string(), createdAt: z.string(), naming: z.string().max(200).default(DEFAULT_NAMING), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().catch(undefined), pinned: z.boolean().optional().catch(undefined), spaceStatus: z.record(z.string(), z.enum(['none', 'review', 'progress', 'approved', 'rejected'])).optional().catch(undefined) });
type Info = z.infer<typeof infoSchema>;
export interface ProjectFolder { id: string; name: string; client: string; path: string; config: string; info: Info; spaces: string[] }

/** Nome válido de pasta no Windows, macOS e Google Drive. */
export function folderName(value: string) {
  const clean = [...value.normalize('NFC')].map(char => char.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(char) ? ' ' : char).join('').replace(/\s+/g, ' ').trim().replace(/^\.+|[. ]+$/g, '').slice(0, 80).trim();
  if (!clean) throw new HttpError(400, 'Escolha um nome com letras ou números.', 'invalid_name');
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) ? `${clean}_` : clean;
}
function directories(path: string) {
  try { return readdirSync(path, { withFileTypes: true }).filter(entry => entry.isDirectory() && !entry.name.startsWith('.')).map(entry => entry.name); }
  catch { return []; }
}
function writeJson(path: string, value: unknown) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temporary, JSON.stringify(value, null, 2)); replaceFileSync(temporary, path);
}

/**
 * Cada projeto é uma pasta de verdade: `Clientes/<Cliente>/<Projeto>/`.
 * A pasta manda: renomear ou mover pelo Explorer aparece no app. Cada Space do
 * projeto é um documento de canvas dentro de `.estudio/spaces/<id>/`; o Space
 * principal tem o mesmo id do projeto.
 */
export class WorkspaceStore extends ProjectStore {
  private folders = new Map<string, ProjectFolder>();
  private owner = new Map<string, string>();
  constructor(directory: string) { super(resolve(directory)); this.scan(); }
  get clientsDirectory() { return join(this.directory, 'Clientes'); }

  scan(adopt = false) {
    mkdirSync(this.clientsDirectory, { recursive: true });
    const folders = new Map<string, ProjectFolder>(), owner = new Map<string, string>();
    for (const client of directories(this.clientsDirectory)) for (const name of directories(join(this.clientsDirectory, client))) {
      const path = join(this.clientsDirectory, client, name), config = join(path, CONFIG), file = join(config, 'projeto.json');
      let info: Info;
      try { info = infoSchema.parse(JSON.parse(readFileSync(file, 'utf8'))); }
      catch {
        // Uma pasta que o Drive ainda está baixando já tem `.estudio`; não crie outra identidade para ela.
        if (!adopt || existsSync(config)) continue;
        info = this.initialize(path, name);
      }
      if (folders.has(info.id)) {
        // Pasta duplicada no Explorer: a cópia, que mudou de nome, ganha identidade própria.
        const other = folders.get(info.id)!;
        const copy = name !== info.folderName ? { path, name, info } : { path: other.path, name: other.name, info: other.info };
        if (!adopt) continue;
        if (copy.path === other.path) folders.set(info.id, this.folder(path, client, name, info, owner));
        const renewed = this.renew(copy.path, copy.name, copy.info);
        folders.set(renewed.id, this.folder(copy.path, basename(dirname(copy.path)), copy.name, renewed, owner));
        continue;
      }
      if (info.folderName !== name) { info = { ...info, folderName: name }; try { writeJson(file, info); } catch { /* A próxima leitura tenta de novo. */ } }
      folders.set(info.id, this.folder(path, client, name, info, owner));
    }
    this.folders = folders; this.owner = owner;
  }
  private folder(path: string, client: string, name: string, info: Info, owner: Map<string, string>): ProjectFolder {
    const config = join(path, CONFIG);
    const spaces = [...new Set([info.id, ...directories(join(config, 'spaces')).filter(id => identifier.safeParse(id).success)])];
    for (const id of spaces) owner.set(id, info.id);
    return { id: info.id, name, client, path, config, info, spaces };
  }
  private initialize(path: string, name: string, id: string = randomUUID()): Info {
    const info: Info = { id, folderName: name, createdAt: new Date().toISOString(), naming: DEFAULT_NAMING };
    for (const category of CATEGORIES) mkdirSync(join(path, category), { recursive: true });
    mkdirSync(join(path, CONFIG, 'spaces', id), { recursive: true });
    writeJson(join(path, CONFIG, 'spaces', id, 'project.json'), { id, name: 'Space principal', nodes: [], edges: [], motion: createEmptyMotionScene('Cena sem título'), revision: 0, updatedAt: info.createdAt });
    writeJson(join(path, CONFIG, 'projeto.json'), info);
    return info;
  }
  private renew(path: string, name: string, info: Info): Info {
    const id: string = randomUUID(), root = join(path, CONFIG, 'spaces');
    for (const space of directories(root)) {
      const next = space === info.id ? id : randomUUID(), file = join(root, space, 'project.json');
      try { writeFileSync(file, readFileSync(file, 'utf8').replaceAll(info.id, id).replaceAll(space, next)); renameSync(join(root, space), join(root, next)); } catch { /* Um Space ilegível fica de fora, sem travar o projeto. */ }
    }
    for (const file of [join(path, CONFIG, 'arquivos.json')]) try { writeFileSync(file, readFileSync(file, 'utf8').replaceAll(info.id, id)); } catch { /* Sem anotações. */ }
    const renewed = { ...info, id, folderName: name };
    writeJson(join(path, CONFIG, 'projeto.json'), renewed);
    return renewed;
  }

  clients() { return directories(this.clientsDirectory).sort((a, b) => a.localeCompare(b, 'pt-BR')); }
  projects() { return [...this.folders.values()]; }
  /** Aceita o id do projeto ou de qualquer Space dele. */
  project(id: string): ProjectFolder {
    const find = () => { const project = this.folders.get(this.owner.get(id) ?? ''); return project && existsSync(project.config) ? project : undefined; };
    let project = find();
    if (!project) { this.scan(); project = find(); }
    if (!project) throw new HttpError(404, 'Projeto não encontrado.', 'project_not_found');
    return project;
  }
  has(id: string) { try { this.project(id); return true; } catch { return false; } }
  override projectDirectory(id: string) {
    identifier.parse(id);
    try { return join(this.project(id).config, 'spaces', id); }
    catch { return join(this.directory, CONFIG, 'inexistente', id); }
  }
  override async ensureDirectory(id: string) {
    // Projetos restaurados ou criados pela API antiga também ganham pasta própria.
    if (!this.has(id)) this.createProject(`Projeto ${id.slice(0, 40)}`, NO_CLIENT, id);
    return super.ensureDirectory(id);
  }
  override async list() {
    const items = await Promise.all([...this.owner.keys()].map(async id => {
      const document = await this.get(id).catch(() => null);
      return document && { id, name: id === this.owner.get(id) ? this.project(id).name : document.name, revision: document.revision, updatedAt: document.updatedAt };
    }));
    return items.filter(item => item !== null).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  }
  override async save(input: unknown, expectedRevision?: number, createOnly = false): Promise<ProjectDocument> {
    const document = input as { id?: string; name?: string } | null;
    if (document && typeof document.id === 'string' && identifier.safeParse(document.id).success) {
      const exists = this.has(document.id);
      if (!exists && !createOnly) throw new HttpError(404, 'Projeto não encontrado.', 'project_not_found');
      if (!exists) {
        projectSchema.parse(input);
        this.createProject(document.name || 'Sem título', NO_CLIENT, document.id);
        return super.save(input, 0);
      }
    }
    return super.save(input, expectedRevision, createOnly);
  }

  createClient(name: string) {
    const clean = folderName(name);
    const existing = this.clients().find(item => item.localeCompare(clean, 'pt-BR', { sensitivity: 'base' }) === 0);
    if (existing) return existing;
    mkdirSync(join(this.clientsDirectory, clean), { recursive: true });
    return clean;
  }
  createProject(name: string, client = NO_CLIENT, id?: string): ProjectFolder {
    const owner = this.createClient(client || NO_CLIENT), parent = join(this.clientsDirectory, owner), base = folderName(name);
    const taken = new Set(directories(parent).map(item => item.toLowerCase()));
    let final = base; for (let index = 2; taken.has(final.toLowerCase()); index++) final = `${base} ${index}`;
    const path = join(parent, final); mkdirSync(path);
    const info = this.initialize(path, final, id);
    this.scan();
    return this.project(info.id);
  }
  /** O id é fixo: em dois computadores com a mesma pasta do Drive continua sendo um projeto só. */
  ensurePersonal() {
    if (this.has(PERSONAL_PROJECT)) return;
    // Já existe, mas o Drive ainda está baixando o conteúdo.
    if (existsSync(join(this.clientsDirectory, NO_CLIENT, 'Projeto pessoal', CONFIG))) return;
    this.createProject('Projeto pessoal', NO_CLIENT, PERSONAL_PROJECT);
  }
  async createSpace(projectId: string, name: string) {
    const project = this.project(projectId), id = randomUUID(), directory = join(project.config, 'spaces', id);
    await mkdir(directory, { recursive: true });
    writeJson(join(directory, 'project.json'), { id, name: name.trim().slice(0, 200) || 'Novo Space', nodes: [], edges: [], motion: createEmptyMotionScene('Cena sem título'), revision: 1, updatedAt: new Date().toISOString() });
    this.scan();
    return this.get(id);
  }
  /** Cor, fixado e status dos Spaces ficam em `projeto.json`, junto da pasta. */
  updateInfo(id: string, change: { naming?: string; color?: string; pinned?: boolean; spaceStatus?: Record<string, FileStatus> }) {
    const project = this.project(id), kept = Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined));
    if (!Object.keys(kept).length) return project;
    // Lê do disco para não desfazer o que outra janela acabou de salvar.
    const file = join(project.config, 'projeto.json'), current = infoSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
    writeJson(file, { ...current, ...kept, ...(change.spaceStatus ? { spaceStatus: { ...current.spaceStatus, ...change.spaceStatus } } : {}) });
    this.scan();
    return this.project(project.id);
  }
  color(project: ProjectFolder) { return project.info.color ?? clientColor(project.client); }
  async updateProject(id: string, change: { name?: string; client?: string; naming?: string; color?: string; pinned?: boolean }) {
    const project = this.updateInfo(id, { naming: change.naming, color: change.color, pinned: change.pinned });
    const name = change.name === undefined ? project.name : folderName(change.name);
    const client = change.client === undefined ? project.client : this.createClient(change.client);
    const target = join(this.clientsDirectory, client, name);
    if (target !== project.path) {
      if (existsSync(target) && target.toLowerCase() !== project.path.toLowerCase()) throw new HttpError(409, 'Já existe um projeto com esse nome neste cliente.', 'project_exists');
      try { await rename(project.path, target); }
      catch { throw new HttpError(409, 'A pasta está em uso. Feche os arquivos do projeto abertos em outros programas e tente de novo.', 'folder_busy'); }
    }
    this.scan();
    return this.project(project.id);
  }
  async trashProject(id: string) {
    if (this.project(id).id === PERSONAL_PROJECT) throw new HttpError(409, 'O projeto pessoal fica sempre no app. Os arquivos dele podem ir para a Lixeira.', 'personal_project');
    const project = this.project(id), trash = join(this.directory, 'Lixeira', 'Projetos');
    await mkdir(trash, { recursive: true });
    const target = join(trash, `${project.client} - ${project.name} ${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`);
    try { await rename(project.path, target); } catch { throw new HttpError(409, 'A pasta está em uso. Feche os arquivos do projeto e tente de novo.', 'folder_busy'); }
    this.scan();
    return target;
  }
  /** Tira um projeto da Lixeira. Se o nome já foi reutilizado, volta com um número. */
  restoreProject(source: string, client: string, name: string) {
    const owner = this.createClient(client), parent = join(this.clientsDirectory, owner), taken = new Set(directories(parent).map(item => item.toLowerCase())), base = folderName(name);
    let final = base; for (let index = 2; taken.has(final.toLowerCase()); index++) final = `${base} ${index}`;
    try { renameSync(source, join(parent, final)); } catch { throw new HttpError(409, 'A pasta está em uso. Feche os arquivos dela e tente de novo.', 'folder_busy'); }
    this.scan(true);
    return [...this.folders.values()].find(item => item.path === join(parent, final))!;
  }
  override async discard(id: string) { if (this.has(id)) await this.trashProject(id); }
}
