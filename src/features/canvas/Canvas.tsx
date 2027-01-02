import {t} from '../../lib/i18n';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {CanvasNode,Project,SpacePage} from '../../../shared/project';
import {Icon} from '../../components/Icon';
import {IconButton,Tooltip} from '../../components/ui';
import {NodeCard} from './NodeCard';
import {AddPanel,type AddPick} from './AddPanel';
import {useViewport} from './useViewport';
import {useCanvasMediaImport} from './useCanvasMediaImport';
import type {CanvasImportPoint} from './mediaImport';
import './canvas.css';
import {edgeCurve} from './edges';
import {estimateNodeHeight} from '../../../shared/canvasLayout';
import {bounds,groupFrame,touches} from './arrange';
import {PagesPanel,type PageActions} from './PagesPanel';
import {SelectionBar} from './SelectionBar';
import './selection.css';
import {portPosition,useConnections,type Port} from './useConnections';
interface Props{tourMenuOpen?:boolean;tourFocus?:{id:string;key:string;relatedIds?:string[]};tourAddOpen?:boolean;/** Só os blocos da página aberta; `whole` é o Space inteiro. */
project:Project;whole:Project;pages:SpacePage[];pageId:string;pageActions:PageActions;counts:Map<string,number>;ready:boolean;selection:string[];onSelect:(id:string|null)=>void;onSelectMany:(ids:string[])=>void;onMany:(action:string,ids?:string[])=>void;runnable:number;onUpdate:(updater:(p:Project)=>Project,record?:boolean)=>void;onChange:(id:string,patch:Partial<CanvasNode>)=>void;onAction:(id:string,action:string)=>void;onModel:(id:string)=>void;onEdit:(id:string)=>void;onAdd:(pick:AddPick,point?:CanvasImportPoint,from?:Port)=>void;onUpload:(point?:CanvasImportPoint,targetId?:string)=>void;onImportMedia:(files:File[],point:CanvasImportPoint)=>Promise<void>;onSettings:()=>void;onLibrary:()=>void;undo:()=>void;redo:()=>void;canUndo:boolean;canRedo:boolean;}
const chrome='button,input,textarea,.canvas-node,.add-panel,.canvas-edge,.canvas-tools,.canvas-bottom,.canvas-import-error,.selection-bar';
type Area={x:number;y:number;width:number;height:number};
export function Canvas(props:Props){
 const {project,selection,onSelect,onSelectMany,onUpdate}=props;const selected=selection.length===1?selection[0]:null,picked=useMemo(()=>new Set(selection),[selection]);const{areaRef,still,view,moving,fit,approach,zoom,pan}=useViewport(project,props.ready,props.tourFocus,props.pageId);const[addOpen,setAddOpen]=useState(false);const[tool,setTool]=useState<'cursor'|'hand'>('cursor');const[dragged,setDragged]=useState<{ids:Set<string>;x:number;y:number}|null>(null);const movedRef=useRef(dragged);const[marquee,setMarquee]=useState<Area|null>(null);const[held,setHeld]=useState(false);const[barMenu,setBarMenu]=useState(false);const[naming,setNaming]=useState<string|null>(null);const suppressNodeClick=useRef(false);
 // Botão direito, duplo clique ou N no fundo do canvas abrem o menu no ponteiro.
 const[menu,setMenu]=useState<{x:number;y:number;from?:Port}|null>(null);const pointer=useRef<{x:number;y:number}|null>(null);
 const openMenu=useCallback((client:{x:number;y:number}|null,from?:Port)=>{const box=areaRef.current?.getBoundingClientRect();if(!box)return;const at=client??{x:box.left+box.width/2,y:box.top+box.height/2};setAddOpen(false);setMenu({x:at.x-box.left,y:at.y-box.top,from});},[areaRef]);
 const background=(target:EventTarget)=>!!areaRef.current?.contains(target as Element)&&!(target as Element).closest(chrome);
 const menuPoint=()=>menu?{x:(menu.x-view.x)/view.scale,y:(menu.y-view.y)/view.scale}:undefined;
 const{ready}=props;
 useEffect(()=>{const press=(event:KeyboardEvent)=>{if(!ready||event.key.toLowerCase()!=='n'||event.ctrlKey||event.metaKey||event.altKey||event.defaultPrevented||(event.target as Element).closest?.('input,textarea,select,[contenteditable=true],[role=dialog],[role=menu]')||document.querySelector('[role=dialog]'))return;event.preventDefault();openMenu(pointer.current);};window.addEventListener('keydown',press);return()=>window.removeEventListener('keydown',press);},[ready,openMenu]);
 const mediaImport=useCanvasMediaImport(areaRef,view,props.ready,props.onImportMedia);
 const refs=useMemo(()=>new Map(project.nodes.map(n=>[n.id,(props.whole.edges.some(e=>e.target===n.id)?props.whole:project).edges.filter(e=>e.target===n.id).map(e=>props.whole.nodes.find(n=>n.id===e.source)??project.nodes.find(n=>n.id===e.source)).filter(Boolean) as CanvasNode[]])),[project,props.whole]);
 const nodes=useMemo(()=>project.nodes.map(n=>dragged?.ids.has(n.id)?{...n,x:n.x+dragged.x,y:n.y+dragged.y}:n),[project.nodes,dragged]);
 // Altura real de cada bloco: a imagem e o texto mudam o tamanho depois de desenhados.
 const[heights,setHeights]=useState(()=>new Map<string,number>()),nodeIds=project.nodes.map(n=>n.id).join();
 useEffect(()=>{
  const observer=new ResizeObserver(entries=>setHeights(current=>{const next=new Map(current);for(const entry of entries){const element=entry.target as HTMLElement;if(element.offsetHeight)next.set(element.dataset.nodeId!,element.offsetHeight);}return[...next].some(([id,height])=>current.get(id)!==height)?next:current;}));
  areaRef.current?.querySelectorAll('.canvas-node').forEach(element=>observer.observe(element));return()=>observer.disconnect();
 },[areaRef,nodeIds]);
 const boxes=nodes.map(n=>({id:n.id,group:n.group,x:n.x,y:n.y,width:n.width,height:heights.get(n.id)??estimateNodeHeight(n)}));
 const groups=(project.groups??[]).flatMap(group=>{const members=boxes.filter(box=>box.group===group.id);return members.length?[{...group,members:members.map(box=>box.id),frame:groupFrame(members)}]:[];});
 const latest=useRef({project,selection,boxes,groups,scale:view.scale,onSelectMany,onUpdate});latest.current={project,selection,boxes,groups,scale:view.scale,onSelectMany,onUpdate};
 useEffect(()=>{
  const free=(target:EventTarget|null)=>!(target as Element|null)?.closest?.('input,textarea,button,select,[contenteditable=true],[role=dialog],[role=menu]');
  const down=(event:KeyboardEvent)=>{if(event.code!=='Space'||!free(event.target))return;event.preventDefault();setHeld(true);},up=(event:KeyboardEvent)=>{if(event.code==='Space')setHeld(false);},off=()=>setHeld(false);
  window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',off);return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',off);};
 },[]);
 /** Acompanha o ponteiro até soltar. `move` só começa depois de 4 px, para clique não virar arrasto. */
 const follow=useCallback((event:React.PointerEvent,move:(next:PointerEvent)=>void,end:(moved:boolean)=>void)=>{
  let moved=false;const startX=event.clientX,startY=event.clientY;(document.activeElement as HTMLElement|null)?.blur?.();
  const go=(next:PointerEvent)=>{if(!moved&&Math.hypot(next.clientX-startX,next.clientY-startY)<4)return;moved=true;move(next);};
  const clean=()=>{window.removeEventListener('pointermove',go);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',stop);window.removeEventListener('blur',stop);};
  const up=()=>{clean();end(moved);},stop=()=>{clean();end(false);};
  window.addEventListener('pointermove',go);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',stop);window.addEventListener('blur',stop);
 },[]);
 /** Clicar seleciona, Shift ou Ctrl soma, e arrastar leva a seleção inteira. `ids` é um grupo. */
 const press=useCallback((event:React.PointerEvent,ids:string[])=>{
  if(event.button!==0)return;
  event.stopPropagation();event.preventDefault();
  const{selection:before,scale}=latest.current,inside=ids.every(id=>before.includes(id)),add=event.shiftKey||event.ctrlKey||event.metaKey;
  const next=add?inside?before.filter(id=>!ids.includes(id)):[...new Set([...before,...ids])]:inside?before:ids;
  if(next!==before)latest.current.onSelectMany(next);
  const moving=new Set(add&&inside?[]:next),startX=event.clientX,startY=event.clientY;movedRef.current=null;
  follow(event,point=>{if(!moving.size)return;const position={ids:moving,x:(point.clientX-startX)/scale,y:(point.clientY-startY)/scale};movedRef.current=position;setDragged(position);},done=>{
   const moved=movedRef.current;movedRef.current=null;setDragged(null);
   if(done&&moved){
    // Soltou blocos avulsos dentro da moldura de um grupo: entram nele.
    const loose=latest.current.boxes.filter(box=>moving.has(box.id)),middle=loose.length&&loose.every(box=>!box.group)?bounds(loose):null;
    const home=middle&&latest.current.groups.find(group=>touches({x:middle.x+middle.width/2,y:middle.y+middle.height/2,width:0,height:0},group.frame))?.id;
    latest.current.onUpdate(p=>({...p,nodes:p.nodes.map(n=>moving.has(n.id)?{...n,x:n.x+moved.x,y:n.y+moved.y,...(home?{group:home}:{})}:n)}));
    suppressNodeClick.current=true;setTimeout(()=>{suppressNodeClick.current=false;},0);
   }else if(!moved&&!add&&inside&&before.length>ids.length)latest.current.onSelectMany(ids);
  });
 },[follow]);
 const onDrag=useCallback((event:React.PointerEvent,id:string)=>press(event,[id]),[press]);
 const onContext=useCallback(()=>setBarMenu(true),[]);
 /** Arrastar no fundo desenha a caixa; tudo que ela encosta fica selecionado. */
 const sweep=(event:React.PointerEvent)=>{
  const box=areaRef.current!.getBoundingClientRect(),at=(x:number,y:number)=>({x:(x-box.left-view.x)/view.scale,y:(y-box.top-view.y)/view.scale}),start=at(event.clientX,event.clientY),add=event.shiftKey||event.ctrlKey||event.metaKey,before=add?selection:[];
  if(!add)onSelect(null);
  follow(event,next=>{const end=at(next.clientX,next.clientY),area={x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),width:Math.abs(end.x-start.x),height:Math.abs(end.y-start.y)};setMarquee(area);const ids=[...new Set([...before,...latest.current.boxes.filter(item=>touches(item,area)).map(item=>item.id)])],now=latest.current.selection;if(ids.length!==now.length||ids.some(id=>!now.includes(id)))onSelectMany(ids);},()=>setMarquee(null));
 };
 const dragsView=(event:React.PointerEvent)=>event.button===1||event.button===0&&(held||tool==='hand'||event.pointerType==='touch');
 const chosen=boxes.filter(box=>picked.has(box.id)),many=chosen.length>1,around=many?bounds(chosen):null;
 const whole=groups.find(group=>group.members.length===chosen.length&&group.members.every(id=>picked.has(id))),top=many?Math.min(around!.y,...groups.filter(group=>group.members.some(id=>picked.has(id))).map(group=>group.frame.y)):0;
 const width=areaRef.current?.clientWidth??1200,height=areaRef.current?.clientHeight??800,over=view.y+top*view.scale-14,under=around?view.y+(Math.max(around.y+around.height,...groups.filter(group=>group.members.some(id=>picked.has(id))).map(group=>group.frame.y+group.frame.height)))*view.scale+58:0;
 // Sem espaço em cima, a barra vai para baixo da seleção: não cobre o nome do grupo.
 const below=over<64&&under<height-130,half=Math.min(250,width/2),barTop=below?under:Math.max(64,Math.min(height-70,over)),barStyle=around?{left:Math.max(half,Math.min(width-half,view.x+(around.x+around.width/2)*view.scale)),top:barTop}:{};
 const onMany=(action:string)=>{if(action==='fit')approach(project.nodes.filter(n=>picked.has(n.id)));else if(action==='rename-group')setNaming(whole?.id??null);else props.onMany(action);};
 const renameGroup=(id:string,value:string)=>{setNaming(null);const title=value.trim().slice(0,120);if(title)onUpdate(p=>p.groups?.some(group=>group.id===id&&group.title!==title)?{...p,groups:p.groups.map(group=>group.id===id?{...group,title}:group)}:p);};
 const {draft,beginConnection,clickPort,cancel}=useConnections({areaRef,nodes,edges:project.edges,view,onUpdate,onDrop:(from,client)=>openMenu(client,from)});
 const pendingNode=nodes.find(n=>n.id===menu?.from?.nodeId),pendingEnd=menuPoint();
 const pendingStart=menu?.from&&pendingNode?portPosition(pendingNode,menu.from.direction):null;
 const pendingPath=pendingStart&&pendingEnd&&menu?.from?(menu.from.direction==='out'?edgeCurve(pendingStart.x,pendingStart.y,pendingEnd.x,pendingEnd.y):edgeCurve(pendingEnd.x,pendingEnd.y,pendingStart.x,pendingStart.y)):null;
 const draftNode=nodes.find(n=>n.id===draft?.nodeId);
 const draftStart=draftNode&&draft?portPosition(draftNode,draft.direction):null;
 const draftPath=draft&&draftStart?(draft.direction==='out'?edgeCurve(draftStart.x,draftStart.y,draft.point.x,draft.point.y):edgeCurve(draft.point.x,draft.point.y,draftStart.x,draftStart.y)):null;
 return <main className={`canvas-area ${tool==='hand'||held?'hand-mode':''} ${draft?'is-connecting':''} ${moving?'viewport-moving':''}`} ref={areaRef} {...mediaImport.handlers} onClickCapture={event=>{if(suppressNodeClick.current){event.preventDefault();event.stopPropagation();suppressNodeClick.current=false;}}} onPointerMove={e=>{pointer.current={x:e.clientX,y:e.clientY};}} onPointerLeave={()=>{pointer.current=null;}} onDoubleClick={e=>{if(background(e.target))openMenu({x:e.clientX,y:e.clientY});}} onContextMenu={e=>{if(!background(e.target))return;e.preventDefault();cancel();openMenu({x:e.clientX,y:e.clientY});}} onPointerDownCapture={e=>{const target=e.target as Element;if(dragsView(e)&&e.currentTarget.contains(target)&&!target.closest('button,input,textarea,.add-panel,.canvas-tools,.canvas-bottom,.selection-bar')&&!(e.pointerType==='touch'&&target.closest('.canvas-node'))){e.preventDefault();e.stopPropagation();cancel();pan(e);}}} onPointerDown={e=>{if(e.button===1||!background(e.target))return;cancel();if(e.button===0)sweep(e);else onSelect(null);}} style={{'--unzoom':1/view.scale,backgroundPosition:`${view.x}px ${view.y}px`,backgroundSize:`${Math.max(18,32*view.scale)}px ${Math.max(18,32*view.scale)}px`} as React.CSSProperties}>
 {(mediaImport.dragging||mediaImport.importing)&&<div className={`canvas-import-feedback ${mediaImport.dragging?'is-drop-target':''}`} role="status"><Icon name="upload" size={22}/><span>{t(mediaImport.dragging?"Solte para adicionar ao canvas":"Importando arquivos…")}</span></div>}
 {mediaImport.error&&<div className="canvas-import-error" role="alert">{mediaImport.error}</div>}
 <div className="canvas-world" style={{transform:`translate(${view.x}px,${view.y}px) scale(${view.scale})`}}>
 {groups.map(group=><div key={group.id} className={`canvas-group ${group.members.every(id=>picked.has(id))?'selected':''}`} data-group-id={group.id} style={{left:group.frame.x,top:group.frame.y,width:group.frame.width,height:group.frame.height}} onPointerDown={event=>press(event,group.members)} onContextMenu={event=>{event.preventDefault();event.stopPropagation();onSelectMany(group.members);if(group.members.length>1)setBarMenu(true);}}>
  <div className="group-title">{naming===group.id?<input autoFocus aria-label={t('Nome do grupo')} maxLength={120} defaultValue={group.title} onFocus={event=>event.target.select()} onPointerDown={event=>event.stopPropagation()} onBlur={event=>renameGroup(group.id,event.target.value)} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();if(event.key==='Escape'){event.stopPropagation();event.currentTarget.value=group.title;event.currentTarget.blur();}}}/>:<strong title={t('Clique duas vezes para renomear')} onDoubleClick={event=>{event.stopPropagation();setNaming(group.id);}}>{group.title}</strong>}<small>{group.members.length}</small></div>
 </div>)}
 <svg className="canvas-edges" width="5000" height="3000" aria-label={t("Conexões entre os nós")}>{project.edges.map(edge=>{const source=nodes.find(n=>n.id===edge.source),target=nodes.find(n=>n.id===edge.target);if(!source||!target)return null;const start=portPosition(source,'out'),end=portPosition(target,'in');const d=edgeCurve(start.x,start.y,end.x,end.y);return <g key={edge.id} className={`canvas-edge ${picked.has(source.id)||picked.has(target.id)?'highlighted':''}`}><path className="edge-line" d={d}/><path className="edge-flow" d={d}/><path className="edge-hit" d={d} tabIndex={0} role="button" aria-label={t("Remover conexão")} onClick={()=>onUpdate(p=>({...p,edges:p.edges.filter(e=>e.id!==edge.id)}))} onKeyDown={e=>{if(e.key==='Enter'||e.key==='Delete')onUpdate(p=>({...p,edges:p.edges.filter(e=>e.id!==edge.id)}));}}/></g>;})}{draftPath&&<path className="connection-preview" d={draftPath}/>}{pendingPath&&<path className="connection-preview is-waiting" d={pendingPath}/>}</svg>
 {nodes.map(node=><NodeCard tourMenuOpen={props.tourMenuOpen&&selected===node.id?true:undefined} key={node.id} node={node} selected={picked.has(node.id)} among={many&&picked.has(node.id)} pages={props.pages} pageId={props.pageId} onContext={onContext} references={refs.get(node.id)??[]} onSelect={onSelect} onEdit={props.onEdit} onChange={props.onChange} onAction={props.onAction} onDrag={onDrag} onConnect={clickPort} onConnectStart={beginConnection} connectionDirection={draft?.direction} connectionSource={draft?.nodeId} connectionTarget={draft?.hoveredId} onModel={props.onModel}/>)}
 {around&&!marquee&&<div className="selection-outline" style={{left:around.x,top:around.y,width:around.width,height:around.height}}/>}
 {marquee&&<div className="marquee" style={{left:marquee.x,top:marquee.y,width:marquee.width,height:marquee.height}}/>}
 </div>
 {around&&!marquee&&!dragged&&<SelectionBar style={barStyle} low={below||barTop<115} count={chosen.length} runnable={props.runnable} grouped={!!whole} inGroup={chosen.some(box=>box.group)} pages={props.pages} pageId={props.pageId} menuOpen={barMenu} onMenuOpen={setBarMenu} onAction={onMany}/>}
 <nav className="canvas-tools" aria-label={t("Ferramentas do canvas")}><IconButton icon={(props.tourAddOpen??addOpen)?'close':'plus'} label={t("Adicionar nó")} onClick={()=>setAddOpen(!addOpen)} active={props.tourAddOpen??addOpen}/><i/><IconButton icon="cursor" label={t("Selecionar")} active={tool==='cursor'} onClick={()=>setTool('cursor')}/><IconButton icon="hand" label={t("Mover canvas")} active={tool==='hand'} onClick={()=>setTool('hand')}/><i/><IconButton icon="text" label={t("Adicionar nota")} onClick={()=>props.onAdd({kind:'text'})}/><IconButton icon="upload" label={t("Importar referência")} onClick={()=>props.onUpload()}/><i/><IconButton icon="undo" label={t("Desfazer")} disabled={!props.canUndo} onClick={props.undo}/><IconButton icon="redo" label={t("Refazer")} disabled={!props.canRedo} onClick={props.redo}/><i/><IconButton icon="settings" label={t("Configurações")} onClick={props.onSettings}/></nav>
 {(props.tourAddOpen??addOpen)&&<AddPanel onClose={()=>setAddOpen(false)} onAdd={pick=>{props.onAdd(pick);setAddOpen(false);}} onUpload={()=>props.onUpload()} onLibrary={props.onLibrary}/>}
 {menu&&<AddPanel key={`${menu.x},${menu.y}`} at={menu} connecting={menu.from?.direction} onClose={()=>setMenu(null)} onAdd={pick=>{still.current=true;props.onAdd(pick,menuPoint(),menu.from);setMenu(null);}} onUpload={()=>{props.onUpload(menuPoint(),menu.from?.nodeId);setMenu(null);}} onLibrary={props.onLibrary}/>}
 <div className="canvas-bottom"><PagesPanel pages={props.pages} current={props.pageId} counts={props.counts} actions={props.pageActions}/><div className="zoom-controls"><IconButton icon="expand" label={t("Ajustar ao conteúdo")} onClick={fit}/><i/><IconButton icon="minus" label={t("Diminuir zoom")} onClick={()=>zoom(-.1)}/><Tooltip content={t("Ajustar ao conteúdo")}><button className="zoom-number" onClick={fit} aria-label={`${t("Ajustar ao conteúdo")}: ${Math.round(view.scale*100)}%`}>{Math.round(view.scale*100)}%</button></Tooltip><IconButton icon="plus" label={t("Aumentar zoom")} onClick={()=>zoom(.1)}/></div></div>
 </main>;
}
