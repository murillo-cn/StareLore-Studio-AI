import { useState } from 'react';
import { LIBRARY_KINDS, NAMING_TOKENS, NO_CLIENT, PROJECT_COLORS, type LibraryKind, type StudioProject } from '../../../shared/studio';
import { Modal } from '../../components/ui';
import { LIBRARY_LABELS } from './Files';
import { useStudio, type DialogState } from './context';
import { fileAction, message, studio } from './studioApi';

export const SHORTCUTS: [string, string][] = [['Ctrl K', 'Buscar projeto, arquivo ou ferramenta'], ['Alt T', 'Nova aba'], ['Alt W', 'Fechar aba'], ['Alt Shift T', 'Reabrir aba fechada'], ['Alt 1 a 9', 'Ir para uma aba'], ['Ctrl A', 'Selecionar todos os arquivos'], ['Shift clique', 'Selecionar um intervalo'], ['Esc', 'Limpar seleção'], ['Delete', 'Mandar a seleção para a Lixeira'], ['Ctrl Enter', 'Gerar']];
export function Dialogs({ dialog, lastProject, onClose }: { dialog: DialogState; lastProject: string; onClose: () => void }) {
  const { data, open, go, reload, notify, preferences, prefer, upload, actions } = useStudio();
  const editing = dialog.type === 'edit' ? dialog.project : undefined, renaming = dialog.type === 'rename' ? dialog.file : undefined, first = data.projects.find(item => item.id === lastProject)?.id ?? data.projects[0]?.id ?? '';
  const [name, setName] = useState(editing?.name ?? renaming?.name.replace(/\.[^.]+$/, '') ?? (dialog.type === 'workspace' ? data.workspace : dialog.type === 'folder-rename' ? dialog.folder : '')), [client, setClient] = useState(editing?.client ?? (dialog.type === 'project' ? dialog.client ?? '' : '')), [extra, setExtra] = useState(editing?.naming ?? '');
  const [target, setTarget] = useState(dialog.type === 'space' ? dialog.projectId ?? first : dialog.type === 'library' ? first : ''), [folder, setFolder] = useState(''), [color, setColor] = useState(editing?.color ?? ''), [kind, setKind] = useState<LibraryKind>('personagem'), [files, setFiles] = useState<File[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const done = async (text: string) => { await reload(); onClose(); notify(text); };
  const submit = async () => {
    setBusy(true); setError('');
    try {
      if (dialog.type === 'client') { await studio('/clients', 'POST', { name }); await done('Cliente criado.'); }
      else if (dialog.type === 'project') { const created = await studio<StudioProject>('/projects', 'POST', { name, client: client || NO_CLIENT }); if (color) await studio(`/projects/${created.id}`, 'PATCH', { color }); await done(`Pasta criada em ${created.client}.`); open({ view: 'projeto', projectId: created.id }); }
      else if (dialog.type === 'edit') { await studio(`/projects/${dialog.project.id}`, 'PATCH', { name, client: client || NO_CLIENT, naming: extra, color }); await done('Projeto atualizado.'); }
      else if (dialog.type === 'delete') { await studio(`/projects/${dialog.project.id}`, 'DELETE'); await done('O projeto foi para a Lixeira.'); open({ view: 'projetos' }); }
      else if (dialog.type === 'space') { const space = await studio<{ id: string }>(`/projects/${target}/spaces`, 'POST', { name }); await reload(); onClose(); open({ view: 'space', projectId: target, spaceId: space.id }); }
      else if (dialog.type === 'rename') { await fileAction(dialog.file, 'move', { name }); await done('Arquivo renomeado.'); }
      else if (dialog.type === 'transfer') { if (dialog.copy) { for (const file of dialog.files) await fileAction(file, 'copy', { projectId: target, folder }); await done(dialog.files.length > 1 ? `${dialog.files.length} arquivos copiados.` : 'Copiado.'); } else { onClose(); actions.move(dialog.files, { projectId: target, folder }); } }
      else if (dialog.type === 'folder') { const created = await studio<{ folder: string }>(`/projects/${dialog.projectId}/folders`, 'POST', { name: [dialog.parent, name].filter(Boolean).join('/') }); if (dialog.files?.length) { onClose(); actions.move(dialog.files, { folder: created.folder }); } else await done('Pasta criada.'); }
      else if (dialog.type === 'folder-rename') { const changed = await studio<{ folder: string }>(`/projects/${dialog.projectId}/folders`, 'PATCH', { name: dialog.folder, to: name }); await done('Pasta renomeada.'); go({ view: 'projeto', projectId: dialog.projectId, folder: changed.folder }); }
      else if (dialog.type === 'folder-delete') { await studio(`/projects/${dialog.projectId}/folders?name=${encodeURIComponent(dialog.folder)}`, 'DELETE'); await done('Os arquivos da pasta foram para a Lixeira.'); go({ view: 'projeto', projectId: dialog.projectId }); }
      else if (dialog.type === 'library') { onClose(); await upload(target, files, { library: kind }); }
      else if (dialog.type === 'workspace') { const result = await studio<{ restart: boolean }>('/workspace', 'PUT', { path: name }); await done(result.restart ? 'Pasta salva. Feche e abra o Estúdio para usar.' : 'Já é a pasta em uso.'); }
    } catch (cause) { setError(message(cause)); setBusy(false); }
  };
  const titles: Record<DialogState['type'], string> = { project: 'Novo projeto', client: 'Novo cliente', edit: 'Projeto', delete: 'Mandar para a Lixeira?', space: 'Novo Space', rename: 'Renomear', transfer: dialog.type === 'transfer' && dialog.copy ? 'Copiar para' : 'Mover para', folder: 'Nova pasta', 'folder-rename': 'Renomear pasta', 'folder-delete': 'Mandar para a Lixeira?', library: 'Adicionar à Biblioteca', workspace: 'Pasta de trabalho', preferences: 'Preferências' };
  const buttons: Partial<Record<DialogState['type'], string>> = { project: 'Criar', client: 'Criar', space: 'Criar', folder: 'Criar', delete: 'Mandar para a Lixeira', 'folder-delete': 'Mandar para a Lixeira', library: 'Adicionar', rename: 'Renomear', 'folder-rename': 'Renomear', transfer: dialog.type === 'transfer' && dialog.copy ? 'Copiar' : 'Mover' };
  const projects = (skip?: string) => <label>Projeto<select className="text-input" required value={target} onChange={event => { setTarget(event.target.value); setFolder(''); }}><option value="">Escolha</option>{data.projects.filter(item => item.id !== skip).map(item => <option key={item.id} value={item.id}>{item.client} › {item.name}</option>)}</select></label>;
  const folders = data.projects.find(item => item.id === target)?.folders ?? [], sole = dialog.type === 'transfer' && dialog.files.every(file => file.projectId === dialog.files[0].projectId) ? dialog.files[0].projectId : undefined;
  if (dialog.type === 'preferences') {
    const toggle = (label: string, hint: string, on: boolean, change: (on: boolean) => void) => <label className="st-toggle"><span><strong>{label}</strong><small>{hint}</small></span><input type="checkbox" checked={on} onChange={event => change(event.target.checked)}/></label>;
    const allow = async (on: boolean) => { if (!on) return prefer({ notify: false }); const answer = 'Notification' in window ? await Notification.requestPermission() : 'denied'; if (answer === 'granted') prefer({ notify: true }); else notify('O navegador bloqueou os avisos. Libere no cadeado ao lado do endereço.'); };
    return <Modal open onOpenChange={next => !next && onClose()} title={titles.preferences}><div className="st-prefs">
      {toggle('Avisar quando terminar', 'Aviso do sistema quando uma geração termina e você está em outra janela.', preferences.notify, on => void allow(on))}
      {toggle('Tocar um som', 'Um toque curto no fim de cada geração.', preferences.sound, sound => prefer({ sound }))}
      {toggle('Nome do projeto nas abas', 'Ex.: “Trailer · Cinema” em vez de só “Cinema”.', preferences.projectInTabs, projectInTabs => prefer({ projectInTabs }))}
      <h3>Atalhos</h3><dl>{SHORTCUTS.map(([keys, label]) => <div key={keys}><dt>{label}</dt><dd>{keys.split(' ').map((key, index) => ['a', 'clique'].includes(key) ? <span key={index}>{key}</span> : <kbd key={index}>{key}</kbd>)}</dd></div>)}</dl></div></Modal>;
  }
  return <Modal open onOpenChange={next => !next && onClose()} title={titles[dialog.type]}><form className="form-stack" onSubmit={event => { event.preventDefault(); void submit(); }}>
    {dialog.type === 'delete' && <p className="muted st-note">A pasta inteira de “{dialog.project.name}” vai para a Lixeira. Dá para restaurar por lá.</p>}
    {dialog.type === 'folder-delete' && <p className="muted st-note">Os arquivos de “{dialog.folder}” vão para a Lixeira. Dá para restaurar por lá.</p>}
    {dialog.type === 'transfer' && <>{projects(dialog.copy ? undefined : sole)}{folders.length > 0 && <label>Pasta<select className="text-input" value={folder} onChange={event => setFolder(event.target.value)}><option value="">Fora das pastas</option>{folders.map(item => <option key={item}>{item}</option>)}</select></label>}</>}
    {dialog.type === 'library' && <><label>Tipo<select className="text-input" value={kind} onChange={event => setKind(event.target.value as LibraryKind)}>{LIBRARY_KINDS.map(item => <option key={item} value={item}>{LIBRARY_LABELS[item]}</option>)}</select></label>{projects()}<label>Imagens<input className="text-input" type="file" accept="image/*" multiple required onChange={event => setFiles([...event.target.files ?? []])}/></label><p className="muted st-note">Também dá para marcar qualquer arquivo pelo menu dele, em Biblioteca.</p></>}
    {!['delete', 'folder-delete', 'transfer', 'library'].includes(dialog.type) && <label>{dialog.type === 'workspace' ? 'Caminho completo' : 'Nome'}<input className="text-input" autoFocus required maxLength={dialog.type === 'workspace' ? 1000 : dialog.type === 'folder-rename' ? 200 : 80} value={name} onChange={event => setName(event.target.value)}/></label>}
    {dialog.type === 'space' && projects()}
    {dialog.type === 'workspace' && <p className="muted st-note">Pode ser uma pasta do Google Drive para computador. Os projetos atuais não são movidos: copie a pasta antes, se quiser levar tudo. Suas chaves ficam fora dela.</p>}
    {(dialog.type === 'project' || dialog.type === 'edit') && <><label>Cliente ou categoria<input className="text-input" list="st-clientes" placeholder={NO_CLIENT} maxLength={80} value={client} onChange={event => setClient(event.target.value)}/><datalist id="st-clientes">{data.clients.map(item => <option key={item} value={item}/>)}</datalist></label>
      <div className="st-colors" role="group" aria-label="Cor">{PROJECT_COLORS.map(item => <button key={item} type="button" aria-label={`Cor ${item}`} aria-pressed={color === item} style={{ background: item }} onClick={() => setColor(item)}/>)}</div></>}
    {dialog.type === 'edit' && <label>Nome dos arquivos gerados<input className="text-input" required maxLength={200} value={extra} onChange={event => setExtra(event.target.value)}/><span className="muted">Campos: {NAMING_TOKENS.map(token => `{${token}}`).join(' ')}</span></label>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    <button className="button primary" disabled={busy || ['transfer', 'library', 'space'].includes(dialog.type) && !target}>{busy ? 'Aguarde…' : buttons[dialog.type] ?? 'Salvar'}</button>
  </form></Modal>;
}
