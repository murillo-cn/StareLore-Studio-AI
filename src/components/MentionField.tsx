import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type TextareaHTMLAttributes } from 'react';
import { mentionLabel, type MentionKind } from '../../shared/mentions';
import { useI18n } from '../lib/i18n';
import { Icon } from './Icon';
import './mention.css';

export interface MentionMedia { url: string; kind: MentionKind }
type Props = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & { value: string; onChange: (value: string) => void; media: MentionMedia[]; onAdd?: () => void };
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Campo de prompt em que o @ abre a lista das referências anexadas. */
export function MentionField({ value, onChange, media, onAdd, onKeyDown, onBlur, ...rest }: Props) {
  const { t } = useI18n(), field = useRef<HTMLTextAreaElement>(null), id = useId();
  const [typed, setTyped] = useState<{ start: number; text: string } | null>(null), [active, setActive] = useState(0);
  // O cursor volta ao lugar junto com o texto novo, antes da próxima tecla.
  const caret = useRef<number | null>(null);
  useLayoutEffect(() => { if (caret.current === null) return; field.current?.focus(); field.current?.setSelectionRange(caret.current, caret.current); caret.current = null; }, [value]);
  const read = (area: HTMLTextAreaElement) => {
    const match = area.selectionStart === area.selectionEnd ? /(?:^|[^\p{L}\p{N}_@.])@([\p{L}\p{N}]*)$/u.exec(area.value.slice(0, area.selectionStart)) : null;
    setTyped(match ? { start: area.selectionStart - match[1].length - 1, text: match[1] } : null); setActive(0);
  };
  const count = { image: 0, video: 0, audio: 0 }, all = media.map(item => ({ ...item, label: mentionLabel(item.kind, ++count[item.kind]) }));
  const options = typed ? all.filter(item => plain(item.label.slice(1)).startsWith(plain(typed.text))) : [];
  const finished = !!typed && options.some(item => item.label.slice(1) === typed.text), open = !!typed && !finished && (options.length > 0 || !media.length && !typed.text && !!onAdd);
  const choose = (label: string) => {
    if (!typed) return; const end = typed.start + 1 + typed.text.length, after = value.slice(end), gap = /^\s/.test(after) ? '' : ' '; caret.current = typed.start + label.length + 1;
    onChange(value.slice(0, typed.start) + label + gap + after); setTyped(null);
  };
  const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open) {
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (step && options.length) { event.preventDefault(); return setActive(index => (index + step + options.length) % options.length); }
      if ((event.key === 'Enter' && !event.ctrlKey && !event.metaKey || event.key === 'Tab') && options.length) { event.preventDefault(); return choose(options[active].label); }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); return setTyped(null); }
    }
    onKeyDown?.(event);
  };
  return <>
    <textarea {...rest} ref={field} value={value} aria-autocomplete="list" aria-controls={open ? id : undefined} aria-activedescendant={open && options.length ? `${id}-${active}` : undefined}
      onChange={event => { onChange(event.target.value); read(event.target); }} onKeyDown={keys} onKeyUp={event => { if (/^(Arrow(Left|Right)|Home|End)$/.test(event.key)) read(event.currentTarget); }} onClick={event => read(event.currentTarget)} onBlur={event => { setTyped(null); onBlur?.(event); }}/>
    {open && <div className="mention-list" id={id} role="listbox" aria-label={t('Citar referência')} onPointerDown={event => { event.preventDefault(); event.stopPropagation(); }}>
      {options.map((item, index) => <button type="button" role="option" id={`${id}-${index}`} aria-selected={index === active} key={item.label} tabIndex={-1} onPointerEnter={() => setActive(index)} onClick={event => { event.preventDefault(); event.stopPropagation(); choose(item.label); }}>{item.kind === 'video' ? <video src={`${item.url}#t=0.1`} muted preload="metadata"/> : item.kind === 'audio' ? <i><Icon name="volume" size={15}/></i> : <img src={item.url} alt=""/>}<span>{item.label}</span></button>)}
      {!options.length && <button type="button" tabIndex={-1} onClick={event => { event.preventDefault(); setTyped(null); onAdd!(); }}><Icon name="plus" size={14}/><span>{t('Adicionar referência')}</span></button>}
    </div>}
  </>;
}
