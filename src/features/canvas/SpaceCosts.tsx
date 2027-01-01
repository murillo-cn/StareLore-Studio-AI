import { useEffect, useState } from 'react';
import type { Project } from '../../../shared/project';
import { modelDisplayName, PROVIDER_NAMES } from '../../../shared/modelCatalog';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { IconButton } from '../../components/ui';
import { total, type CostRow } from '../studio/Costs';
import { money } from '../studio/options';
import './space-costs.css';

/** Um valor por linha: crédito e dólar não se misturam nem quebram no meio. */
const lines = (text: string) => text.split(' · ').map(part => <span key={part}>{part}</span>);
/** O que já foi gasto neste Space, do mais novo ao mais antigo. Clicar leva até o bloco. */
export function SpaceCosts({ project, onClose, onShow }: { project: Project; onClose: () => void; onShow: (nodeId: string) => void }) {
  const { t, locale } = useI18n(), [rows, setRows] = useState<CostRow[] | null>(null), [error, setError] = useState(''), stamp = project.nodes.map(node => node.generationStatus ?? '').join();
  useEffect(() => {
    let active = true; const load = () => void api<{ rows: CostRow[] }>(`/studio/costs?space=${encodeURIComponent(project.id)}`).then(result => { if (active) { setRows(result.rows); setError(''); } }).catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : String(cause)); });
    load(); const timer = setInterval(load, 10000); return () => { active = false; clearInterval(timer); };
  }, [project.id, stamp]);
  const nodes = new Set(project.nodes.map(node => node.id));
  return <aside className="node-inspector space-costs" aria-label={t('Gastos deste Space')}>
    <div className="inspector-heading"><span>{t('Gastos deste Space')}</span><IconButton icon="close" label={t('Fechar gastos')} onClick={onClose}/></div>
    <div className="space-costs-total"><strong>{rows ? lines(total(rows).text || t('Nada ainda')) : '…'}</strong>{!!rows?.length && <span>{t('{count} gerações', { count: rows.length })}</span>}</div>
    {error && <p className="inline-error" role="alert">{t(error)}</p>}
    <ul>{rows?.map(row => <li key={row.id}><button disabled={!row.nodeId || !nodes.has(row.nodeId)} title={row.nodeId && nodes.has(row.nodeId) ? t('Ir até o bloco') : t('O bloco não está mais no Space')} onClick={() => onShow(row.nodeId!)}>
      <i>{row.file && (row.kind === 'video' ? <video src={`${row.file}#t=0.1`} muted preload="metadata"/> : <img src={row.file} alt="" loading="lazy" onError={event => { event.currentTarget.hidden = true; }}/>)}</i>
      <span><strong>{row.title}</strong><small>{modelDisplayName(row.model)} · {PROVIDER_NAMES[row.provider]}</small><small>{new Date(row.createdAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}</small></span><em>{lines(`${row.estimated ? '≈ ' : ''}${money(row) || '—'}`)}</em></button></li>)}</ul>
    {rows?.length === 0 && <p className="space-costs-empty">{t('O que você gerar aqui aparece nesta lista, com o valor.')}</p>}
  </aside>;
}
