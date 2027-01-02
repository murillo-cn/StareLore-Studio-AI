import { spawn, type ChildProcess } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import { ASSISTANT_IDS, ASSISTANT_NAMES, type AssistantId } from '../shared/modelCatalog.js';
import type { AssistantAccount, AssistantMcp, UsageLimit } from '../shared/studio.js';
import { HttpError } from './errors.js';
import { MCP_NAME, mcpConfig, type McpServerConfig } from './mcpConfig.js';
import { openTerminal, setupScript, type SetupStep } from './terminal.js';

// O Estúdio chama o programa oficial que a pessoa já instalou e em que já entrou. Ele nunca lê, copia ou guarda o login.
type Json = Record<string, unknown>;
const record = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
const parse = (text: string): Json => { try { return record(JSON.parse(text)); } catch { return {}; } };
const PROGRAMS: Record<AssistantId, { file: string; override: string }> = { claude: { file: 'claude', override: 'ESTUDIO_CLAUDE' }, gpt: { file: 'codex', override: 'ESTUDIO_CODEX' } };
export const ASSISTANT_MODELS: Record<AssistantId, string[]> = { claude: ['padrao', 'opus', 'sonnet'], gpt: ['padrao'] };
const windows = process.platform === 'win32';

export class Assistants {
  private cache = new Map<AssistantId, { at: number; account: Promise<AssistantAccount> }>();
  constructor(private environment: NodeJS.ProcessEnv = process.env, private terminal: (script: string) => Promise<void> = openTerminal) {}

  /** Abre o instalador ou o login oficial numa janela do terminal. */
  async setup(id: AssistantId, step: SetupStep) {
    const program = this.find(id);
    if (step === 'entrar' && !program) throw new HttpError(409, `Instale o ${ASSISTANT_NAMES[id]} primeiro.`, 'assistant_missing');
    await this.terminal(setupScript(process.platform, id, step, program ?? '')); this.cache.delete(id);
  }

  private find(id: AssistantId): string | null {
    const { file, override } = PROGRAMS[id], chosen = this.environment[override];
    const works = (path: string) => { try { if (!statSync(path).isFile()) return false; accessSync(path, windows ? constants.F_OK : constants.X_OK); return true; } catch { return false; } };
    if (chosen !== undefined) return isAbsolute(chosen) && works(chosen) ? chosen : null;
    const home = homedir(), path = this.environment.PATH ?? this.environment.Path ?? '';
    // Aberto com dois cliques, o iniciador nem sempre herda o PATH do terminal.
    const folders = [...path.split(delimiter), join(home, '.local', 'bin'), join(home, '.claude', 'local'), ...(windows ? [join(this.environment.APPDATA ?? join(home, 'AppData', 'Roaming'), 'npm'), join(this.environment.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), 'Programs', 'OpenAI', 'Codex', 'bin')] : ['/opt/homebrew/bin', '/usr/local/bin', join(home, '.npm-global', 'bin')])];
    for (const folder of folders) if (isAbsolute(folder)) for (const extension of windows ? ['.exe', '.cmd'] : ['']) { const candidate = join(folder, file + extension); if (works(candidate)) return candidate; }
    return null;
  }

  private start(program: string, args: string[]): ChildProcess {
    const env = { ...this.environment };
    // Com uma chave no ambiente, o programa cobraria dela em vez de usar o plano.
    for (const name of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'CLAUDECODE']) delete env[name];
    const options = { cwd: tmpdir(), env, stdio: ['pipe', 'pipe', 'pipe'] as ['pipe', 'pipe', 'pipe'], windowsHide: true };
    // Os argumentos são sempre fixos; o texto da pessoa vai pela entrada, nunca pela linha de comando.
    const child = windows && program.endsWith('.cmd') ? spawn(this.environment.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"${[program, ...args].map(item => `"${item}"`).join(' ')}"`], { ...options, windowsVerbatimArguments: true }) : spawn(program, args, options);
    child.stdin!.on('error', () => undefined); child.stderr!.resume();
    return child;
  }
  private stop(child: ChildProcess) {
    if (child.exitCode !== null || child.pid === undefined) return;
    if (windows) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true }).on('error', () => child.kill()); else child.kill();
  }

  /** Conversa por linhas de JSON até `line` devolver um valor. */
  private talk<T>(program: string, args: string[], opening: unknown, line: (message: Json, send: (value: unknown) => void) => T | undefined, timeout = 20_000): Promise<T> {
    return new Promise((resolve, reject) => {
      const child = this.start(program, args); let buffer = '', done = false;
      const finish = (work: () => void) => { if (done) return; done = true; clearTimeout(timer); this.stop(child); work(); };
      const timer = setTimeout(() => finish(() => reject(new Error('timeout'))), timeout);
      const send = (value: unknown) => { child.stdin!.write(`${JSON.stringify(value)}\n`); };
      child.on('error', error => finish(() => reject(error))); child.on('close', () => finish(() => reject(new Error('closed'))));
      child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
        buffer += chunk; if (buffer.length > 4_000_000) return finish(() => reject(new Error('too much output')));
        for (let end = buffer.indexOf('\n'); end >= 0 && !done; end = buffer.indexOf('\n')) {
          const message = parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
          try { const value = line(message, send); if (value !== undefined) finish(() => resolve(value)); } catch (error) { finish(() => reject(error as Error)); }
        }
      });
      send(opening);
    });
  }
  private collect(program: string, args: string[], input: string, timeout: number, signal?: AbortSignal): Promise<{ code: number | null; text: string }> {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      const child = this.start(program, args); let text = '', done = false;
      const finish = (work: () => void) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', abort); work(); };
      const abort = () => { this.stop(child); finish(() => reject(new DOMException('Cancelado', 'AbortError'))); };
      const timer = setTimeout(() => { this.stop(child); finish(() => reject(new DOMException('Tempo esgotado', 'TimeoutError'))); }, timeout);
      signal?.addEventListener('abort', abort);
      child.stdout!.setEncoding('utf8').on('data', (chunk: string) => { if (text.length < 4_000_000) text += chunk; });
      child.on('error', error => finish(() => reject(error))); child.on('close', code => finish(() => resolve({ code, text })));
      child.stdin!.end(input);
    });
  }

  account(id: AssistantId, fresh = false): Promise<AssistantAccount> {
    const saved = this.cache.get(id);
    if (saved && Date.now() - saved.at < (fresh ? 5_000 : 120_000)) return saved.account;
    const account = this.read(id).catch((): AssistantAccount => ({ id, installed: true, loggedIn: false, limits: [], error: `Não consegui falar com o programa do ${ASSISTANT_NAMES[id]} neste computador.` }));
    this.cache.set(id, { at: Date.now(), account });
    return account;
  }
  accounts(fresh = false) { return Promise.all(ASSISTANT_IDS.map(id => this.account(id, fresh))); }

  /** O Estúdio está na lista de MCPs deste programa? Quem responde é o próprio programa. */
  async mcp(id: AssistantId, config: McpServerConfig = mcpConfig()): Promise<AssistantMcp> {
    const program = this.find(id);
    if (!program) return { id, installed: false, state: 'desligado' };
    try {
      const { code, text } = await this.collect(program, ['mcp', 'get', MCP_NAME, ...(id === 'gpt' ? ['--json'] : [])], '', 30_000);
      if (code !== 0) return { id, installed: true, state: 'desligado' };
      let same: boolean;
      if (id === 'gpt') {
        const saved = parse(text.slice(Math.max(0, text.indexOf('{')))), transport = record(saved.transport), env = record(transport.env);
        same = saved.enabled !== false && transport.command === config.command && JSON.stringify(transport.args) === JSON.stringify(config.args) && Object.entries(config.env).every(([name, value]) => env[name] === value);
      } else {
        const lines = text.split(/\r?\n/).map(line => line.trim());
        same = [`Command: ${config.command}`, `Args: ${config.args.join(' ')}`, ...Object.entries(config.env).map(([name, value]) => `${name}=${value}`)].every(line => lines.includes(line));
      }
      return { id, installed: true, state: same ? 'ligado' : 'outro' };
    } catch { return { id, installed: true, state: 'desligado', error: `Não consegui falar com o programa do ${ASSISTANT_NAMES[id]} neste computador.` }; }
  }
  /** Liga ou desliga pelos comandos oficiais `mcp add` e `mcp remove`. O Estúdio não abre o arquivo de configuração deles. */
  async setMcp(id: AssistantId, on: boolean, config: McpServerConfig = mcpConfig()): Promise<AssistantMcp> {
    const program = this.find(id), name = ASSISTANT_NAMES[id];
    if (!program) throw new HttpError(409, `Instale o ${name} primeiro.`, 'assistant_missing');
    const scope = id === 'claude' ? ['-s', 'user'] : [], run = (args: string[]) => this.collect(program, ['mcp', ...args], '', 30_000).catch(() => undefined);
    const before = await this.mcp(id, config);
    if (before.error) throw new HttpError(502, before.error, 'assistant_failed');
    if (before.state === (on ? 'ligado' : 'desligado')) return before;
    if (before.state !== 'desligado') await run(['remove', ...scope, MCP_NAME]);
    if (on) await run(['add', ...scope, MCP_NAME, ...Object.entries(config.env).flatMap(([key, value]) => [id === 'claude' ? '-e' : '--env', `${key}=${value}`]), '--', config.command, ...config.args]);
    const now = await this.mcp(id, config);
    if (now.state !== (on ? 'ligado' : 'desligado')) throw new HttpError(502, `O ${name} não aceitou ${on ? 'ativar' : 'desativar'} o Estúdio. Tente de novo.`, 'assistant_failed');
    return now;
  }

  private async read(id: AssistantId): Promise<AssistantAccount> {
    const program = this.find(id);
    if (!program) return { id, installed: false, loggedIn: false, limits: [] };
    return id === 'claude' ? this.readClaude(program) : this.readCodex(program);
  }
  private async readClaude(program: string): Promise<AssistantAccount> {
    const status = parse((await this.collect(program, ['auth', 'status'], '', 20_000)).text);
    if (status.loggedIn !== true) return { id: 'claude', installed: true, loggedIn: false, limits: [] };
    const usage = await this.talk(program, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--safe-mode', '--strict-mcp-config', '--no-session-persistence'], { type: 'control_request', request_id: 'uso', request: { subtype: 'get_usage', skip_behaviors: true } }, message => {
      const response = record(message.response);
      return message.type === 'control_response' && response.request_id === 'uso' ? record(response.response) : undefined;
    }).catch((): Json => ({}));
    const windowsOf = record(usage.rate_limits), limits: UsageLimit[] = [];
    const add = (label: string, value: unknown) => { const item = record(value), used = item.utilization_precise ?? item.utilization; if (typeof used === 'number') limits.push({ label, used, ...(typeof item.resets_at === 'string' ? { resetsAt: item.resets_at } : {}) }); };
    add('5 horas', windowsOf.five_hour); add('Semana', windowsOf.seven_day);
    if (Array.isArray(windowsOf.model_scoped) && windowsOf.model_scoped.length) for (const item of windowsOf.model_scoped.map(record)) add(`Semana · ${String(item.display_name).slice(0, 30)}`, item);
    else { add('Semana · Opus', windowsOf.seven_day_opus); add('Semana · Sonnet', windowsOf.seven_day_sonnet); }
    const plan = usage.subscription_type ?? status.subscriptionType;
    return { id: 'claude', installed: true, loggedIn: true, ...(typeof plan === 'string' ? { plan } : {}), limits };
  }
  private async readCodex(program: string): Promise<AssistantAccount> {
    let account: Json | undefined;
    return this.talk<AssistantAccount>(program, ['app-server'], { id: 1, method: 'initialize', params: { clientInfo: { name: 'estudio', title: 'Estúdio', version: '1' }, capabilities: null } }, (message, send) => {
      if (message.id === 1) { send({ method: 'initialized' }); send({ id: 2, method: 'account/read', params: {} }); }
      if (message.id === 2) {
        account = record(record(message.result).account);
        if (!account.type) return { id: 'gpt', installed: true, loggedIn: false, limits: [] };
        if (account.type !== 'chatgpt') return { id: 'gpt', installed: true, loggedIn: true, plan: 'chave de API', limits: [] };
        send({ id: 3, method: 'account/rateLimits/read', params: {} });
      }
      if (message.id !== 3) return undefined;
      const limits: UsageLimit[] = [], snapshot = record(record(message.result).rateLimits);
      for (const value of [snapshot.primary, snapshot.secondary].map(record)) if (typeof value.usedPercent === 'number') {
        const minutes = Number(value.windowDurationMins);
        limits.push({ label: !minutes ? 'Uso' : minutes >= 10080 ? 'Semana' : minutes >= 1440 ? `${Math.round(minutes / 1440)} dias` : `${Math.round(minutes / 60)} horas`, used: value.usedPercent, ...(typeof value.resetsAt === 'number' ? { resetsAt: new Date(value.resetsAt * 1000).toISOString() } : {}) });
      }
      return { id: 'gpt', installed: true, loggedIn: true, ...(typeof account?.planType === 'string' ? { plan: account.planType } : {}), limits };
    });
  }

  async write(id: AssistantId, model: string, instructions: string, prompt: string, signal: AbortSignal): Promise<string> {
    const name = ASSISTANT_NAMES[id], program = this.find(id);
    if (!program) throw new HttpError(428, `O programa do ${name} não está instalado neste computador. Veja em Configurações › Claude e GPT.`, 'assistant_not_installed');
    if (!ASSISTANT_MODELS[id].includes(model)) throw new HttpError(400, `Escolha um modelo do ${name}.`, 'unsupported_model');
    if (!(await this.account(id)).loggedIn) { this.cache.delete(id); throw new HttpError(428, `Entre na sua conta do ${name} primeiro. Veja em Configurações › Claude e GPT.`, 'assistant_not_logged_in'); }
    const text = `${instructions}\n\n<pedido>\n${prompt}\n</pedido>`, choice = model === 'padrao' ? [] : ['--model', model], folder = await mkdtemp(join(tmpdir(), 'estudio-'));
    try {
      if (id === 'claude') {
        // `--tools ""`: o pedido só pode virar texto. Nada é lido, executado ou alterado no computador.
        const { text: output } = await this.collect(program, ['-p', '--output-format', 'json', '--tools', '', '--safe-mode', '--strict-mcp-config', '--no-session-persistence', ...choice], text, 600_000, signal), result = parse(output);
        if (result.is_error || typeof result.result !== 'string') throw new HttpError(502, `O Claude não concluiu o pedido.${typeof result.result === 'string' ? ` ${result.result.slice(0, 240)}` : ' Confira o limite do seu plano.'}`, 'assistant_failed');
        return result.result;
      }
      const answer = join(folder, 'resposta.txt');
      await this.collect(program, ['exec', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '-s', 'read-only', '-C', folder, '-o', answer, '-'], text, 600_000, signal);
      const result = await readFile(answer, 'utf8').catch(() => '');
      if (!result.trim()) throw new HttpError(502, 'O GPT não concluiu o pedido. Confira o limite do seu plano.', 'assistant_failed');
      return result;
    } finally { this.cache.delete(id); await rm(folder, { recursive: true, force: true }).catch(() => undefined); }
  }
}
