import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../../components/Icon';
import { Modal } from '../../components/ui';
import { api } from '../../lib/api';
import { t } from '../../lib/i18n';
import { PROVIDER_IDS, PROVIDER_NAMES, type AssistantId, type ModelProvider } from '../../../shared/modelCatalog';
import type { Accounts, AssistantMcp } from '../../../shared/studio';
import { ProviderLogo } from '../../components/ProviderLogo';
import { Limits, assistantState, balanceText } from '../studio/Accounts';
import { BRANDS, SWATCHES, setTheme, useTheme, type Brand } from '../../lib/theme';

type Provider = ModelProvider;
export type SettingsTab = 'appearance' | 'providers' | 'mcp' | 'general' | 'folder';
interface State { providers: Record<Provider, { configured: boolean; source: string }> }
type Guide = { text: string; link?: { label: string; href: string } }[];
const PROVIDERS: Record<Provider, { use: string; placeholder: string; guide: Guide }> = {
  higgsfield: { use: 'Imagem, vídeo e cinema', placeholder: 'key ID:secret', guide: [
    { text: 'Entre no Console do Higgsfield. É a mesma empresa, mas outro painel.', link: { label: 'Abrir o Console', href: 'https://console.higgsfield.ai/' } },
    { text: 'Coloque crédito de API. Ele é separado do plano do site.' },
    { text: 'Crie uma API key e copie as duas partes: key ID e secret.' },
    { text: 'Cole aqui embaixo as duas juntas, com dois-pontos no meio: key ID:secret.' }] },
  magnific: { use: 'Imagem e vídeo, em créditos', placeholder: 'Cole sua API key', guide: [
    { text: 'Confira o plano: a chave precisa ser de Premium, Premium+, Pro, Business ou Enterprise. Chaves avulsas de desenvolvedor não funcionam aqui.' },
    { text: 'Abra API Keys na sua conta e gere uma chave.', link: { label: 'Abrir API Keys', href: 'https://www.magnific.com/user/organization/api-keys' } },
    { text: 'Copie e cole aqui embaixo. As gerações usam os créditos do seu plano.' }] },
  vidlab: { use: 'Imagem e vídeo, em dólar', placeholder: 'vidlab_sk_…', guide: [
    { text: 'Crie a conta ou entre. É grátis.', link: { label: 'Abrir o VidLab', href: 'https://vidlab.ai/sign-in?mode=up' } },
    { text: 'No menu Credits, coloque saldo. É pré-pago, em dólar.' },
    { text: 'No menu API keys, crie uma chave e copie. Ela começa com vidlab_sk_.' },
    { text: 'Cole aqui embaixo.' }] },
  openrouter: { use: 'Motion com IA e outros modelos', placeholder: 'sk-or-v1-…', guide: [
    { text: 'Crie a conta ou entre e coloque crédito, em dólar.', link: { label: 'Abrir Credits', href: 'https://openrouter.ai/settings/credits' } },
    { text: 'Crie uma chave e copie. Ela começa com sk-or-v1-.', link: { label: 'Abrir API Keys', href: 'https://openrouter.ai/settings/keys' } },
    { text: 'Cole aqui embaixo.' }] },
};

function Steps({ guide }: { guide: Guide }) { return <ol className="settings-steps">{guide.map(step => <li key={step.text}><span>{t(step.text)}</span>{step.link && <a className="button" href={step.link.href} target="_blank" rel="noopener noreferrer">{t(step.link.label)}<Icon name="arrow" size={13}/></a>}</li>)}</ol>; }
function Appearance() {
  const theme = useTheme(), accent = (color: string) => setTheme({ brand: theme.brand, accents: { ...theme.accents, [theme.brand]: color } });
  return <div className="form-stack"><div className="provider-options">{(Object.keys(BRANDS) as Brand[]).map(brand => <button key={brand} className={theme.brand === brand ? 'selected' : ''} aria-pressed={theme.brand === brand} onClick={() => setTheme({ brand, accents: theme.accents })}><i className="settings-dot" style={{ background: theme.accents[brand] }}/><strong>{BRANDS[brand].name}</strong><small>{t(brand === 'estudio' ? 'Padrão, só o nome' : 'Com logo e olho')}</small></button>)}</div>
    <div className="form-field"><span>{t('Cor de destaque')}</span><div className="settings-colors">{SWATCHES.map(color => <button key={color} aria-label={`${t('Cor')} ${color}`} aria-pressed={theme.accent.toUpperCase() === color} style={{ background: color }} onClick={() => accent(color)}/>)}<label className="settings-custom"><input type="color" aria-label={t('Escolher outra cor')} value={theme.accent} onChange={event => accent(event.target.value)}/>{theme.accent.toUpperCase()}</label></div></div>
    {theme.accent.toUpperCase() !== BRANDS[theme.brand].accent && <button className="button settings-reset" onClick={() => accent(BRANDS[theme.brand].accent)}>{t('Voltar à cor original')}</button>}</div>;
}
function Providers({ initial, onMessage }: { initial: Provider; onMessage: (text: string) => void }) {
  const [provider, setProvider] = useState(initial), [key, setKey] = useState(''), [state, setState] = useState<State | null>(null), [busy, setBusy] = useState(false), [accounts, setAccounts] = useState<Accounts | null>(null), [typed, setTyped] = useState(''), info = PROVIDERS[provider], account = accounts?.providers.find(item => item.id === provider);
  const configured = state?.providers[provider].configured, balance = account?.balance, manual = provider === 'higgsfield' || provider === 'openrouter' && (!balance || balance.source === 'manual');
  useEffect(() => { let alive = true; void api<Accounts>('/studio/accounts?fresh').then(result => alive && setAccounts(result)).catch(() => undefined); return () => { alive = false; }; }, [state]);
  const type = async () => { const amount = typed.trim() ? Number(typed.replace(/\./g, typed.includes(',') ? '' : '.').replace(',', '.')) : null; if (amount !== null && !(amount >= 0)) return onMessage(t('Digite um valor em dólares.')); try { setAccounts(await api<Accounts>('/studio/accounts/balance', { method: 'PUT', body: JSON.stringify({ provider, amount }) })); setTyped(''); onMessage(t('Saldo guardado. Desconto cada geração feita aqui.')); } catch (error) { onMessage(error instanceof Error ? error.message : t('Não foi possível salvar.')); } };
  useEffect(() => { api<State>('/settings').then(setState).catch(() => onMessage(t('Runtime local indisponível. Inicie com npm run dev.'))); }, [onMessage]);
  const save = async (clear = false) => {
    setBusy(true); onMessage('');
    try { setState(await api<State>('/settings', { method: 'POST', body: JSON.stringify({ provider, apiKey: key, clear }) })); setKey(''); onMessage(clear ? t('Chave salva removida deste dispositivo.') : t('Chave salva. Ela continuará ativa ao reabrir o Estúdio.')); }
    catch (error) { onMessage(error instanceof Error ? error.message : t('Não foi possível salvar.')); } finally { setBusy(false); }
  };
  return <form className="form-stack" onSubmit={event => { event.preventDefault(); if (key.trim()) void save(); }}>
    <div className="provider-options">{PROVIDER_IDS.map(id => <button type="button" className={provider === id ? 'selected' : ''} aria-pressed={provider === id} key={id} onClick={() => { setProvider(id); setKey(''); setTyped(''); onMessage(''); }}><ProviderLogo provider={id}/><strong>{PROVIDER_NAMES[id]}</strong><small>{t(PROVIDERS[id].use)}</small><small className={state?.providers[id].configured ? 'settings-on' : ''}>{state?.providers[id].configured ? balanceText(accounts?.providers.find(item => item.id === id)?.balance) || t('Configurado') : t('Não conectado')}</small></button>)}</div>
    {configured ? <details className="settings-more"><summary>{t('Trocar a chave: ver o passo a passo')}</summary><Steps guide={info.guide}/></details> : state && <Steps guide={info.guide}/>}
    <label>{t('Chave da API')}<input className="text-input" type="password" autoComplete="off" placeholder={t(info.placeholder)} value={key} onChange={event => setKey(event.target.value)}/></label>
    {configured && (account?.error || account?.note) && <p className="credential-help">{account.error ?? account.note}</p>}
    {configured && manual && <div className="settings-balance"><label>{t('Saldo atual em US$')}<input className="text-input" inputMode="decimal" placeholder={balance?.source === 'manual' ? balanceText(balance) : '25,00'} value={typed} onChange={event => setTyped(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void type(); } }}/></label><button type="button" className="button" onClick={() => void type()}>{t(typed.trim() || !balance ? 'Guardar saldo' : 'Apagar saldo')}</button><a href={account?.link} target="_blank" rel="noopener noreferrer">{t('Ver no painel')}<Icon name="arrow" size={13}/></a></div>}
    <div className="credential-note"><Icon name="lock" size={16}/><p>{t('A chave fica salva neste dispositivo e permanece ativa após reiniciar.')}</p></div>
    <div className="settings-actions">{state?.providers[provider].configured && <button type="button" className="button" onClick={() => void save(true)} disabled={busy}>{t('Desconectar')}</button>}<button className="button primary" disabled={busy || !key.trim()}>{busy ? t('Salvando…') : t('Conectar provedor')}</button></div></form>;
}
const PROGRAMS: Record<AssistantId, { install: string; login: string; page: string }> = {
  claude: { install: 'npm install -g @anthropic-ai/claude-code', login: 'claude auth login', page: 'https://code.claude.com/docs/en/setup' },
  gpt: { install: 'npm install -g @openai/codex', login: 'codex login', page: 'https://github.com/openai/codex' },
};
function Command({ text }: { text: string }) { const [copied, setCopied] = useState(false); return <button type="button" className="settings-command" title={t('Copiar')} onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}><code>{text}</code><Icon name={copied ? 'check' : 'copy'} size={14}/></button>; }
function Assistants() {
  const [accounts, setAccounts] = useState<Accounts | null>(null), [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState<AssistantId | null>(null), [error, setError] = useState('');
  // Depois do clique, confere sozinho até a etapa terminar na outra janela.
  useEffect(() => {
    if (!waiting) return; let tries = 0;
    const before = accounts?.assistants.find(item => item.id === waiting);
    const timer = setInterval(() => { if (++tries > 100) return setWaiting(null); void api<Accounts>('/studio/accounts?fresh').then(next => { const now = next.assistants.find(item => item.id === waiting); setAccounts(next); if (now?.installed !== before?.installed || now?.loggedIn !== before?.loggedIn) setWaiting(null); }).catch(() => undefined); }, 6000);
    return () => clearInterval(timer);
  }, [waiting]);
  const setup = async (id: AssistantId, step: 'instalar' | 'entrar') => { setError(''); setWaiting(null); try { await api('/studio/accounts/setup', { method: 'POST', body: JSON.stringify({ id, step }) }); setWaiting(id); } catch (cause) { setError(cause instanceof Error ? cause.message : t('Não foi possível abrir.')); } };
  const check = () => { setBusy(true); void api<Accounts>('/studio/accounts?fresh').then(setAccounts).catch(() => undefined).finally(() => setBusy(false)); };
  useEffect(check, []);
  return <><p>{t('O Estúdio usa o programa oficial em que você já entrou neste computador. Não vê sua senha e não guarda o login. Serve para criar motion, gastando o limite do seu plano.')}</p><div className="settings-assistants">{(['claude', 'gpt'] as const).map(id => { const account = accounts?.assistants.find(item => item.id === id), program = PROGRAMS[id]; return <div key={id}><header><ProviderLogo provider={id}/><strong>{id === 'claude' ? 'Claude' : 'GPT'}</strong><small className={account?.loggedIn ? 'settings-on' : ''}>{assistantState(account)}</small></header>
    {account?.loggedIn ? <Limits account={account}/> : account && <><ol className="settings-steps"><li className={account.installed ? 'done' : ''}><span>{t(account.installed ? 'Programa instalado.' : 'Instale o programa oficial. Abre uma janela do terminal; espere aparecer "Pronto".')}</span>{!account.installed && <button className="button primary" onClick={() => void setup(id, 'instalar')}>{t('Instalar')}</button>}</li><li><span>{t(id === 'claude' ? 'Entre com a sua conta Claude. Abre o navegador para você confirmar.' : 'Entre com a sua conta ChatGPT. Abre o navegador para você confirmar.')}</span><button className={`button ${account.installed ? 'primary' : ''}`} disabled={!account.installed} onClick={() => void setup(id, 'entrar')}>{t('Entrar')}</button></li></ol>
      {waiting === id && <small role="status">{t('Continue na janela que abriu. Esta tela atualiza sozinha.')}</small>}
      <details className="settings-more"><summary>{t('Fazer pelo terminal')}</summary>{!account.installed && <Command text={program.install}/>}<Command text={program.login}/><a href={program.page} target="_blank" rel="noopener noreferrer">{t('Ajuda para instalar')}<Icon name="arrow" size={12}/></a></details></>}</div>; })}</div>{error && <p className="inline-error" role="alert">{error}</p>}<button className="button" disabled={busy} onClick={check}>{busy ? t('Verificando…') : t('Verificar de novo')}</button></>;
}
/** Liga o Estúdio no Claude e no GPT: eles passam a operar o aplicativo pelas ferramentas do MCP. */
function Operators() {
  const [items, setItems] = useState<AssistantMcp[] | null>(null), [busy, setBusy] = useState<AssistantId | null>(null), [changed, setChanged] = useState<AssistantMcp | null>(null), [error, setError] = useState('');
  const fail = (cause: unknown) => setError(cause instanceof Error ? cause.message : t('Não foi possível concluir.'));
  useEffect(() => { let active = true; const load = () => void api<{ assistants: AssistantMcp[] }>('/studio/accounts/mcp').then(result => { if (active) setItems(result.assistants); }).catch(cause => { if (active) fail(cause); }); load(); window.addEventListener('focus', load); return () => { active = false; window.removeEventListener('focus', load); }; }, []);
  const change = async (id: AssistantId, on: boolean) => { setError(''); setChanged(null); setBusy(id); try { const next = await api<AssistantMcp>('/studio/accounts/mcp', { method: 'POST', body: JSON.stringify({ id, on }) }); setItems(list => list?.map(item => item.id === id ? next : item) ?? null); setChanged(next); } catch (cause) { fail(cause); } finally { setBusy(null); } };
  return <><h3>{t('Claude e GPT operando o Estúdio')}</h3><p>{t('Ative para pedir direto no Claude Code ou no Codex: criar projetos, montar Spaces, ver preços, gerar e organizar. Usa a sua conta, sem chave, e funciona com o Estúdio aberto.')}</p>
    <ul className="settings-operators">{(['claude', 'gpt'] as const).map(id => { const item = items?.find(value => value.id === id), on = item?.state === 'ligado', program = id === 'claude' ? 'Claude Code' : 'Codex';
      return <li key={id}><ProviderLogo provider={id}/><span><strong>{program}</strong><small className={on ? 'settings-on' : ''}>{!item ? error ? '—' : t('Verificando…') : item.error ? t(item.error) : !item.installed ? t('Instale o programa acima primeiro.') : on ? t('Ativado') : item.state === 'outro' ? t('Ativado para outra instalação do Estúdio') : t('Desativado')}</small></span>
        {item?.state === 'outro' && <button className="button" disabled={!!busy} onClick={() => void change(id, false)}>{t('Desativar')}</button>}
        <button className="button" disabled={!item?.installed || !!busy} aria-label={`${on ? t('Desativar') : item?.state === 'outro' ? t('Usar esta') : t('Ativar')} ${program}`} onClick={() => void change(id, !on)}>{busy === id ? t('Aguarde…') : on ? t('Desativar') : item?.state === 'outro' ? t('Usar esta') : t('Ativar')}</button></li>; })}</ul>
    {changed && <p className="settings-operators-note" role="status">{changed.state === 'ligado' ? t('Pronto. Feche e abra o {name}, e peça: "liste meus projetos do Estúdio".', { name: changed.id === 'claude' ? 'Claude Code' : 'Codex' }) : t('Desativado. Conversas que já estavam abertas só perdem o acesso quando você fechar o {name}.', { name: changed.id === 'claude' ? 'Claude Code' : 'Codex' })}</p>}
    {error && <p className="inline-error" role="alert">{t(error)}</p>}
    <p>{t('Gerar gasta crédito de verdade. O Estúdio orienta a IA a mostrar o preço e esperar o seu ok, mas confira antes de aprovar.')}</p></>;
}
function Connection() {
  const [config, setConfig] = useState(''), [copied, setCopied] = useState(false);
  useEffect(() => { api('/mcp/config').then(value => setConfig(JSON.stringify(value, null, 2))).catch(() => undefined); }, []);
  return <div className="mcp-content"><Assistants/><Operators/><details className="settings-more"><summary>{t('Conectar em outro programa')}</summary><p>{t('Cole esta configuração em qualquer programa que aceite MCP.')}</p><pre tabIndex={0} aria-label={t('Configuração MCP')}>{config}</pre><button className="button" disabled={!config} onClick={async () => { await navigator.clipboard.writeText(config); setCopied(true); }}><Icon name={copied ? 'check' : 'copy'} size={15}/>{copied ? t('Copiado') : t('Copiar configuração')}</button></details></div>;
}
/** `general` e `folder` só existem no Estúdio; o Space e o Motion usam as outras. */
export function Settings({ open, onClose, initialTab = 'providers', initialProvider = 'openrouter', general, folder }: { open: boolean; onClose: () => void; initialTab?: SettingsTab; initialProvider?: Provider; general?: ReactNode; folder?: ReactNode }) {
  const [tab, setTab] = useState<SettingsTab>(initialTab), [message, setMessage] = useState('');
  useEffect(() => { if (open) { setTab(initialTab); setMessage(''); } }, [open, initialTab]);
  const tabs: { id: SettingsTab; label: string; icon: IconName }[] = [{ id: 'appearance', label: t('Aparência'), icon: 'sliders' }, { id: 'providers', label: t('Chaves de IA'), icon: 'link' }, { id: 'mcp', label: t('Claude e GPT'), icon: 'mcp' }, ...(general ? [{ id: 'general' as const, label: t('Avisos e abas'), icon: 'bell' as const }] : []), ...(folder ? [{ id: 'folder' as const, label: t('Pasta'), icon: 'folder' as const }] : [])];
  return <Modal open={open} onOpenChange={next => !next && onClose()} title={t('Configurações')} wide><nav className="settings-tabs" aria-label={t('Configurações')}>{tabs.map(item => <button key={item.id} className={tab === item.id ? 'active' : ''} aria-current={tab === item.id ? 'page' : undefined} onClick={() => { setTab(item.id); setMessage(''); }}><Icon name={item.icon} size={16}/>{item.label}</button>)}</nav>
    {tab === 'appearance' ? <Appearance/> : tab === 'providers' ? <Providers initial={initialProvider} onMessage={setMessage}/> : tab === 'mcp' ? <Connection/> : tab === 'general' ? general : folder}
    {message && <p className="settings-message" role="status">{message}</p>}</Modal>;
}
