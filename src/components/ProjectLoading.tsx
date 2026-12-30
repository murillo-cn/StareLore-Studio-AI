import { useI18n } from '../lib/i18n';
import './project-loading.css';

/** The pending editor contains no project content until its document has loaded. */
export function ProjectLoading({ label }: { label?: string }) {
  const { t } = useI18n();
  const message = label ?? t('Abrindo projeto…');
  return <div className="project-loading" aria-busy="true">
    <div className="project-loading-brand"><img src="/assets/estudio.svg" width="40" height="40" alt=""/><span>StareLore Studio</span></div>
    <div className="project-loading-track" role="progressbar" aria-label={message}><span/></div>
    <p role="status">{message}</p>
  </div>;
}
