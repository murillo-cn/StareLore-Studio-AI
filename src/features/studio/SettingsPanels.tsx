import { useState } from 'react';
import { useStudio } from './context';
import { message, studio } from './studioApi';

const SHORTCUTS: [string, string][] = [['Ctrl K', 'Buscar projeto, arquivo ou ferramenta'], ['Alt T', 'Nova aba'], ['Alt W', 'Fechar aba'], ['Alt Shift T', 'Reabrir aba fechada'], ['Alt 1 a 9', 'Ir para uma aba'], ['Ctrl A', 'Selecionar todos os arquivos'], ['Shift clique', 'Selecionar um intervalo'], ['Esc', 'Limpar seleção'], ['Delete', 'Mandar a seleção para a Lixeira'], ['Ctrl Enter', 'Gerar']];
export function GeneralSettings() {
  const { preferences, prefer } = useStudio(), [blocked, setBlocked] = useState(false);
  const toggle = (label: string, hint: string, on: boolean, change: (on: boolean) => void) => <label className="st-toggle"><span><strong>{label}</strong><small>{hint}</small></span><input type="checkbox" checked={on} onChange={event => change(event.target.checked)}/></label>;
  const allow = async (on: boolean) => { const answer = !on ? '' : 'Notification' in window ? await Notification.requestPermission() : 'denied'; setBlocked(on && answer !== 'granted'); prefer({ notify: answer === 'granted' }); };
  return <div className="st-prefs">
    {toggle('Avisar quando terminar', 'Aviso do sistema quando uma geração termina e você está em outra janela.', preferences.notify, on => void allow(on))}
    {blocked && <p className="settings-message" role="status">O navegador bloqueou os avisos. Libere no cadeado ao lado do endereço.</p>}
    {toggle('Tocar um som', 'Um toque curto no fim de cada geração.', preferences.sound, sound => prefer({ sound }))}
    {toggle('Nome do projeto nas abas', 'Ex.: “Trailer · Cinema” em vez de só “Cinema”.', preferences.projectInTabs, projectInTabs => prefer({ projectInTabs }))}
    <h3>Atalhos</h3><dl>{SHORTCUTS.map(([keys, label]) => <div key={keys}><dt>{label}</dt><dd>{keys.split(' ').map((key, index) => ['a', 'clique'].includes(key) ? <span key={index}>{key}</span> : <kbd key={index}>{key}</kbd>)}</dd></div>)}</dl></div>;
}
export function FolderSettings() {
  const { data } = useStudio(), [path, setPath] = useState(data.workspace), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const save = async () => { setBusy(true); setNote(''); try { const result = await studio<{ restart: boolean }>('/workspace', 'PUT', { path }); setNote(result.restart ? 'Pasta salva. Feche e abra o Estúdio para usar.' : 'Já é a pasta em uso.'); } catch (cause) { setNote(message(cause)); } finally { setBusy(false); } };
  const app = (window as { estudioApp?: { trocarPasta: () => void } }).estudioApp;
  if (app) return <div className="form-stack"><label>Pasta de trabalho<input className="text-input" readOnly value={data.workspace}/></label><p className="muted st-note">Pode ser uma pasta do Google Drive. Os projetos atuais não são movidos: copie a pasta antes, se quiser levar tudo. Suas chaves ficam fora dela.</p><button className="button primary" onClick={() => app.trocarPasta()}>Trocar pasta</button></div>;
  return <form className="form-stack" onSubmit={event => { event.preventDefault(); void save(); }}><label>Pasta de trabalho, caminho completo<input className="text-input" required maxLength={1000} value={path} onChange={event => setPath(event.target.value)}/></label><p className="muted st-note">Pode ser uma pasta do Google Drive para computador. Os projetos atuais não são movidos: copie a pasta antes, se quiser levar tudo. Suas chaves ficam fora dela.</p>{note && <p className="settings-message" role="status">{note}</p>}<button className="button primary" disabled={busy || !path.trim() || path === data.workspace}>{busy ? 'Aguarde…' : 'Salvar'}</button></form>;
}
