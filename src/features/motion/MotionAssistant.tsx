import { useI18n } from '../../lib/i18n';
import { useEffect, useState } from 'react';
import type { Project } from '../../../shared/project';
import type { MotionScene } from '../../../shared/motion';
import type { Accounts } from '../../../shared/studio';
import type { AssistantId } from '../../../shared/modelCatalog';
import { Modal, Select, Tooltip } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { api } from '../../lib/api';
import { Limits, assistantState, balanceText } from '../studio/Accounts';

// `claude` e `gpt` usam o plano da pessoa, pelo programa oficial instalado no computador. O resto gasta a chave OpenRouter.
const PLAN = [{ value: 'claude/padrao', label: 'Claude (seu plano)' }, { value: 'claude/opus', label: 'Claude Opus (seu plano)' }, { value: 'claude/sonnet', label: 'Claude Sonnet (seu plano)' }, { value: 'gpt/padrao', label: 'GPT (seu plano)' }];
const OPENROUTER = [{ value: 'anthropic/claude-opus-5.5', label: 'Claude Opus 5.5 (OpenRouter)' }, { value: 'openai/gpt-6-astra', label: 'GPT-6 Astra (OpenRouter)' }, { value: 'openai/gpt-6-astra-pro', label: 'GPT-6 Astra Pro (OpenRouter)' }];
const KEY = 'estudio-motion-modelo';
const assistantOf = (model: string): AssistantId | undefined => { const maker = model.split('/')[0]; return maker === 'claude' || maker === 'gpt' ? maker : undefined; };
type Job = { id: string; status: string; error?: string };
export function MotionAssistant({ open, onClose, project, onScene, onConnect }: { open: boolean; onClose: () => void; project: Project; onScene: (scene: MotionScene) => void; onConnect: (tab: 'providers' | 'mcp') => void }) {
  const { t } = useI18n();
  const [hosted, setHosted] = useState(OPENROUTER), [accounts, setAccounts] = useState<Accounts | null>(null);
  const [prompt, setPrompt] = useState(''), [model, setModel] = useState(() => localStorage.getItem(KEY) ?? ''), [job, setJob] = useState<Job | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const finished = job?.status;
  useEffect(() => {
    if (!open) return; let active = true;
    void api<{ models: { id: string }[] }>('/models?provider=openrouter&kind=motion').then(catalog => { const available = OPENROUTER.filter(item => catalog.models.some(entry => entry.id === item.value)); if (active && available.length) setHosted(available); }).catch(() => undefined);
    void api<Accounts>('/studio/accounts?fresh').then(result => {
      if (!active) return; setAccounts(result);
      // Primeira vez: começa pelo que já está conectado.
      const ready = result.assistants.find(account => account.loggedIn)?.id;
      setModel(current => current || (ready ? `${ready}/padrao` : result.providers.find(account => account.id === 'openrouter')?.configured ? OPENROUTER[0].value : PLAN[0].value));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [open, finished]);
  useEffect(() => {
    if (!job || !['queued', 'running'].includes(job.status)) return;
    const timer = setTimeout(async () => { try { const next = await api<Job>(`/jobs/${job.id}`); setJob(next); if (next.status === 'complete') { const updated = await api<Project>(`/projects/${project.id}`); onScene(updated.motion); } if (next.status === 'error') setError(next.error || t('A geração não foi concluída.')); } catch (cause) { setError(cause instanceof Error ? cause.message : t('Runtime indisponível.')); } }, 1800);
    return () => clearTimeout(timer);
  }, [job, project.id, onScene]);
  const value = model || PLAN[0].value, id = assistantOf(value), account = accounts?.assistants.find(item => item.id === id), wallet = accounts?.providers.find(item => item.id === 'openrouter'), connected = !accounts || (id ? account?.loggedIn : wallet?.configured);
  const generate = async () => {
    if (!connected) return onConnect(id ? 'mcp' : 'providers');
    setBusy(true); setError('');
    try { setJob(await api<Job>('/generate', { method: 'POST', body: JSON.stringify({ provider: 'openrouter', ...(id ? { assistant: id, model: value.split('/')[1] } : { model: value }), kind: 'motion', prompt, projectId: project.id }) })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : t('Não foi possível iniciar.')); } finally { setBusy(false); }
  };
  const pending = busy || !!job && ['queued', 'running'].includes(job.status), label = pending ? t('Compondo sua cena…') : !connected ? t(id ? 'Conectar Claude e GPT' : 'Conectar chave') : t('Criar cena com IA');
  return <Modal open={open} onOpenChange={next => !next && onClose()} title={t('Gerar motion')}><div className="form-stack">
    <label>Prompt<textarea className="text-input" rows={5} placeholder={t('Uma abertura de 6 segundos. Tipografia grande, entradas suaves e uma transição final elegante…')} value={prompt} onChange={event => setPrompt(event.target.value)}/></label>
    <label>{t('Quem escreve')}<fieldset className="motion-model-select" disabled={pending}><Select label={t('Quem escreve')} value={value} options={[...PLAN, ...hosted]} onChange={next => { setModel(next); try { localStorage.setItem(KEY, next); } catch { /* Vale só nesta janela. */ } }}/></fieldset></label>
    {accounts && <div className="motion-account">{id ? account?.loggedIn ? <Limits account={account}/> : <small>{assistantState(account)}</small> : <small>{wallet?.configured ? `${t('Gasta a sua chave OpenRouter.')} ${balanceText(wallet.balance)}` : t('OpenRouter sem chave.')}</small>}</div>}
    <div className="credential-note"><Icon name="motion" size={17}/><p>{t('Substitui a cena atual. Você pode desfazer.')}</p></div>
    {error && <p className="inline-error" role="alert">{error}</p>}{job?.status === 'complete' && <p className="settings-message">{t('Cena criada. Ela já está aberta no editor.')}</p>}
    <button className="button primary" onClick={() => void generate()} disabled={pending || connected && !prompt.trim()}><Icon name={pending ? 'clock' : 'motion'} size={16}/>{label}</button>
    {pending && job && <button className="button" onClick={async () => setJob(await api(`/jobs/${job.id}`, { method: 'DELETE' }))}>{t('Cancelar geração')}</button>}
    <Tooltip content={t('Usar Claude ou Codex via MCP')}><button className="button" onClick={() => onConnect('mcp')}><Icon name="terminal" size={16}/>{t('Usar Claude ou Codex via MCP')}</button></Tooltip></div></Modal>;
}
