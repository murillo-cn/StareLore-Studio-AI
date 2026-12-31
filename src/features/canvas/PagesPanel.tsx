import { useEffect, useRef, useState } from 'react';
import type { SpacePage } from '../../../shared/project';
import { useI18n } from '../../lib/i18n';
import { Icon } from '../../components/Icon';
import { Menu, Modal, Tooltip } from '../../components/ui';

export interface PageActions { open: (id: string) => void; create: () => string; rename: (id: string, name: string) => void; reorder: (pages: SpacePage[]) => void; duplicate: (id: string) => void; remove: (id: string) => void }
interface Props { pages: SpacePage[]; current: string; counts: Map<string, number>; actions: PageActions }
/** Botão com a página atual e a lista de páginas: trocar, criar, renomear, arrastar para ordenar e excluir. */
export function PagesPanel({ pages, current, counts, actions }: Props) {
  const { t } = useI18n(), [open, setOpen] = useState(false), [editing, setEditing] = useState<string | null>(null), [removing, setRemoving] = useState<SpacePage | null>(null), [drag, setDrag] = useState<{ id: string; list: SpacePage[] } | null>(null);
  const root = useRef<HTMLDivElement>(null), shown = drag?.list ?? pages, name = pages.find(page => page.id === current)?.name ?? pages[0].name;
  useEffect(() => { if (!open || removing) return; const outside = (event: PointerEvent) => { const target = event.target as Element; if (!root.current?.contains(target) && !target.closest?.('.dropdown')) setOpen(false); }; document.addEventListener('pointerdown', outside, true); return () => document.removeEventListener('pointerdown', outside, true); }, [open, removing]);
  useEffect(() => { if (open) root.current?.querySelector('.page-row.on')?.scrollIntoView({ block: 'nearest' }); }, [open, current]);
  const shift = (id: string, step: number) => { const from = pages.findIndex(page => page.id === id), to = from + step; if (to < 0 || to >= pages.length) return; const list = [...pages]; list.splice(to, 0, ...list.splice(from, 1)); actions.reorder(list); };
  const save = (id: string, value: string) => { setEditing(null); const next = value.trim().slice(0, 80); if (next && next !== pages.find(page => page.id === id)?.name) actions.rename(id, next); };
  const choose = (page: SpacePage, action: string) => { if (action === 'rename') setEditing(page.id); else if (action === 'up') shift(page.id, -1); else if (action === 'down') shift(page.id, 1); else if (action === 'duplicate') actions.duplicate(page.id); else if (counts.get(page.id)) setRemoving(page); else actions.remove(page.id); };
  return <div className="pages" ref={root} onKeyDown={event => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false); } }}>
    {open && <section className="pages-panel" aria-label={t('Páginas')}>
      <header><strong>{t('Páginas')}</strong><button onClick={() => setEditing(actions.create())}><Icon name="plus" size={15}/>{t('Nova')}</button></header>
      <ol>{shown.map((page, index) => <li key={page.id} className={`page-row ${page.id === current ? 'on' : ''} ${drag?.id === page.id ? 'dragging' : ''}`} draggable={editing !== page.id}
        onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', page.name); setDrag({ id: page.id, list: pages }); }}
        onDragOver={event => { if (!drag) return; event.preventDefault(); const from = drag.list.findIndex(item => item.id === drag.id); if (from === index) return; const list = [...drag.list]; list.splice(index, 0, ...list.splice(from, 1)); setDrag({ ...drag, list }); }}
        onDrop={event => { if (!drag) return; event.preventDefault(); if (drag.list.some((item, at) => item.id !== pages[at]?.id)) actions.reorder(drag.list); }} onDragEnd={() => setDrag(null)}>
        <Icon name="grip" size={14}/>
        {editing === page.id ? <input autoFocus aria-label={t('Nome da página')} maxLength={80} defaultValue={page.name} onFocus={event => event.target.select()} onBlur={event => save(page.id, event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.stopPropagation(); event.currentTarget.value = page.name; event.currentTarget.blur(); } }}/>
          : <button className="page-name" aria-current={page.id === current ? 'page' : undefined} onClick={() => actions.open(page.id)} onDoubleClick={() => setEditing(page.id)}>{page.name}</button>}
        <small aria-label={t('{count} blocos', { count: counts.get(page.id) ?? 0 })}>{counts.get(page.id) || ''}</small>
        <Menu label={t('Opções da página')} align="end" className="page-more" trigger={<Icon name="more" size={16}/>} items={[{ label: t('Renomear'), value: 'rename', icon: 'text' }, { label: t('Duplicar'), value: 'duplicate', icon: 'copy' }, { label: t('Subir'), value: 'up', disabled: index === 0 }, { label: t('Descer'), value: 'down', disabled: index === shown.length - 1 }, { label: t('Excluir'), value: 'delete', icon: 'trash', danger: true, separator: true, disabled: pages.length < 2 }]} onSelect={action => choose(page, action)}/>
      </li>)}</ol>
    </section>}
    <Tooltip content={t('Páginas')}><button className="page-switch" aria-expanded={open} aria-label={`${t('Páginas')}: ${name}`} onClick={() => setOpen(!open)}><Icon name="canvas" size={16}/><span>{name}</span><Icon name="chevron-down" size={13}/></button></Tooltip>
    <Modal open={!!removing} onOpenChange={next => { if (!next) setRemoving(null); }} title={t('Excluir a página {name}?', { name: removing?.name ?? '' })} description={t('Os {count} blocos dela saem do Space. As imagens e os vídeos continuam na pasta do projeto, e Ctrl Z desfaz.', { count: counts.get(removing?.id ?? '') ?? 0 })}><div className="dialog-actions"><button className="button" onClick={() => setRemoving(null)}>{t('Cancelar')}</button><button className="button primary" onClick={() => { if (removing) actions.remove(removing.id); setRemoving(null); }}>{t('Excluir página')}</button></div></Modal>
  </div>;
}
