import { z } from 'zod';
import { chmodSync, closeSync, constants, fchmodSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { replaceFileSync } from './replaceFile.js';
import { HttpError } from './errors.js';
import { PROVIDER_IDS, PROVIDER_NAMES } from '../shared/modelCatalog.js';

// No Windows a permissão vem da pasta do usuário; chmod em descritor só de leitura falha lá.
const posix = process.platform !== 'win32';
export const providerSchema = z.enum(PROVIDER_IDS);
export type Provider = z.infer<typeof providerSchema>;
export const credentialsSchema = z.object({
  provider: providerSchema,
  apiKey: z.string().max(2049).optional(),
  apiSecret: z.string().max(1024).optional(),
  clear: z.boolean().optional(),
});

function tokenPart(value: string) {
  const token = value.replace(/^ +| +$/g, '');
  if (!token || !/^[!-~]+$/.test(token)) throw new HttpError(400, 'Informe uma chave de API válida.', 'invalid_credentials');
  return token;
}

function completeKey(provider: Provider, value: string | undefined, secret?: string) {
  let key = value?.replace(/^ +| +$/g, '') ?? '';
  const prefixed = provider === 'higgsfield' && /^Key +/i.test(key);
  if (prefixed) key = key.replace(/^Key +/i, '');
  key = tokenPart(key);
  if (provider === 'higgsfield' && secret && secret.replace(/^ +| +$/g, '')) {
    const legacySecret = tokenPart(secret);
    // A full credential or pasted Authorization value must never gain a second secret.
    if (!prefixed && !key.includes(':')) key = `${key}:${legacySecret}`;
  }
  if (key.length < 8 || key.length > 2049) throw new HttpError(400, 'Informe uma chave de API válida.', 'invalid_credentials');
  return key;
}

const secret = z.string().max(2049).optional();
// As versões até a 1.3 recusam um arquivo com provedores que não conhecem. Os novos ficam em outro, e voltar de versão não perde chave.
const FILES = [
  { name: undefined, providers: ['openrouter', 'higgsfield'], schema: z.object({ version: z.literal(1), providers: z.object({ openrouter: secret, higgsfield: secret }).strict() }).strict() },
  { name: 'credentials-2.json', providers: ['magnific', 'vidlab'], schema: z.object({ version: z.literal(1), providers: z.object({ magnific: secret, vidlab: secret }) }) },
] as const;
type KeyFile = typeof FILES[number];

function isMissing(error: unknown) { return (error as NodeJS.ErrnoException)?.code === 'ENOENT'; }
function storageError() { return new HttpError(500, 'Não foi possível salvar as chaves no armazenamento privado local.', 'credential_storage_unavailable'); }

export class Credentials {
  private session = new Map<Provider, string>();
  private storageAvailable = true;
  private loadFailed = false;
  constructor(private environment: NodeJS.ProcessEnv = process.env, private storagePath?: string) {
    if (storagePath) {
      try { this.session = new Map(FILES.flatMap(file => [...this.load(file)])); }
      catch { this.storageAvailable = false; this.loadFailed = true; }
    }
  }

  private privateDirectory(create: boolean) {
    const directory=dirname(this.storagePath!);
    if(create)mkdirSync(directory,{recursive:true,mode:0o700});
    let info;
    try { info=lstatSync(directory); } catch(error) { if(!create&&isMissing(error))return false;throw error; }
    if(!info.isDirectory()||info.isSymbolicLink())throw storageError();
    if(posix)chmodSync(directory,0o700);
    return true;
  }

  private path(file: KeyFile) { return file.name ? join(dirname(this.storagePath!), file.name) : this.storagePath!; }
  private load(file: KeyFile): Map<Provider,string> {
    const loaded=new Map<Provider,string>();
    if(!this.privateDirectory(false))return loaded;
    let fd:number;
    try { fd=openSync(this.path(file),constants.O_RDONLY|(constants.O_NOFOLLOW??0)); }
    catch(error) { if(isMissing(error))return loaded;throw error; }
    try {
      const info=fstatSync(fd);
      if(!info.isFile()||info.size>16384)throw storageError();
      if(posix)fchmodSync(fd,0o600);
      const stored=file.schema.parse(JSON.parse(readFileSync(fd,'utf8')));
      for(const provider of file.providers){const value=(stored.providers as Partial<Record<Provider,string>>)[provider];if(value)loaded.set(provider,completeKey(provider,value));}
      return loaded;
    } finally { closeSync(fd); }
  }

  private persist(next:Map<Provider,string>,file:KeyFile) {
    if(!this.storagePath)return;
    if(this.loadFailed)throw storageError();
    let temporary:string|undefined;let fd:number|undefined;
    try {
      this.privateDirectory(true);
      try { const existing=lstatSync(this.path(file));if(!existing.isFile()||existing.isSymbolicLink())throw storageError(); }
      catch(error) { if(!isMissing(error))throw error; }
      temporary=join(dirname(this.storagePath),`.credentials-${randomUUID()}.tmp`);
      fd=openSync(temporary,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|(constants.O_NOFOLLOW??0),0o600);
      if(posix)fchmodSync(fd,0o600);
      writeFileSync(fd,JSON.stringify({version:1,providers:Object.fromEntries([...next].filter(([provider])=>(file.providers as readonly Provider[]).includes(provider)))},null,2)+'\n');
      fsyncSync(fd);closeSync(fd);fd=undefined;
      replaceFileSync(temporary,this.path(file));temporary=undefined;
      this.storageAvailable=true;
    } catch { this.storageAvailable=false;throw storageError(); }
    finally {
      if(fd!==undefined)try{closeSync(fd);}catch{/* Preserve the original save failure. */}
      if(temporary)try{unlinkSync(temporary);}catch{/* No secret or filesystem error enters the API response. */}
    }
  }
  private env(provider: Provider) {
    if (provider !== 'higgsfield') return this.environment[`${provider.toUpperCase()}_API_KEY`];
    const complete = this.environment.HF_CREDENTIALS || this.environment.HF_KEY;
    const key = complete || this.environment.HF_API_KEY;
    if (!key) return undefined;
    try { return completeKey(provider, key, complete ? undefined : this.environment.HF_API_SECRET); }
    catch { return undefined; }
  }
  status() {
    const entry = (provider: Provider) => ({ configured: Boolean(this.session.get(provider) || this.env(provider)), source: this.session.has(provider) ? this.storagePath ? 'stored' : 'session' : this.env(provider) ? 'environment' : 'none' });
    return { runtime: 'local', providers: Object.fromEntries(PROVIDER_IDS.map(provider => [provider, entry(provider)])) as Record<Provider, ReturnType<typeof entry>>, credentialStorage: {persistent:Boolean(this.storagePath),available:this.storageAvailable} };
  }
  set(input: unknown) {
    const settings = credentialsSchema.parse(input);
    const next=new Map(this.session);
    if (settings.clear) next.delete(settings.provider);
    else {
      const key = completeKey(settings.provider, settings.apiKey, settings.apiSecret);
      next.set(settings.provider, key);
    }
    this.persist(next,FILES.find(file=>(file.providers as readonly Provider[]).includes(settings.provider))!);
    this.session=next;
    return this.status();
  }
  header(provider: Provider) {
    const key = this.session.get(provider) || this.env(provider);
    if (!key) throw new HttpError(428, `Conecte ${PROVIDER_NAMES[provider]} em Configurações para gerar.`, 'provider_not_configured');
    return provider === 'magnific' ? key : provider === 'higgsfield' ? `Key ${key}` : `Bearer ${key}`;
  }
}
