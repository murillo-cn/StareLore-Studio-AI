import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ReviewStatus, SpacePage } from '../../../shared/project';
import { useI18n } from '../../lib/i18n';
import { Icon } from '../../components/Icon';
import { Menu, Tooltip, type MenuItem } from '../../components/ui';
import { statusIcons, statusLabels } from './status';
import type { Align, Arrange } from './arrange';

const arranges: [Arrange, string][] = [['grid', 'Grade'], ['masonry', 'Mosaico'], ['flow', 'Fluxo, seguindo as ligações'], ['column', 'Coluna'], ['row', 'Linha']];
const aligns: [Align, string][] = [['left', 'Alinhar à esquerda'], ['center', 'Centralizar na horizontal'], ['right', 'Alinhar à direita'], ['top', 'Alinhar ao topo'], ['middle', 'Centralizar na vertical'], ['bottom', 'Alinhar à base']];
/** Desenhos próprios: blocos e a linha em que eles encostam. */
const shapes: Record<Arrange | Align, string> = {
  grid: 'M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4zM15 15h5v5h-5z', masonry: 'M4 4h7v10H4zM4 18h7v2H4zM15 4h5v4h-5zM15 12h5v8h-5z', flow: 'M3 9.5h5v5H3zM16 3.5h5v5h-5zM16 15.5h5v5h-5zM8 12h4M16 6h-4v12h4', column: 'M7 3.5h10v7H7zM7 13.5h10v7H7z', row: 'M3.5 7h7v10h-7zM13.5 7h7v10h-7z',
  left: 'M4 3v18M8 6h12v4H8zM8 14h7v4H8z', center: 'M12 3v3M12 10v4M12 18v3M5 6h14v4H5zM8 14h8v4H8z', right: 'M20 3v18M4 6h12v4H4zM9 14h7v4H9z', top: 'M3 4h18M6 8h4v12H6zM14 8h4v7h-4z', middle: 'M3 12h3M10 12h4M18 12h3M6 5h4v14H6zM14 8h4v8h-4z', bottom: 'M3 20h18M6 4h4v12H6zM14 9h4v7h-4z',
};
const Shape = ({ name }: { name: Arrange | Align }) => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={shapes[name]}/></svg>;

export const pageItems = (pages: SpacePage[], current: string, t: (key: string) => string): MenuItem[] => [...pages.filter(page => page.id !== current).map((page): MenuItem => ({ label: page.name, value: `page:${page.id}`, icon: 'canvas' })), { label: t('Nova página'), value: 'page:new', icon: 'plus', separator: pages.length > 1 }];

interface Props { style: CSSProperties; /** Perto do topo: as opções abrem para baixo. */ low: boolean; count: number; runnable: number; grouped: boolean; inGroup: boolean; pages: SpacePage[]; pageId: string; menuOpen: boolean; onMenuOpen: (open: boolean) => void; onAction: (action: string) => void }
/** Barra que aparece com dois ou mais blocos selecionados. Fica no tamanho da tela, em qualquer zoom. */
export function SelectionBar({ style, low, count, runnable, grouped, inGroup, pages, pageId, menuOpen, onMenuOpen, onAction }: Props) {
  const { t } = useI18n(), [open, setOpen] = useState<'arrange' | 'align' | null>(null), bar = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const outside = (event: PointerEvent) => { if (!bar.current?.contains(event.target as Node)) setOpen(null); }; document.addEventListener('pointerdown', outside, true); return () => document.removeEventListener('pointerdown', outside, true); }, [open]);
  const button = (label: string, action: string, icon: Parameters<typeof Icon>[0]['name'], disabled = false) => <Tooltip content={t(label)}><button aria-label={t(label)} disabled={disabled} onClick={() => onAction(action)}><Icon name={icon} size={17}/></button></Tooltip>;
  const shapesOf = (kind: 'arrange' | 'align', list: [Arrange | Align, string][]) => <div className="bar-pop" role="group" aria-label={t(kind === 'arrange' ? 'Organizar' : 'Alinhar')}>{list.map(([id, label], index) => <span key={id}>{index === 3 && <i/>}<Tooltip content={t(label)}><button aria-label={t(label)} onClick={() => { onAction(`${kind}:${id}`); }}><Shape name={id}/></button></Tooltip></span>)}</div>;
  const more: MenuItem[] = [
    grouped ? { label: t('Desagrupar'), value: 'ungroup', icon: 'group', hint: 'Ctrl ⇧ G' } : { label: t('Agrupar'), value: 'group', icon: 'group', hint: 'Ctrl G' },
    ...(grouped ? [{ label: t('Renomear grupo'), value: 'rename-group', icon: 'text' as const }] : inGroup ? [{ label: t('Tirar do grupo'), value: 'ungroup', icon: 'close' as const }] : []),
    { label: t('Ligar em sequência'), value: 'connect', icon: 'space', hint: '⇧ L' },
    { label: t('Alterar status'), value: 'status', icon: 'status-none', children: (Object.entries(statusLabels) as [ReviewStatus, string][]).map(([value, label]) => ({ label: t(label), value: `status:${value}`, icon: statusIcons[value], className: `menu-status-${value}` })) },
    { label: t('Organizar'), value: 'arrange', icon: 'tiles', children: arranges.map(([id, label]) => ({ label: t(label), value: `arrange:${id}` })) },
    { label: t('Alinhar'), value: 'align', icon: 'rows', children: aligns.map(([id, label]) => ({ label: t(label), value: `align:${id}` })) },
    { label: t('Mover para página'), value: 'pages', icon: 'canvas', children: pageItems(pages, pageId, t) },
    { label: t('Duplicar'), value: 'duplicate', icon: 'copy', hint: 'Ctrl D', separator: true }, { label: t('Baixar'), value: 'download', icon: 'export' }, { label: t('Excluir'), value: 'delete', icon: 'trash', danger: true, hint: 'Del', separator: true },
  ];
  return <div className={`selection-bar ${low ? 'low' : ''}`} style={style} ref={bar} role="toolbar" aria-label={t('{count} blocos selecionados', { count })} onKeyDown={event => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(null); } }}>
    {open && shapesOf(open, open === 'arrange' ? arranges : aligns)}
    {button(runnable ? 'Gerar os selecionados' : 'Nenhum bloco pronto para gerar', 'run', 'play', !runnable)}
    <Menu label={t('Ligar os selecionados')} className="bar-menu" trigger={<><Icon name="space" size={17}/><Icon name="chevron-down" size={12}/></>} items={[{ label: t('Ligar em sequência'), value: 'connect', icon: 'space', hint: '⇧ L' }, { label: t('Usar em uma imagem nova'), value: 'gather:image', icon: 'generate-image' }, { label: t('Usar em um vídeo novo'), value: 'gather:video', icon: 'video' }]} onSelect={onAction}/>
    {button('Aproximar na seleção', 'fit', 'expand')}
    {button(grouped ? 'Desagrupar' : 'Agrupar', grouped ? 'ungroup' : 'group', grouped ? 'layers' : 'group')}
    {(['arrange', 'align'] as const).map(kind => <Tooltip key={kind} content={t(kind === 'arrange' ? 'Organizar' : 'Alinhar')}><button className={`bar-menu ${open === kind ? 'on' : ''}`} aria-label={t(kind === 'arrange' ? 'Organizar' : 'Alinhar')} aria-expanded={open === kind} onClick={() => setOpen(open === kind ? null : kind)}><Shape name={kind === 'arrange' ? 'grid' : 'left'}/><Icon name="chevron-down" size={12}/></button></Tooltip>)}
    <i/>
    {button('Excluir', 'delete', 'trash')}{button('Baixar', 'download', 'export')}{button('Duplicar', 'duplicate', 'copy')}
    <Menu label={t('Mover para página')} className="bar-menu" trigger={<><Icon name="canvas" size={17}/><Icon name="chevron-down" size={12}/></>} items={pageItems(pages, pageId, t)} onSelect={onAction}/>
    <Menu label={t('Mais opções')} align="end" open={menuOpen} onOpenChange={onMenuOpen} trigger={<Icon name="more" size={18}/>} className="bar-more" items={more} onSelect={onAction}/>
  </div>;
}
