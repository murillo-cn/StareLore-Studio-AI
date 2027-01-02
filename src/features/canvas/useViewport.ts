import {useCallback,useEffect,useRef,useState} from 'react';
import type {CanvasNode,Project} from '../../../shared/project';
import {nodeHeight} from './layout';
export function useViewport(project:Project,ready:boolean,focusTarget?:{id:string;key:string;relatedIds?:string[]},pageId=''){
 const viewKey=`${project.id}:${pageId}`,saved=useRef(new Map<string,{x:number;y:number;scale:number}>());
 const areaRef=useRef<HTMLDivElement>(null);
 const fittedProject=useRef<string|null>(null);
 const knownNodes=useRef<{projectId:string;ids:Set<string>}|null>(null);
 const animationTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const still=useRef(false); // Inserido onde a pessoa clicou: a vista só anda se o nó ficar escondido.
 const [moving,setMoving]=useState(false);
 const [view,setView]=useState({x:0,y:0,scale:.7});
 const viewRef=useRef(view);viewRef.current=view;
 const fitTo=useCallback((nodes:CanvasNode[],head=45)=>{const box=areaRef.current?.getBoundingClientRect();if(!box)return;const left=nodes.length?Math.min(...nodes.map(n=>n.x)):100;const top=nodes.length?Math.min(...nodes.map(n=>n.y)):100;const right=nodes.length?Math.max(...nodes.map(n=>n.x+n.width)):1000;const bottom=nodes.length?Math.max(...nodes.map(n=>n.y+nodeHeight(n))):700;const w=right-left+50,h=bottom-top+30;const scale=Math.max(.25,Math.min((box.width-145)/w,(box.height-45-head)/h,1.2));setView({x:85+(box.width-145-w*scale)/2-left*scale,y:head+(box.height-45-head-h*scale)/2-top*scale,scale});},[]);
 const fit=useCallback(()=>fitTo(project.nodes),[fitTo,project.nodes]);
 const approach=useCallback((nodes:CanvasNode[])=>{setMoving(true);clearTimeout(animationTimer.current);fitTo(nodes,150);animationTimer.current=setTimeout(()=>setMoving(false),320);},[fitTo]);
 useEffect(()=>{if(!ready||fittedProject.current===viewKey)return;if(fittedProject.current)saved.current.set(fittedProject.current,viewRef.current);fittedProject.current=viewKey;const before=saved.current.get(viewKey);setMoving(false);if(before)setView(before);else fit();},[ready,viewKey,fit]); // Cada página abre inteira na primeira vez e depois volta onde a pessoa parou.
 const reveal=useCallback((target:CanvasNode|CanvasNode[])=>{
  const nodes=Array.isArray(target)?target:[target];if(!nodes.length)return;
  const box=areaRef.current?.getBoundingClientRect();if(!box)return;
  const inspector=document.querySelector('.node-inspector')?.getBoundingClientRect();
  const availableWidth=inspector?Math.min(box.width,Math.max(260,inspector.left-box.left)):box.width;
  const left=Math.min(...nodes.map(node=>node.x)),top=Math.min(...nodes.map(node=>node.y));
  const width=Math.max(...nodes.map(node=>node.x+node.width))-left;
  const height=Math.max(...nodes.map(node=>node.y+nodeHeight(node)))-top;
  setMoving(true);clearTimeout(animationTimer.current);
  setView(current=>{
   const scale=Math.max(.2,Math.min(current.scale,(availableWidth-160)/(width+80),(box.height-160)/height));
   return{scale,x:80+(availableWidth-80)/2-(left+width/2)*scale,y:box.height/2-(top+height/2)*scale};
  });
  animationTimer.current=setTimeout(()=>setMoving(false),320);
 },[]);
 useEffect(()=>{
  if(!ready)return;
  const previous=knownNodes.current;
  knownNodes.current={projectId:viewKey,ids:new Set(project.nodes.map(node=>node.id))};
  if(!previous||previous.projectId!==viewKey)return;
  const added=project.nodes.filter(node=>!previous.ids.has(node.id));
  const sources=new Set(added.flatMap(node=>node.generatedFrom?[node.generatedFrom]:[]));
  if(!added.length)return;
  const box=areaRef.current?.getBoundingClientRect(),inspector=document.querySelector('.node-inspector')?.getBoundingClientRect(),current=viewRef.current;
  const kept=still.current&&!!box;still.current=false;
  if(kept&&added.every(node=>{const x=node.x*current.scale+current.x,y=node.y*current.scale+current.y;return x>=0&&y>=0&&x+node.width*current.scale<=(inspector?inspector.left-box.left:box.width)&&y+Math.min(nodeHeight(node),260)*current.scale<=box.height;}))return;
  reveal([...added,...project.nodes.filter(node=>sources.has(node.id)&&!added.includes(node))]);
 },[ready,viewKey,project.nodes,reveal]);
 useEffect(()=>{
  if(!ready||!focusTarget)return;
  const node=project.nodes.find(node=>node.id===focusTarget.id);
  if(node)reveal([node,...project.nodes.filter(item=>focusTarget.relatedIds?.includes(item.id))]);
 },[ready,focusTarget,project.nodes,reveal]);
 useEffect(()=>()=>clearTimeout(animationTimer.current),[]);

 const zoom=(delta:number)=>{setMoving(false);setView(v=>{const rect=areaRef.current?.getBoundingClientRect();const scale=Math.min(2,Math.max(.2,v.scale+delta));const cx=(rect?.width??1200)/2,cy=(rect?.height??800)/2;return {scale,x:cx-(cx-v.x)*scale/v.scale,y:cy-(cy-v.y)*scale/v.scale};});};
 const pan=(e:React.PointerEvent)=>{setMoving(false);if(e.button!==0&&e.button!==1)return;const start={...view};const target=e.currentTarget;target.setPointerCapture(e.pointerId);const move=(ev:PointerEvent)=>setView({scale:start.scale,x:start.x+(ev.clientX-e.clientX),y:start.y+(ev.clientY-e.clientY)});const end=()=>{target.removeEventListener('pointermove',move as EventListener);target.removeEventListener('pointerup',end);};target.addEventListener('pointermove',move as EventListener);target.addEventListener('pointerup',end,{once:true});};
 useEffect(()=>{const el=areaRef.current;if(!el)return;const wheel=(e:WheelEvent)=>{if((e.target as Element).closest?.('.pages-panel,.add-panel'))return;/* Texto em edição, ou a lista do @, rola por dentro; Ctrl continua sendo zoom. */const inner=(e.target as Element).closest?.('textarea:focus,.mention-list');if(inner&&!e.ctrlKey&&!e.metaKey&&inner.scrollHeight>inner.clientHeight)return;setMoving(false);e.preventDefault();if(e.ctrlKey||e.metaKey){const box=el.getBoundingClientRect();setView(v=>{const scale=Math.min(2,Math.max(.2,v.scale*Math.exp(-e.deltaY*.006)));const x=e.clientX-box.left,y=e.clientY-box.top;return {scale,x:x-(x-v.x)*scale/v.scale,y:y-(y-v.y)*scale/v.scale};});}else{setView(v=>({...v,x:v.x-e.deltaX,y:v.y-e.deltaY}));}};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);},[]);
 return {areaRef,still,view,moving,setView,fit,approach,zoom,pan};
}
