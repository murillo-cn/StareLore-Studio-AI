import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ASSISTANT_NAMES, PROVIDER_NAMES, type AssistantId, type ModelProvider } from '../../../shared/modelCatalog';
import type { Accounts, AssistantAccount, Balance, ProviderAccount } from '../../../shared/studio';
import { Icon } from '../../components/Icon';
import { ProviderLogo } from '../../components/ProviderLogo';

const format = (value: number, digits: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const balanceText = (balance?: Balance) => !balance ? '' : balance.unit === 'usd' ? `US$ ${format(balance.amount, 2)}` : `${format(Math.floor(balance.amount), 0)} créditos`;
export function resetText(at?: string) {
  const date = at ? new Date(at) : null; if (!date || Number.isNaN(date.getTime())) return '';
  const hour = date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `renova ${date.toDateString() === new Date().toDateString() ? 'às' : `${date.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })},`} ${hour}`;
}
export function Limits({ account }: { account: AssistantAccount }) {
  if (!account.limits.length) return <small>{account.error ?? 'O programa não informou os limites do plano.'}</small>;
  return <>{account.limits.map(limit => { const used = Math.min(100, Math.max(0, Math.round(limit.used))); return <div key={limit.label} className={`st-limit ${used >= 80 ? 'high' : ''}`}><span>{limit.label}</span><strong>{used}% usado</strong><i role="meter" aria-label={`${ASSISTANT_NAMES[account.id]}, ${limit.label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used}><b style={{ width: `${used}%` }}/></i><small>{resetText(limit.resetsAt)}</small></div>; })}</>;
}
export const assistantState = (account?: AssistantAccount) => !account ? 'Verificando…' : account.loggedIn ? account.plan ? `Plano ${account.plan}` : 'Conectado' : account.error ?? (account.installed ? 'Falta entrar na conta' : 'Não instalado');

function Provider({ account, active }: { account: ProviderAccount; active: boolean }) {
  return <div className={`st-account ${active ? 'on' : ''}`}><ProviderLogo provider={account.id}/><div><span>{PROVIDER_NAMES[account.id]}{active && <em>em uso</em>}</span>{account.configured && (account.error || account.note || account.balance?.source === 'manual') && <small className={account.error ? 'bad' : ''}>{account.error ?? account.note ?? 'Saldo digitado, menos o gasto daqui.'}</small>}</div><strong className={account.configured ? '' : 'off'}>{!account.configured ? 'Sem chave' : balanceText(account.balance) || '—'}</strong></div>;
}

/** Painel que abre ao passar o mouse. Um clique (ou o teclado) o mantém aberto. */
export function AccountsButton({ accounts, using, onOpen, onKeys, onAssistants }: { accounts: Accounts | null; using: ModelProvider; onOpen: () => void; onKeys: () => void; onAssistants: () => void }) {
  const [at, setAt] = useState<{ top: number; right: number } | null>(null), [fixed, setFixed] = useState(false), button = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), timer = useRef(0);
  const show = () => { const box = button.current!.getBoundingClientRect(); setAt({ top: box.bottom + 6, right: Math.max(8, innerWidth - box.right) }); if (!at) onOpen(); };
  const later = (work: () => void, delay: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(work, delay); };
  const hide = () => { clearTimeout(timer.current); setAt(null); setFixed(false); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!at) return;
    const outside = (event: PointerEvent) => { const target = event.target as Node; if (!panel.current?.contains(target) && !button.current?.contains(target)) hide(); };
    const press = (event: KeyboardEvent) => { if (event.key === 'Escape') { hide(); button.current?.focus(); } };
    document.addEventListener('pointerdown', outside, true); window.addEventListener('keydown', press); window.addEventListener('resize', hide);
    return () => { document.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', press); window.removeEventListener('resize', hide); };
  }, [at]);
  const enter = (event: React.PointerEvent) => { if (event.pointerType === 'mouse') later(show, 120); }, leave = (event: React.PointerEvent) => { if (event.pointerType === 'mouse' && !fixed) later(hide, 260); };
  return <><button ref={button} type="button" className="icon-button" aria-label="Saldos e limites" aria-haspopup="dialog" aria-expanded={!!at} onPointerEnter={enter} onPointerLeave={leave} onClick={() => { clearTimeout(timer.current); if (fixed) return hide(); show(); setFixed(true); }}><Icon name="wallet"/></button>
    {at && createPortal(<div ref={panel} className="st-pop st-accounts" role="group" aria-label="Saldos e limites" style={{ ...at, width: Math.min(340, innerWidth - 16), maxHeight: innerHeight - at.top - 10 }} onPointerEnter={() => clearTimeout(timer.current)} onPointerLeave={leave}>
      <h3>Saldo para gerar</h3>{accounts ? accounts.providers.map(account => <Provider key={account.id} account={account} active={account.id === using}/>) : <small>Consultando…</small>}
      <button className="st-link" onClick={() => { hide(); onKeys(); }}>Chaves e saldos</button>
      <h3>Limites do plano</h3>{accounts?.assistants.map(account => <div key={account.id} className="st-assistant"><div className="st-account"><ProviderLogo provider={account.id}/><div><span>{ASSISTANT_NAMES[account.id]}</span></div><strong className="off">{assistantState(account)}</strong></div>{account.loggedIn && <Limits account={account}/>}</div>)}
      {accounts?.assistants.some(account => !account.loggedIn) && <button className="st-link" onClick={() => { hide(); onAssistants(); }}>Conectar Claude e GPT</button>}
    </div>, document.body)}</>;
}
export type { AssistantId };
