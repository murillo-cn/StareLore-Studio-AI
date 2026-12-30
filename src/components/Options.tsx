import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../lib/i18n';
import { Popover } from '../features/studio/Popover';
import { AspectRatioPreview } from './AspectRatioSelect';
import { Icon, type IconName } from './Icon';
import './options.css';

/** Marcas da régua: as pontas e até três valores no meio. */
export function sliderTicks(total: number) {
  if (total <= 6) return Array.from({ length: total }, (_, index) => index);
  return [0, 1, 2, 3, 4].map(step => Math.round(step * (total - 1) / 4));
}
function Slider({ label, value, choices, onChange }: { label: string; value: number; choices: number[]; onChange: (value: number) => void }) {
  const last = choices.length - 1, [index, setIndex] = useState(Math.max(0, choices.indexOf(value))), timer = useRef<number>(undefined), pending = useRef<(() => void) | null>(null);
  // Salva quando a mão para: arrastar não enche o desfazer nem recalcula o preço a cada segundo.
  const flush = () => { clearTimeout(timer.current); const save = pending.current; pending.current = null; save?.(); };
  const move = (next: number) => { setIndex(next); pending.current = () => onChange(choices[next]); clearTimeout(timer.current); timer.current = window.setTimeout(flush, 200); };
  useEffect(() => flush, []);
  return <><div className="opt-value"><strong>{choices[index]}s</strong></div>
    <div className="opt-slider" style={{ '--at': index / last } as React.CSSProperties}><i/>
      <input type="range" autoFocus aria-label={label} aria-valuetext={`${choices[index]} segundos`} min={0} max={last} step={1} value={index} onChange={event => move(Number(event.target.value))} onPointerUp={flush}/></div>
    <div className="opt-ticks">{sliderTicks(choices.length).map(tick => <button key={tick} type="button" className={tick === index ? 'on' : ''} style={{ '--at': tick / last } as React.CSSProperties} aria-label={`${choices[tick]} segundos`} onClick={() => { move(tick); flush(); }}>{choices[tick]}</button>)}</div></>;
}
export function DurationPicker({ label, value, choices, className, onChange }: { label: string; value?: number; choices: number[]; className: string; onChange: (value: number) => void }) {
  const current = value !== undefined && choices.includes(value) ? value : choices[0], text = <><Icon name="clock" size={13}/>{current}s</>;
  if (choices.length < 2) return choices.length ? <span className={`${className} opt-fixed`} title={label}>{text}</span> : null;
  return <Popover label={label} className={className} width={320} trigger={text}>{() => <><h3>{label}</h3><Slider label={label} value={current} choices={choices} onChange={onChange}/></>}</Popover>;
}
function ChoicePicker({ label, value, options, columns, icon, className, onChange }: { label: string; value: string; options: readonly string[]; columns: 1 | 2; icon: (value: string) => ReactNode; className: string; onChange: (value: string) => void }) {
  const same = (item: string) => item.toLowerCase() === value.toLowerCase(), name = (item: string) => item.toLowerCase() === 'auto' ? 'Auto' : item;
  if (options.length < 2) return null;
  return <Popover label={label} className={className} width={columns === 2 ? 280 : 190} trigger={<>{icon(value)}{name(value)}</>}>{close => <><h3>{label}</h3><div className="opt-grid" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>{options.map(item => <button key={item} type="button" role="radio" aria-checked={same(item)} className={same(item) ? 'on' : ''} onClick={() => { onChange(item); close(); }}>{icon(item)}<span>{name(item)}</span>{same(item) && <Icon name="check" size={13}/>}</button>)}</div></>}</Popover>;
}
type PickerProps = { label: string; value: string; options: readonly string[]; className: string; onChange: (value: string) => void };
export const RatioPicker = (props: PickerProps) => <ChoicePicker {...props} columns={2} icon={value => <AspectRatioPreview value={value}/>}/>;
export const QualityPicker = (props: PickerProps) => <ChoicePicker {...props} columns={1} icon={() => <i className="opt-diamond" aria-hidden="true"/>}/>;
export function Stepper({ label, icon, value, max, className, onChange }: { label: string; icon: IconName; value: number; max: number; className: string; onChange: (value: number) => void }) {
  return <div className={`${className} opt-stepper`} role="group" aria-label={label} title={label}><Icon name={icon} size={13}/><button type="button" aria-label={t('Menos um')} disabled={value <= 1} onClick={() => onChange(value - 1)}><Icon name="minus" size={13}/></button><output>{value}<small>/{max}</small></output><button type="button" aria-label={t('Mais um')} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" size={13}/></button></div>;
}
