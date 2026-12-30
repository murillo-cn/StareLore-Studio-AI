import { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import type { StudioFile } from '../../../shared/studio';
import { Icon, type IconName } from '../../components/Icon';
import { keyOf, plain, titleOf } from './Files';
import { useStudio } from './context';
import { studio } from './studioApi';
import { MODES, VIEW_NAMES, type Place } from './tabs';

interface Hit { id: string; label: string; detail: string; icon: IconName; color?: string; image?: string; run: () => void }
/** Ctrl+K: um lugar só para achar projeto, Space, pasta, arquivo ou ferramenta. */
export function Search({ onClose, project }: { onClose: () => void; project: string }) {
  const { data, open, dialog, focusOn } = useStudio(), [query, setQuery] = useState(''), [files, setFiles] = useState<StudioFile[]>([]), [at, setAt] = useState(0);
  useEffect(() => { void studio<{ files: StudioFile[] }>('/files').then(result => setFiles(result.files)).catch(() => undefined); }, []);
  const hits = useMemo(() => {
    const go = (place: Place, fresh?: boolean) => () => open(place, fresh), words = plain(query).split(/\s+/).filter(Boolean), match = (...parts: (string | undefined)[]) => { const text = plain(parts.join(' ')); return words.every(word => text.includes(word)); };
    const places: Hit[] = [
      ...data.projects.map(item => ({ id: `p${item.id}`, label: item.name, detail: item.client, icon: 'folder' as const, color: item.color, run: go({ view: 'projeto', projectId: item.id }) })),
      ...MODES.map(item => ({ id: item.id, label: `Criar ${item.label.toLowerCase()}`, detail: 'Ferramenta', icon: item.icon, run: go({ view: 'criar', mode: item.id, projectId: project }) })),
      { id: 'novo', label: 'Novo projeto', detail: 'Ação', icon: 'plus', run: () => dialog({ type: 'project' }) }, { id: 'novo-space', label: 'Novo Space', detail: 'Ação', icon: 'space', run: () => dialog({ type: 'space', projectId: project }) },
      ...(['arquivos', 'spaces', 'favoritos', 'uploads', 'biblioteca', 'lixeira', 'gastos'] as const).map(view => ({ id: view, label: VIEW_NAMES[view], detail: 'Tela', icon: 'arrow' as const, run: go({ view }) })),
      ...(words.length ? data.projects.flatMap(item => [...item.spaces.map(space => ({ id: `s${space.id}`, label: space.name, detail: `Space · ${item.name}`, icon: 'space' as const, color: item.color, run: go({ view: 'space' as const, projectId: item.id, spaceId: space.id }) })), ...item.folders.map(folder => ({ id: `f${item.id}${folder}`, label: folder, detail: `Pasta · ${item.name}`, icon: 'folder' as const, color: item.color, run: go({ view: 'projeto' as const, projectId: item.id, folder }) }))]) : []),
    ];
    const found = places.filter(item => match(item.label, item.detail));
    if (!words.length) return found.slice(0, 14);
    return [...found.slice(0, 12), ...files.filter(file => match(file.name, file.projectName, file.client, file.folder, ...file.tags, file.generation?.title, file.generation?.basePrompt)).slice(0, 20).map((file): Hit => ({ id: file.projectId + file.path, label: titleOf(file), detail: [file.projectName, file.folder].filter(Boolean).join(' › '), icon: file.kind === 'audio' ? 'volume' : file.kind, image: file.kind === 'image' ? file.url : undefined, run: () => { focusOn(keyOf(file)); open({ view: 'projeto', projectId: file.projectId, ...(file.folder ? { folder: file.folder } : {}) }); } }))];
  }, [data, files, query, open, dialog, focusOn, project]);
  const pick = (hit?: Hit) => { if (!hit) return; onClose(); hit.run(); };
  return <Dialog.Root open onOpenChange={next => !next && onClose()}><Dialog.Portal><Dialog.Overlay className="modal-overlay"/><Dialog.Content className="st-palette" aria-describedby={undefined}><Dialog.Title className="st-hidden">Buscar</Dialog.Title>
    <label><Icon name="search" size={18}/><input role="combobox" aria-label="Buscar em tudo" aria-expanded aria-controls="st-hits" aria-activedescendant={hits[at] ? `st-hit-${at}` : undefined} placeholder="Projeto, Space, arquivo, prompt ou ferramenta" value={query} onChange={event => { setQuery(event.target.value); setAt(0); }} onKeyDown={event => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); const next = hits.length ? (at + (event.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length : 0; setAt(next); document.getElementById(`st-hit-${next}`)?.scrollIntoView({ block: 'nearest' }); }
      if (event.key === 'Enter') { event.preventDefault(); pick(hits[at]); } }}/></label>
    <div id="st-hits" role="listbox" aria-label="Resultados">{hits.map((hit, index) => <button key={hit.id} id={`st-hit-${index}`} role="option" aria-selected={index === at} tabIndex={-1} onPointerMove={() => setAt(index)} onClick={() => pick(hit)}>{hit.image ? <img src={hit.image} alt="" loading="lazy"/> : hit.color ? <i className="st-square" style={{ background: hit.color }}/> : <Icon name={hit.icon} size={16}/>}<strong>{hit.label}</strong><span>{hit.detail}</span></button>)}{!hits.length && <p>Nada encontrado.</p>}</div>
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
