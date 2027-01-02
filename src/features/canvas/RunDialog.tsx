import { useEffect, useState } from 'react';
import type { CanvasNode, Project } from '../../../shared/project';
import type { Cost } from '../../../shared/studio';
import { PROVIDER_NAMES, modelDisplayName } from '../../../shared/modelCatalog';
import { useI18n } from '../../lib/i18n';
import { api } from '../../lib/api';
import { mediaOf, referencesOf } from '../../lib/useGeneration';
import { money } from '../studio/options';
import { promptOf } from '../../../shared/prompt';
import { Modal } from '../../components/ui';

type Price = { cost: Cost | null; error?: string } | null;
/** Vários blocos de uma vez gastam de uma vez: mostra o preço de cada um e só gera com o ok. */
export function RunDialog({ nodes, project, onClose, onRun }: { nodes: CanvasNode[]; project: Project; onClose: () => void; onRun: () => void }) {
  const { t } = useI18n(), [prices, setPrices] = useState<Record<string, Price>>({}), [first] = useState({ nodes, project });
  useEffect(() => {
    let active = true;
    for (const node of first.nodes) void mediaOf(first.project, node.id).then(films => api<{ cost: Cost | null }>('/studio/estimate', { method: 'POST', body: JSON.stringify({ provider: node.provider, kind: node.kind, model: node.model, prompt: promptOf(first.project, node), aspectRatio: node.aspectRatio, resolution: node.resolution, count: 1, references: referencesOf(first.project, node.id), ...films, ...(node.kind === 'video' && node.duration !== undefined ? { duration: node.duration } : {}), ...(node.kind === 'video' && node.generateAudio !== undefined ? { generateAudio: node.generateAudio } : {}) }) }))
      .catch((cause: unknown) => ({ cost: null, error: cause instanceof Error ? cause.message : undefined })).then(price => { if (active) setPrices(current => ({ ...current, [node.id]: price })); });
    return () => { active = false; };
  }, [first]);
  const text = (cost: Cost, times: number) => `${cost.estimated ? '≈ ' : ''}${money(cost, times)}`;
  const providers = [...new Set(nodes.map(node => node.provider))], done = nodes.every(node => prices[node.id]), unknown = nodes.filter(node => prices[node.id] && !prices[node.id]!.cost).length;
  // Créditos de provedores diferentes nunca se somam.
  const totals = providers.flatMap(provider => { const costs = nodes.filter(node => node.provider === provider).flatMap(node => { const cost = prices[node.id]?.cost; return cost ? [{ cost, times: node.count }] : []; }); if (!costs.length) return []; const add = (key: 'credits' | 'usd') => costs.every(item => item.cost[key] === undefined) ? {} : { [key]: costs.reduce((sum, item) => sum + (item.cost[key] ?? 0) * item.times, 0) }; return [{ provider, cost: { ...add('credits'), ...add('usd'), estimated: costs.some(item => item.cost.estimated) } as Cost }]; });
  return <Modal open onOpenChange={open => { if (!open) onClose(); }} title={t('Gerar {count} blocos?', { count: nodes.length })} description={t('Cada bloco é cobrado pelo provedor dele.')}>
    <ul className="run-list">{nodes.map(node => { const price = prices[node.id]; return <li key={node.id}><span><strong>{node.title}</strong><small>{PROVIDER_NAMES[node.provider]} · {modelDisplayName(node.model)}{node.count > 1 ? ` · ${node.count}×` : ''}</small>{price?.error && <small>{t(price.error)}</small>}</span><em>{!price ? t('calculando…') : price.cost ? text(price.cost, node.count) : t('sem preço antes')}</em></li>; })}</ul>
    {totals.map(({ provider, cost }) => <p className="run-total" key={provider}><span>{t('Total')} · {PROVIDER_NAMES[provider]}</span><strong>{text(cost, 1)}</strong></p>)}
    {done && unknown > 0 && <p className="run-warning">{t('{count} sem preço: o total real vai ser maior.', { count: unknown })}</p>}
    <div className="dialog-actions"><button className="button" onClick={onClose}>{t('Cancelar')}</button><button className="button primary" disabled={!done} onClick={onRun}>{done ? t('Gerar {count} blocos', { count: nodes.length }) : t('calculando…')}</button></div>
  </Modal>;
}
