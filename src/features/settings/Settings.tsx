import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../../components/Icon';
import { Modal } from '../../components/ui';
import { api } from '../../lib/api';
import { t } from '../../lib/i18n';
import { BRANDS, SWATCHES, setTheme, useTheme, type Brand } from '../../lib/theme';

type Provider = 'openrouter' | 'higgsfield';
export type SettingsTab = 'appearance' | 'providers' | 'mcp' | 'general' | 'folder';
interface State { providers: Record<Provider, { configured: boolean; source: string }> }
const PROVIDERS: Record<Provider, { name: string; logo: string; use: string; keys: string; placeholder: string }> = {
  higgsfield: { name: 'Higgsfield', logo: '/assets/providers/higgsfield.svg', use: 'Imagem, vídeo e cinema', keys: 'https://console.higgsfield.ai/', placeholder: 'Cole sua API key completa' },
  openrouter: { name: 'OpenRouter', logo: '/assets/openrouter.svg', use: 'Motion com IA e outros modelos', keys: 'https://openrouter.ai/settings/keys', placeholder: 'sk-or-v1-…' },
};

function Appearance() {
  const theme = useTheme(), accent = (color: string) => setTheme({ brand: theme.brand, accents: { ...theme.accents, [theme.brand]: color } });
  return <div className="form-stack"><div className="provider-options">{(Object.keys(BRANDS) as Brand[]).map(brand => <button key={brand} className={theme.brand === brand ? 'selected' : ''} aria-pressed={theme.brand === brand} onClick={() => setTheme({ brand, accents: theme.accents })}><i className="settings-dot" style={{ background: theme.accents[brand] }}/><strong>{BRANDS[brand].name}</strong><small>{t(brand === 'estudio' ? 'Padrão, só o nome' : 'Com logo e olho')}</small></button>)}</div>
    <div className="form-field"><span>{t('Cor de destaque')}</span><div className="settings-colors">{SWATCHES.map(color => <button key={color} aria-label={`${t('Cor')} ${color}`} aria-pressed={theme.accent.toUpperCase() === color} style={{ background: color }} onClick={() => accent(color)}/>)}<label className="settings-custom"><input type="color" aria-label={t('Escolher outra cor')} value={theme.accent} onChange={event => accent(event.target.value)}/>{theme.accent.toUpperCase()}</label></div></div>
    {theme.accent.toUpperCase() !== BRANDS[theme.brand].accent && <button className="button settings-reset" onClick={() => accent(BRANDS[theme.brand].accent)}>{t('Voltar à cor original')}</button>}</div>;
}
function Providers({ initial, onMessage }: { initial: Provider; onMessage: (text: string) => void }) {
  const [provider, setProvider] = useState(initial), [key, setKey] = useState(''), [state, setState] = useState<State | null>(null), [busy, setBusy] = useState(false), info = PROVIDERS[provider];
  useEffect(() => { api<State>('/settings').then(setState).catch(() => onMessage(t('Runtime local indisponível. Inicie com npm run dev.'))); }, [onMessage]);
  const save = async (clear = false) => {
    setBusy(true); onMessage('');
    try { setState(await api<State>('/settings', { method: 'POST', body: JSON.stringify({ provider, apiKey: key, clear }) })); setKey(''); onMessage(clear ? t('Chave salva removida deste dispositivo.') : t('Chave salva. Ela continuará ativa ao reabrir o Estúdio.')); }
    catch (error) { onMessage(error instanceof Error ? error.message : t('Não foi possível salvar.')); } finally { setBusy(false); }
  };
  return <form className="form-stack" onSubmit={event => { event.preventDefault(); if (key.trim()) void save(); }}>
    <div className="provider-options">{(Object.keys(PROVIDERS) as Provider[]).map(id => <button type="button" className={provider === id ? 'selected' : ''} aria-pressed={provider === id} key={id} onClick={() => { setProvider(id); setKey(''); onMessage(''); }}><img src={PROVIDERS[id].logo} alt=""/><strong>{PROVIDERS[id].name}</strong><small>{t(PROVIDERS[id].use)}</small><small className={state?.providers[id].configured ? 'settings-on' : ''}>{state?.providers[id].configured ? t('Configurado') : t('Não conectado')}</small></button>)}</div>
    <label>{t('Chave da API')}<input className="text-input" type="password" autoComplete="off" placeholder={t(info.placeholder)} value={key} onChange={event => setKey(event.target.value)}/></label>
    <div className="credential-note"><Icon name="lock" size={16}/><p>{t('A chave fica salva neste dispositivo e permanece ativa após reiniciar.')}</p></div>
    <div className="settings-actions"><a href={info.keys} target="_blank" rel="noopener noreferrer">{t('Obter uma chave')}<Icon name="arrow" size={13}/></a>{state?.providers[provider].configured && <button type="button" className="button" onClick={() => void save(true)} disabled={busy}>{t('Desconectar')}</button>}<button className="button primary" disabled={busy || !key.trim()}>{busy ? t('Salvando…') : t('Conectar provedor')}</button></div></form>;
}
function Connection() {
  const [config, setConfig] = useState(''), [copied, setCopied] = useState(false);
  useEffect(() => { api('/mcp/config').then(value => setConfig(JSON.stringify(value, null, 2))).catch(() => undefined); }, []);
  return <div className="mcp-content"><p>{t('O Claude opera o Estúdio com a sua própria conta: cria projetos, estima, gera e organiza. Não precisa de chave.')}</p><p>{t('No Claude Code, abra a pasta do programa: já vem conectado. Em outro aplicativo, cole a configuração abaixo.')}</p><pre tabIndex={0} aria-label={t('Configuração MCP')}>{config}</pre><button className="button" disabled={!config} onClick={async () => { await navigator.clipboard.writeText(config); setCopied(true); }}><Icon name={copied ? 'check' : 'copy'} size={15}/>{copied ? t('Copiado') : t('Copiar configuração')}</button></div>;
}
/** `general` e `folder` só existem no Estúdio; o Space e o Motion usam as outras. */
export function Settings({ open, onClose, initialTab = 'providers', initialProvider = 'openrouter', general, folder }: { open: boolean; onClose: () => void; initialTab?: SettingsTab; initialProvider?: Provider; general?: ReactNode; folder?: ReactNode }) {
  const [tab, setTab] = useState<SettingsTab>(initialTab), [message, setMessage] = useState('');
  useEffect(() => { if (open) { setTab(initialTab); setMessage(''); } }, [open, initialTab]);
  const tabs: { id: SettingsTab; label: string; icon: IconName }[] = [{ id: 'appearance', label: t('Aparência'), icon: 'sliders' }, { id: 'providers', label: t('Chaves de IA'), icon: 'link' }, { id: 'mcp', label: 'Claude', icon: 'mcp' }, ...(general ? [{ id: 'general' as const, label: t('Avisos e abas'), icon: 'bell' as const }] : []), ...(folder ? [{ id: 'folder' as const, label: t('Pasta'), icon: 'folder' as const }] : [])];
  return <Modal open={open} onOpenChange={next => !next && onClose()} title={t('Configurações')} wide><nav className="settings-tabs" aria-label={t('Configurações')}>{tabs.map(item => <button key={item.id} className={tab === item.id ? 'active' : ''} aria-current={tab === item.id ? 'page' : undefined} onClick={() => { setTab(item.id); setMessage(''); }}><Icon name={item.icon} size={16}/>{item.label}</button>)}</nav>
    {tab === 'appearance' ? <Appearance/> : tab === 'providers' ? <Providers initial={initialProvider} onMessage={setMessage}/> : tab === 'mcp' ? <Connection/> : tab === 'general' ? general : folder}
    {message && <p className="settings-message" role="status">{message}</p>}</Modal>;
}
