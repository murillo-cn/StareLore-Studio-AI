import { useEffect } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import type { FileStatus, StudioFile } from '../../../shared/studio';
import { modelDisplayName } from '../../../shared/modelCatalog';
import { Icon } from '../../components/Icon';
import { STATUS, choiceLabels, money } from './options';
import { fileMenu, runAction, type FileActions } from './Gallery';
import { Menu } from '../../components/ui';

export function Detail({ file, actions, onClose, onStep, notify }: { file: StudioFile; actions: FileActions; onClose: () => void; onStep: (step: 1 | -1) => void; notify: (text: string) => void }) {
  const record = file.generation;
  useEffect(() => { const press = (event: KeyboardEvent) => { if ((event.target as HTMLElement).closest('video,audio,[role=menu]')) return; if (event.key === 'ArrowRight') onStep(1); if (event.key === 'ArrowLeft') onStep(-1); }; window.addEventListener('keydown', press); return () => window.removeEventListener('keydown', press); }, [onStep]);
  const copy = (text: string, done: string) => void navigator.clipboard.writeText(text).then(() => notify(done)).catch(() => notify('Não foi possível copiar.'));
  const facts: [string, string | undefined][] = record ? [['Modelo', modelDisplayName(record.model)], ['Formato', [record.aspectRatio, record.resolution, record.duration ? `${record.duration}s` : '', record.generateAudio ? 'com som' : ''].filter(Boolean).join(' · ')], ['Direção', choiceLabels(record.choices).join(' · ')], ['Custo', record.cost ? `${money(record.cost)}${record.cost.estimated ? ' (estimado)' : ''}` : 'não informado']] : [];
  return <Dialog.Root open onOpenChange={open => !open && onClose()}><Dialog.Portal><Dialog.Overlay className="modal-overlay"/><Dialog.Content className="st-detail" aria-describedby={undefined}>
    <div className="st-stage">{file.kind === 'image' ? <img src={file.url} alt={file.name}/> : file.kind === 'video' ? <video key={file.url} src={file.url} controls autoPlay loop playsInline/> : <audio src={file.url} controls autoPlay/>}
      <button className="st-step prev" aria-label="Anterior" onClick={() => onStep(-1)}><Icon name="chevron-left"/></button><button className="st-step next" aria-label="Próximo" onClick={() => onStep(1)}><Icon name="chevron-right"/></button></div>
    <aside className="st-info">
      <header><div><Dialog.Title className="brand-title">{record ? record.title : file.name}</Dialog.Title><p>{record && `v${String(record.version).padStart(2, '0')} · `}{file.client} › {file.projectName}</p></div><Dialog.Close className="icon-button" aria-label="Fechar"><Icon name="close"/></Dialog.Close></header>
      <div className="st-info-actions">
        {record && <button className="button primary" onClick={() => actions.recreate(record)}><Icon name="undo" size={15}/>Recriar</button>}
        {file.kind === 'image' && <><button className="button" onClick={() => actions.animate(file)}><Icon name="video" size={15}/>Animar</button><button className="button" onClick={() => actions.reference(file)}><Icon name="link" size={15}/>Referência</button></>}
        <button className={`button ${file.favorite ? 'st-on' : ''}`} aria-pressed={file.favorite} onClick={() => actions.favorite(file)}>★</button>
        <Menu label="Mais ações" className="button" align="end" trigger={<Icon name="more" size={15}/>} items={fileMenu(file)} onSelect={value => runAction(file, value, actions)}/>
      </div>
      <div className="st-status" role="group" aria-label="Status">{(Object.keys(STATUS) as FileStatus[]).filter(key => key !== 'none').map(key => <button key={key} aria-pressed={file.status === key} className={file.status === key ? 'on' : ''} onClick={() => actions.status(file, file.status === key ? 'none' : key)}><i className="st-dot" style={{ background: STATUS[key].color }}/>{STATUS[key].label}</button>)}</div>
      {record && <section><h3>Prompt<button className="st-link" onClick={() => copy(record.basePrompt, 'Prompt copiado.')}>Copiar</button></h3><p className="st-prompt">{record.basePrompt}</p>{record.prompt !== record.basePrompt && <details><summary>Texto enviado ao modelo</summary><p className="st-prompt">{record.prompt}</p></details>}</section>}
      {!!record?.references.length && <section><h3>Referências</h3><div className="st-refs">{record.references.map((url, index) => <span key={url + index}><img src={url} alt={`Referência ${index + 1}`}/></span>)}</div></section>}
      <section><dl>{facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}<div><dt>Data</dt><dd>{new Date(file.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</dd></div><div><dt>Arquivo</dt><dd>{file.path}<br/>{file.bytes < 1048576 ? `${Math.max(1, Math.round(file.bytes / 1024))} KB` : `${(file.bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`}</dd></div></dl></section>
    </aside></Dialog.Content></Dialog.Portal></Dialog.Root>;
}
