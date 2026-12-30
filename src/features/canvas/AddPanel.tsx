import {useI18n} from '../../lib/i18n';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {NodeKind} from '../../../shared/project';
import {Icon,type IconName} from '../../components/Icon';
type Entry={id:string;title:string;category:string;icon:IconName;color:string;kind?:NodeKind};
const media:Entry[]=[{id:'upload',title:'Carregar',category:'Do computador',icon:'upload',color:''},{id:'library',title:'Recursos',category:'Deste Space',icon:'folder',color:''}];
const nodes:Entry[]=[{id:'image',kind:'image',title:'Gerar imagem',category:'Imagem',icon:'generate-image',color:'blue'},{id:'video',kind:'video',title:'Gerar vídeo',category:'Vídeo',icon:'video',color:'green'},{id:'motion',kind:'motion',title:'Motion',category:'Motion',icon:'motion',color:'pink'},{id:'text',kind:'text',title:'Texto',category:'Utilidades',icon:'text',color:'purple'}];
const plain=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
/** `connecting`: puxando de uma saída (`out`), arquivo não recebe ligação; de uma entrada, pode ser um arquivo enviado.
 *  Com `at`, abre no ponteiro; sem ele, encostado na barra de ferramentas. */
export function AddPanel({at,connecting,onAdd,onUpload,onClose,onLibrary}:{at?:{x:number;y:number};connecting?:'in'|'out';onAdd:(kind:NodeKind)=>void;onUpload:()=>void;onClose:()=>void;onLibrary:()=>void}){
 const{t}=useI18n();const[query,setQuery]=useState('');const[filter,setFilter]=useState('Todos');const[active,setActive]=useState(0);
 const panel=useRef<HTMLElement>(null);const search=useRef<HTMLInputElement>(null);const[place,setPlace]=useState<React.CSSProperties>();
 const matches=(entry:Entry)=>plain(`${t(entry.title)} ${t(entry.category)}`).includes(plain(query.trim()));
 const shownMedia=filter==='Todos'?media.filter(entry=>(!connecting||connecting==='in'&&entry.id==='upload')&&matches(entry)):[],shownNodes=nodes.filter(entry=>(filter==='Todos'||entry.category===filter)&&matches(entry)),shown=[...shownMedia,...shownNodes],current=Math.min(active,shown.length-1);
 const x=at?.x,y=at?.y;
 useLayoutEffect(()=>{
  if(x===undefined||y===undefined)return;const element=panel.current!,area=element.parentElement!;
  setPlace({left:Math.max(8,Math.min(x,area.clientWidth-element.offsetWidth-8)),top:Math.max(8,Math.min(y,area.clientHeight-element.offsetHeight-8))});
 },[x,y]);
 useEffect(()=>search.current?.focus({preventScroll:true}),[]);
 const close=useRef(onClose);close.current=onClose;
 useEffect(()=>{if(x===undefined)return;const outside=(event:PointerEvent)=>{if(!panel.current?.contains(event.target as Node))close.current();};document.addEventListener('pointerdown',outside,true);return()=>document.removeEventListener('pointerdown',outside,true);},[x]);
 const choose=(entry?:Entry)=>{if(!entry)return;if(entry.kind)onAdd(entry.kind);else if(entry.id==='upload')onUpload();else onLibrary();};
 const press=(event:React.KeyboardEvent)=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose();}
  else if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(shown.length)setActive((current+(event.key==='ArrowDown'?1:-1)+shown.length)%shown.length);}
  else if(event.key==='Enter'&&event.target instanceof HTMLInputElement){event.preventDefault();choose(shown[current]);}
 };
 const row=(entry:Entry)=>{const index=shown.indexOf(entry);return <button key={entry.id} className={`add-item ${index===current?'active':''}`} onPointerMove={()=>index!==current&&setActive(index)} onClick={()=>choose(entry)}><span className={`tool-glyph ${entry.color}`}><Icon name={entry.icon} size={20}/></span><span><strong>{t(entry.title)}</strong><small>{t(entry.category)}</small></span></button>;};
 return <aside ref={panel} className={`add-panel ${at?'at-pointer':''}`} style={at?place??{left:at.x,top:at.y}:undefined} aria-label={t("Adicionar nó")} onKeyDown={press} onContextMenu={event=>event.preventDefault()}>
  <div className="panel-search"><Icon name="search" size={18}/><input ref={search} placeholder={t("Pesquisar")} aria-label={t("Pesquisar ferramentas")} value={query} onChange={event=>{setQuery(event.target.value);setActive(0);}}/><button className="icon-button" aria-label={t("Fechar ferramentas")} onClick={onClose}><Icon name="close" size={16}/></button></div>
  <div className="add-categories">{['Todos','Imagem','Vídeo','Motion','Utilidades'].map(tab=><button key={tab} className={filter===tab?'active':''} onClick={()=>{setFilter(tab);setActive(0);}}>{t(tab)}</button>)}</div>
  <div className="add-panel-body">{shownMedia.length>0&&<><span className="section-label">{t("MÍDIA")}</span>{shownMedia.map(row)}</>}{shownMedia.length>0&&shownNodes.length>0&&<div className="panel-separator"/>}{shownNodes.length>0&&<><span className="section-label">{t("NÓS")}</span>{shownNodes.map(row)}</>}{!shown.length&&<p className="add-empty">{t("Nada com esse nome.")}</p>}</div>
  <footer><span><kbd>N</kbd>{t("Abrir")}</span><span><kbd>↑↓</kbd>{t("Navegar")}</span><span><kbd>⏎</kbd>{t("Inserir")}</span></footer>
 </aside>;
}
