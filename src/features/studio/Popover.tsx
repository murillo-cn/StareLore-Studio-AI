import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './popover.css';

// Eventos do React sobem pelo portal: no Space, arrastar aqui moveria o canvas.
const hold = (event: React.SyntheticEvent) => event.stopPropagation();
/** Painel solto com controles dentro. Menus de escolha única usam `Menu`. */
export function Popover({ label, trigger, className, width = 300, children }: { label: string; trigger: ReactNode; className?: string; width?: number; children: (close: () => void) => ReactNode }) {
  const [at, setAt] = useState<React.CSSProperties | null>(null), button = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const toggle = () => {
    if (at) return setAt(null);
    const box = button.current!.getBoundingClientRect(), size = Math.min(width, innerWidth - 16), left = Math.max(8, Math.min(box.right - size, innerWidth - size - 8)), up = box.bottom > innerHeight * .62;
    setAt({ left, width: size, ...(up ? { bottom: innerHeight - box.top + 6, maxHeight: box.top - 14 } : { top: box.bottom + 6, maxHeight: innerHeight - box.bottom - 14 }) });
  };
  useEffect(() => {
    if (!at) return;
    const outside = (event: PointerEvent) => { const target = event.target as Node; if (!panel.current?.contains(target) && !button.current?.contains(target)) setAt(null); };
    const press = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopImmediatePropagation(); setAt(null); button.current?.focus(); } };
    const hide = () => setAt(null);
    document.addEventListener('pointerdown', outside, true); window.addEventListener('keydown', press, true); window.addEventListener('resize', hide);
    return () => { document.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', press, true); window.removeEventListener('resize', hide); };
  }, [at]);
  // Dentro de um diálogo o painel fica nele: fora, o foco preso do diálogo o deixaria inerte.
  return <><button ref={button} type="button" className={className} aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={!!at} onClick={toggle}>{trigger}</button>
    {at && createPortal(<div ref={panel} className="st-pop" role="group" aria-label={label} style={at} onPointerDown={hold} onDoubleClick={hold} onContextMenu={hold}>{children(() => setAt(null))}</div>, button.current?.closest('[role=dialog]') ?? document.body)}</>;
}
