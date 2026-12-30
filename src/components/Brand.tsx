import { useEffect, useId, useRef } from 'react';
import { useTheme } from '../lib/theme';
import './brand.css';

// Marca Starelore: traçados oficiais do site.
const BODY = 'M127.92 0H272.08C346.27 0 400 51.66 400 123S346.27 246 272.08 246H127.92C53.73 246 0 194.34 0 123S53.73 0 127.92 0Z';
const OPENING = 'M126.69 58.55H273.31C312.83 58.55 341.45 85.62 341.45 123S312.83 187.45 273.31 187.45H126.69C87.17 187.45 58.55 160.38 58.55 123S87.17 58.55 126.69 58.55Z';
const PUPIL = 'M200 58.55C239.52 58.55 268.14 85.62 268.14 123S239.52 187.45 200 187.45C160.48 187.45 131.86 160.38 131.86 123S160.48 58.55 200 58.55Z';
const STARE = ['M24.4 69.9Q19.3 69.9 14.9 68.9Q10.5 67.9 7.15 65.5Q3.8 63.1 1.9 58.9Q0 54.7 0 48.3Q0 48 0 47.4Q0 46.8 0 46.4H15.6Q15.5 46.9 15.5 47.4Q15.5 47.9 15.5 48.3Q15.5 51.5 16.5 53.35Q17.5 55.2 19.35 55.95Q21.2 56.7 23.7 56.7Q25.2 56.7 26.4 56.45Q27.6 56.2 28.55 55.65Q29.5 55.1 30.2 54.3Q30.9 53.5 31.2 52.35Q31.5 51.2 31.5 49.8Q31.5 47.5 30.25 45.95Q29 44.4 26.8 43.25Q24.6 42.1 21.9 41.15Q19.2 40.2 16.3 39.1Q13.4 38 10.65 36.5Q7.9 35 5.75 32.75Q3.6 30.5 2.3 27.25Q1 24 1 19.4Q1 13.9 2.85 9.95Q4.7 6 7.95 3.5Q11.2 1 15.35 -0.15Q19.5 -1.3 24.1 -1.3Q28.8 -1.3 32.9 -0.2Q37 0.9 40.05 3.2Q43.1 5.5 44.8 9.25Q46.5 13 46.5 18.3V20.4H31.2V19.2Q31.2 16.9 30.5 15.3Q29.8 13.7 28.35 12.75Q26.9 11.8 24.4 11.8Q22.1 11.8 20.55 12.5Q19 13.2 18.2 14.5Q17.4 15.8 17.4 17.7Q17.4 20.1 18.7 21.7Q20 23.3 22.2 24.4Q24.4 25.5 27.1 26.45Q29.8 27.4 32.7 28.5Q35.6 29.6 38.3 31.05Q41 32.5 43.2 34.7Q45.4 36.9 46.7 40.1Q48 43.3 48 47.7Q48 55.4 45.05 60.3Q42.1 65.2 36.8 67.55Q31.5 69.9 24.4 69.9Z', 'M67.5 68.7V13.7H50.7V0H100.4V13.7H83.7V68.7Z', 'M101 68.7 119.4 0H140.4L158.9 68.7H141.8L138.8 56.2H120.4L117.5 68.7ZM123.1 43.3H136.2L132.4 26.2Q132.2 25.4 131.9 23.95Q131.6 22.5 131.3 20.8Q131 19.1 130.65 17.4Q130.3 15.7 130 14.3H129.3Q129 16 128.55 18.25Q128.1 20.5 127.65 22.6Q127.2 24.7 126.9 26.2Z', 'M163.2 68.7V0H192Q199.6 0 204.1 2.75Q208.6 5.5 210.6 10.25Q212.6 15 212.6 20.8Q212.6 27.1 210.6 32.05Q208.6 37 204.3 40L214.9 68.7H197.6L189.4 44.4H179.3V68.7ZM179.3 31.6H189.4Q193 31.6 194.65 28.95Q196.3 26.3 196.3 22Q196.3 19.1 195.6 17.15Q194.9 15.2 193.35 14.1Q191.8 13 189.2 13H179.3Z', 'M220.1 68.7V0H264.5V13.4H236.3V27.1H260.5V40.4H236.3V55.2H265V68.7Z'].join('');
const LRE = ['M272.3 68.7V0H288.4V55H313.7V68.7Z', 'M435.5 68.7V0H464.3Q471.9 0 476.4 2.75Q480.9 5.5 482.9 10.25Q484.9 15 484.9 20.8Q484.9 27.1 482.9 32.05Q480.9 37 476.6 40L487.2 68.7H469.9L461.7 44.4H451.6V68.7ZM451.6 31.6H461.7Q465.3 31.6 466.95 28.95Q468.6 26.3 468.6 22Q468.6 19.1 467.9 17.15Q467.2 15.2 465.65 14.1Q464.1 13 461.5 13H451.6Z', 'M492.4 68.7V0H536.8V13.4H508.6V27.1H532.8V40.4H508.6V55.2H537.3V68.7Z'].join('');

function EyeShape() {
  const clip = useId();
  return <><path className="brand-body" d={BODY}/><g className="brand-lid"><path className="brand-opening" d={OPENING}/><clipPath id={clip}><path d={OPENING}/></clipPath><g clipPath={`url(#${clip})`}><path className="brand-pupil" d={PUPIL}/></g></g></>;
}
/** Espera: o olho procurando e piscando na Starelore, um anel no Estúdio IA. */
export function Eye({ size = 44, className = '' }: { size?: number; className?: string }) {
  if (useTheme().brand === 'estudio') return <span className={`brand-spin ${className}`} style={{ width: size * .7, height: size * .7 }} aria-hidden="true"/>;
  return <svg className={`brand-eye ${className}`} viewBox="0 0 400 246" width={size} aria-hidden="true"><EyeShape/></svg>;
}
/** Marca em uso: só o nome no Estúdio IA, o logo na Starelore. */
export function Logo({ width = 132 }: { width?: number }) {
  const { brand, name } = useTheme();
  return brand === 'estudio' ? <span className="brand-name" style={{ fontSize: width / 4.6 }}>{name}</span> : <StareLogo width={width}/>;
}
/** A pupila acompanha o ponteiro, como no site. */
function StareLogo({ width }: { width: number }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce), (hover: none)').matches) return;
    let frame = 0;
    const move = (event: PointerEvent) => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { const box = svg.current?.getBoundingClientRect(); if (box) svg.current!.style.setProperty('--look', `${Math.max(-1, Math.min(1, (event.clientX - box.left - box.width * .7) / 400)) * 72}px`); }); };
    window.addEventListener('pointermove', move); return () => { cancelAnimationFrame(frame); window.removeEventListener('pointermove', move); };
  }, []);
  return <svg ref={svg} className="brand-logo" viewBox="0 -1.4 537.4 71.4" width={width} role="img" aria-label="StareLore Studio"><path fill="currentColor" d={STARE}/><path className="brand-body" d={LRE}/><g transform="translate(316.5 -1.2) scale(.28625 .28902)"><EyeShape/></g></svg>;
}
