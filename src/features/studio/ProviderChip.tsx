import { useEffect, useState } from 'react';
import { PROVIDER_IDS, PROVIDER_NAMES, type CatalogModel, type ModelProvider } from '../../../shared/modelCatalog';
import type { Accounts, Cost } from '../../../shared/studio';
import { Icon } from '../../components/Icon';
import { ProviderLogo } from '../../components/ProviderLogo';
import { balanceText } from './Accounts';
import { Popover } from './Popover';
import { money } from './options';
import { message, studio } from './studioApi';

/** VidLab e OpenRouter publicam o preço; os outros só respondem com a chave. */
export const pricesWithoutKey = (provider: ModelProvider) => provider === 'vidlab' || provider === 'openrouter';
export interface Route { model: CatalogModel; same: boolean; request: object }

function Row({ provider, route, takes, accounts, configured, active, onPick }: { provider: ModelProvider; route?: Route; takes: number; accounts: Accounts | null; configured: boolean; active: boolean; onPick: () => void }) {
  const [price, setPrice] = useState<{ cost: Cost | null; error?: string } | null>(null), able = !!route && (configured || pricesWithoutKey(provider)), body = JSON.stringify(route?.request ?? null);
  useEffect(() => { if (!able) return; let alive = true; void studio<{ cost: Cost | null }>('/estimate', 'POST', JSON.parse(body)).then(result => alive && setPrice(result)).catch(error => alive && setPrice({ cost: null, error: message(error) })); return () => { alive = false; }; }, [able, body]);
  const account = accounts?.providers.find(item => item.id === provider);
  return <button className={`st-route ${active ? 'on' : ''}`} aria-pressed={active} disabled={!route} onClick={onPick}><ProviderLogo provider={provider}/><span><strong>{PROVIDER_NAMES[provider]}</strong><small>{!route ? 'Sem modelo para isto' : route.same ? configured ? balanceText(account?.balance) || 'Saldo não informado' : 'Sem chave' : `Usa ${route.model.canonicalId ?? route.model.name}${configured ? '' : ' · sem chave'}`}</small></span><em title={price?.error}>{!able ? '' : !price ? '…' : price.cost ? `${price.cost.estimated ? '≈ ' : ''}${money(price.cost, takes)}` : 'sem preço antes'}</em>{active && <Icon name="check" size={14}/>}</button>;
}

/** Diz qual conta paga a próxima geração e quanto há nela. Um clique compara e troca. */
export function ProviderChip({ provider, accounts, configured, routes, takes, short, onPick }: { provider: ModelProvider; accounts: Accounts | null; configured: Record<ModelProvider, boolean>; routes: () => Partial<Record<ModelProvider, Route>>; takes: number; short: boolean; onPick: (provider: ModelProvider, route: Route) => void }) {
  const account = accounts?.providers.find(item => item.id === provider), balance = balanceText(account?.balance);
  return <Popover label={`Provedor: ${PROVIDER_NAMES[provider]}`} className={`st-chip st-provider ${short ? 'short' : ''}`} width={380} trigger={<><ProviderLogo provider={provider}/>{PROVIDER_NAMES[provider]}<b>{!configured[provider] ? 'sem chave' : balance || (account?.error ? 'saldo indisponível' : 'saldo não informado')}</b><Icon name="chevron-down" size={11}/></>}>
    {close => <Routes routes={routes()} {...{ provider, accounts, configured, takes }} onPick={(id, route) => { onPick(id, route); close(); }}/>}
  </Popover>;
}
function Routes({ routes, provider, accounts, configured, takes, onPick }: { routes: Partial<Record<ModelProvider, Route>>; provider: ModelProvider; accounts: Accounts | null; configured: Record<ModelProvider, boolean>; takes: number; onPick: (provider: ModelProvider, route: Route) => void }) {
  return <><h3>Gerar por</h3>{PROVIDER_IDS.map(id => <Row key={id} provider={id} route={routes[id]} takes={takes} accounts={accounts} configured={configured[id]} active={id === provider} onPick={() => routes[id] && onPick(id, routes[id])}/>)}</>;
}
