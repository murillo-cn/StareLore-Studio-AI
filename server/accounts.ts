import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { replaceFile } from './replaceFile.js';
import { ASSISTANT_IDS, PROVIDER_IDS, type ModelProvider } from '../shared/modelCatalog.js';
import type { Accounts as AccountList, Balance, ProviderAccount } from '../shared/studio.js';
import type { Assistants } from './assistants.js';
import { providerSchema } from './credentials.js';
import { HttpError } from './errors.js';
import type { Library } from './library.js';
import type { Providers } from './providers.js';

type Json = Record<string, unknown>;
const record = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;
const LINKS: Record<ModelProvider, string> = { higgsfield: 'https://console.higgsfield.ai/', magnific: 'https://www.magnific.com/', vidlab: 'https://vidlab.ai/', openrouter: 'https://openrouter.ai/settings/credits' };
const savedSchema = z.partialRecord(providerSchema, z.object({ amount: z.number().min(0), at: z.string() }));
const mcpRequest = z.object({ id: z.enum(ASSISTANT_IDS), on: z.boolean() });
const setupRequest = z.object({ id: z.enum(ASSISTANT_IDS), step: z.enum(['instalar', 'entrar']) });
export const typedBalance = z.object({ provider: z.enum(['higgsfield', 'openrouter']), amount: z.number().finite().min(0).max(1_000_000).nullable() });

/** Quanto resta em cada conta. Higgsfield não informa saldo pela API: lá vale o que a pessoa digitou, menos o gasto daqui. */
export class Accounts {
  private cache?: { at: number; list: Promise<ProviderAccount[]> };
  constructor(private providers: Providers, private assistants: Assistants, private library: Library, private path: string) {}

  private async saved() { try { return savedSchema.parse(JSON.parse(await readFile(this.path, 'utf8'))); } catch { return {}; } }
  async type(input: unknown) {
    const { provider, amount } = typedBalance.parse(input), next = await this.saved();
    if (amount === null) delete next[provider]; else next[provider] = { amount, at: new Date().toISOString() };
    await mkdir(dirname(this.path), { recursive: true });
    await writeFile(`${this.path}.tmp`, JSON.stringify(next), { mode: 0o600 }); await replaceFile(`${this.path}.tmp`, this.path);
    this.cache = undefined;
  }
  private async typed(provider: ModelProvider): Promise<Balance | undefined> {
    const saved = (await this.saved())[provider]; if (!saved) return undefined;
    const spent = (await this.library.costs()).filter(row => row.provider === provider && row.createdAt >= saved.at).reduce((sum, row) => sum + (row.usd ?? 0), 0);
    return { amount: Math.max(0, Math.round((saved.amount - spent) * 100) / 100), unit: 'usd', source: 'manual' };
  }

  private async provider(id: ModelProvider): Promise<ProviderAccount> {
    const account: ProviderAccount = { id, configured: this.providers.configured(id), link: LINKS[id] };
    if (!account.configured) return account;
    try {
      if (id === 'vidlab') { const amount = number(record((await this.providers.json(id, '/balance')).data).available_usd); return amount === undefined ? account : { ...account, balance: { amount, unit: 'usd', source: 'api' } }; }
      if (id === 'magnific') { const data = record((await this.providers.json(id, '/v2/account')).data), plan = record(data.plan), amount = number(record(data.credits).available); return { ...account, ...(typeof plan.product_name === 'string' ? { plan: plan.product_name } : typeof plan.tier === 'string' ? { plan: plan.tier } : {}), ...(amount === undefined ? {} : { balance: { amount, unit: 'credits', source: 'api' } }) }; }
      if (id === 'openrouter') {
        // O saldo da conta só abre para chaves de administrador. As comuns informam o teto da própria chave.
        const credits = await this.providers.json(id, '/credits').then(result => record(result.data)).catch(error => { if (error instanceof HttpError && error.status === 403) return null; throw error; });
        const total = number(credits?.total_credits), used = number(credits?.total_usage);
        if (total !== undefined && used !== undefined) return { ...account, balance: { amount: Math.round((total - used) * 100) / 100, unit: 'usd', source: 'api' } };
        const key = record((await this.providers.json(id, '/key')).data), left = number(key.limit_remaining), balance = await this.typed(id);
        if (balance) return { ...account, balance };
        return left === undefined ? { ...account, note: 'Esta chave não mostra o saldo da conta. Digite o saldo em Configurações ou use uma chave de administrador.' } : { ...account, balance: { amount: Math.round(left * 100) / 100, unit: 'usd', source: 'api' }, note: 'Limite restante desta chave.' };
      }
      const balance = await this.typed(id);
      return balance ? { ...account, balance } : { ...account, note: 'O Higgsfield não informa o saldo pela API. Digite o seu em Configurações e eu desconto cada geração.' };
    } catch (error) { return { ...account, error: error instanceof HttpError ? error.message : 'Não consegui consultar o saldo agora.' }; }
  }

  async list(fresh = false): Promise<AccountList> {
    if (!this.cache || Date.now() - this.cache.at > (fresh ? 3_000 : 60_000)) this.cache = { at: Date.now(), list: Promise.all(PROVIDER_IDS.map(id => this.provider(id))) };
    const checkedAt = new Date(this.cache.at).toISOString(), [providers, assistants] = await Promise.all([this.cache.list, this.assistants.accounts(fresh)]);
    return { providers, assistants, checkedAt };
  }
  mcp() { return Promise.all(ASSISTANT_IDS.map(id => this.assistants.mcp(id))); }
  async setMcp(input: unknown) { const { id, on } = mcpRequest.parse(input); return this.assistants.setMcp(id, on); }
  async setup(input: unknown) { const { id, step } = setupRequest.parse(input); await this.assistants.setup(id, step); }
  forget() { this.cache = undefined; }
}
