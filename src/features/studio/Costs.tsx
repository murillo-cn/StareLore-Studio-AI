import { useEffect, useState } from 'react';
import { downloadFile } from '../../lib/api';
import { PROVIDER_IDS, PROVIDER_NAMES, modelDisplayName, type ModelProvider } from '../../../shared/modelCatalog';
import { useStudio } from './context';
import { money } from './options';
import { message, studio } from './studioApi';

export interface CostRow { id: string; projectId: string; project: string; client: string; title: string; version: number; model: string; provider: ModelProvider; kind: string; createdAt: string; outputs: number; credits?: number; usd?: number; estimated: boolean; spaceId?: string; nodeId?: string; file?: string }
type Row = CostRow;
// Crédito de um provedor não vale o mesmo que o de outro: nunca somo os dois.
export const total = (rows: Row[], share = 1) => {
  const usd = rows.reduce((sum, row) => sum + (row.usd ?? 0), 0) / share, credits = rows.reduce((sum, row) => sum + (row.credits ?? 0), 0) / share;
  const parts = PROVIDER_IDS.map(id => ({ id, credits: rows.reduce((sum, row) => sum + (row.provider === id ? row.credits ?? 0 : 0), 0) / share })).filter(item => item.credits);
  return { usd, credits, text: [...parts.map(item => `${money({ credits: item.credits })} ${PROVIDER_NAMES[item.id]}`), money({ usd })].filter(Boolean).join(' · ') };
};
function Group({ title, rows, by }: { title: string; rows: Row[]; by: (row: Row) => string }) {
  const groups = new Map<string, Row[]>(); for (const row of rows) groups.set(by(row), [...groups.get(by(row)) ?? [], row]);
  return <section><h2>{title}</h2><table><thead><tr><th>Nome</th><th>Takes</th><th>Gasto</th></tr></thead><tbody>{[...groups].map(([name, items]) => ({ name, items, sum: total(items) })).sort((a, b) => b.sum.usd - a.sum.usd || b.sum.credits - a.sum.credits).map(group => <tr key={group.name}><td>{group.name}</td><td>{group.items.length}</td><td>{group.sum.text || '—'}</td></tr>)}</tbody></table></section>;
}
export function Costs({ projectId }: { projectId?: string }) {
  const { data } = useStudio(), [rows, setRows] = useState<Row[] | null>(null), [error, setError] = useState(''), [days, setDays] = useState(0);
  useEffect(() => { void studio<{ rows: Row[] }>('/costs').then(result => setRows(result.rows)).catch(cause => setError(message(cause))); }, []);
  if (error) return <p className="inline-error">{error}</p>;
  if (!rows) return <p className="muted st-note">Somando…</p>;
  const shown = rows.filter(row => (!projectId || row.projectId === projectId) && (!days || Date.now() - Date.parse(row.createdAt) < days * 86400000)), sum = total(shown);
  const spaces = new Map(data.projects.flatMap(project => project.spaces.map(space => [space.id, projectId ? space.name : `${project.name} › ${space.name}`]))), inSpaces = shown.filter(row => row.spaceId);
  const cell = (value: unknown) => { const text = String(value ?? ''); return `"${(/^[=+\-@\t]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`; };
  const csv = () => downloadFile('gastos.csv', '\ufeff' + [['data', 'cliente', 'projeto', 'cena', 'versao', 'provedor', 'modelo', 'creditos', 'usd', 'estimado'], ...shown.map(row => [row.createdAt, row.client, row.project, row.title, row.version, PROVIDER_NAMES[row.provider], row.model, row.credits, row.usd, row.estimated ? 'sim' : 'nao'])].map(line => line.map(cell).join(';')).join('\r\n'), 'text/csv');
  return <div className="st-costs"><div className="st-total"><div><span>Total gasto</span><strong className="brand-title">{sum.text || 'Nada ainda'}</strong><span>{shown.length} takes com preço{shown.length ? ` · média ${total(shown, shown.length).text} por take` : ''}</span></div>
    <div className="st-filters">{[[0, 'Sempre'], [30, '30 dias'], [7, '7 dias']].map(([value, label]) => <button key={label} className={days === value ? 'on' : ''} aria-pressed={days === value} onClick={() => setDays(Number(value))}>{label}</button>)}<button onClick={csv} disabled={!shown.length}>Baixar CSV</button></div></div>
    <p className="muted st-note">VidLab e OpenRouter: valor cobrado, informado por eles no fim. Higgsfield e Magnific: preço que a própria API deu no envio. A cobrança oficial é a do painel de cada um.</p>
    {shown.length > 0 && <div className="st-cost-grid">{projectId ? <Group title="Por cena" rows={shown} by={row => row.title}/> : <><Group title="Por cliente" rows={shown} by={row => row.client}/><Group title="Por projeto" rows={shown} by={row => `${row.client} › ${row.project}`}/></>}{inSpaces.length > 0 && <Group title="Por Space" rows={inSpaces} by={row => spaces.get(row.spaceId!) ?? 'Space removido'}/>}<Group title="Por provedor" rows={shown} by={row => PROVIDER_NAMES[row.provider]}/><Group title="Por modelo" rows={shown} by={row => modelDisplayName(row.model)}/></div>}</div>;
}
