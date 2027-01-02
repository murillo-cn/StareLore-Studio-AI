import {Ajv2020, type ValidateFunction} from 'ajv/dist/2020.js';
import {readFileSync} from 'node:fs';
import {writeMentions} from '../shared/mentions.js';
import {HttpError} from './errors.js';
import type {AudioLimits,VideoLimits} from '../shared/modelCatalog.js';

type Json = Record<string, any>;
export interface HiggsfieldEntry {id:string;name:string;kind:'image'|'video';sourceUrl:string;schema:Json;canonicalId?:string;family?:string}
const validators=new WeakMap<Json,ValidateFunction>();
const ajv=new Ajv2020({strict:false,allErrors:true,validateFormats:false,allowUnionTypes:true});
const imageArrays=['image_urls','reference_image_urls','reference_images','input_images'];
const imageSingles=['image_url','image','input_image','reference_image','image_reference_url','start_image_url','first_frame_url','first_frame_image','end_image_url','last_frame_url','last_frame_image','last_image_url'];
const basicInputs=new Set(['prompt','aspect_ratio','resolution','duration','num_images','num_outputs','n','batch_size','generate_audio','sound']);
const docsOrigin='https://docs.higgsfield.ai';


function property(schema:Json):Json {const variants=schema.anyOf??schema.oneOf;const chosen=Array.isArray(variants)?{...schema,...variants.find(item=>item.type!=='null')}:schema;return Array.isArray(chosen.type)?{...chosen,type:chosen.type.find((item:string)=>item!=='null')}:chosen;}
function validator(schema:Json){let result=validators.get(schema);if(!result){result=ajv.compile(schema);validators.set(schema,result);}return result;}
function strings(value:unknown):string[]{return Array.isArray(value)?value.filter((item):item is string=>typeof item==='string'):[];}
function defaultValue(schema:Json){return schema.const!==undefined?schema.const:schema.default;}
function isImageField(name:string,schema:Json){const p=property(schema);return(imageSingles.includes(name)&&p.type==='string')||(imageArrays.includes(name)&&p.type==='array'&&property(p.items??{}).type==='string');}
export function identity(entry:HiggsfieldEntry){
 if(entry.canonicalId)return entry.canonicalId;
 const [base,...variants]=entry.name.split(' — ');
 // Editar e estender partem de um vídeo pronto: são outra ferramenta, não outra rota do mesmo modelo.
 const task=/video-edit$|muse-video[^/]*\/edit$/.test(entry.id)?'Editar vídeo':/extend$/.test(entry.id)?'Estender vídeo':'';
 const variant=variants.join(' ').replace(/\b(?:text to image|image to image|text to video|image to video|reference to video|generate and edit|generate|edit images?|video edit|video extend|first(?: and)? last frames?|image reference|video reference)\b/gi,'').replace(/[·—]+/g,' ').replace(/\s+/g,' ').trim();
 return [entry.family??base,variant,task].filter(Boolean).join(' ').replace(/\s+API$/i,'').trim();
}

function requirements(schema:Json,referenceFields:string[]){
 const required=new Set(strings(schema.required));
 const defaults=Object.fromEntries(Object.entries(schema.properties??{}).map(([name,p])=>[name,defaultValue(property(p as Json))]).filter(([,value])=>value!==undefined));
 const visit=(part:Json)=>{
  if(part.if){
   const imageAlternative=strings(part.if.required).filter(name=>referenceFields.includes(name));
   if(imageAlternative.length&&part.else)for(const name of imageAlternative)required.add(name);
   else{const branch=validator(part.if)(defaults)?part.then:part.else;if(branch){for(const name of strings(branch.required))required.add(name);visit(branch);}}
  }
  if(Array.isArray(part.allOf))for(const child of part.allOf)visit(child);
 };
 visit(schema);return[...required];
}
function audioControl(properties:Record<string,Json>){
 if(property(properties.generate_audio??{}).type==='boolean')return{field:'generate_audio',on:true,off:false};
 const sound=property(properties.sound??{});
 if(sound.enum?.includes('on')&&sound.enum.includes('off'))return{field:'sound',on:'on',off:'off'};
 return undefined;
}
const sampleImage='https://example.com/a.png',sampleVideo='https://example.com/a.mp4',sampleAudio='https://example.com/a.mp3';
function mediaFields(properties:Record<string,Json>,kind:'video'|'audio'){
 const single=property(properties[`${kind}_url`]??{}).type==='string',list=property(properties[`${kind}_urls`]??{});
 return{single,list:list.type==='array'?Number(list.maxItems??1):0};
}
function defaultsOf(properties:Record<string,Json>){
 const body:Json={};
 // Um padrão nulo quer dizer "não envie": o provedor recusa null em campo numérico.
 for(const[name,schema]of Object.entries(properties)){const value=defaultValue(property(schema));if(value!==undefined&&value!==null)body[name]=structuredClone(value);}
 return body;
}
/** Jeitos de encaixar as mídias nos campos do modelo, do mais ao menos comum. O schema oficial decide qual vale. */
function placements(entry:HiggsfieldEntry,images:string[],videos:string[],audios:string[]=[]):Json[]{
 const properties=entry.schema.properties as Record<string,Json>;const fields=Object.keys(properties).filter(name=>isImageField(name,properties[name]));
 let films:Json={};
 for(const[kind,urls]of[['video',videos],['audio',audios]]as const){
  if(!urls.length)continue;
  const field=mediaFields(properties,kind);if(urls.length>(field.single?1:0)+field.list)return[];
  const rest=field.single?urls.slice(1):urls;
  films={...films,...(field.single?{[`${kind}_url`]:urls[0]}:{}),...(rest.length?{[`${kind}_urls`]:rest}:{})};
 }
 if(!images.length)return[films];
 const array=imageArrays.find(name=>fields.includes(name)),first=imageSingles.find(name=>fields.includes(name)&&!/(?:end|last)/.test(name)),last=imageSingles.find(name=>fields.includes(name)&&/(?:end|last)/.test(name));
 return[
  ...(array?[{[array]:images}]:[]),
  ...(first&&images.length===1?[{[first]:images[0]}]:[]),
  ...(first&&last&&images.length===2?[{[first]:images[0],[last]:images[1]}]:[]),
  ...(first&&array&&images.length>1?[{[first]:images[0],[array]:images.slice(1)}]:[]),
 ].map(images=>({...images,...films}));
}
/** O schema não conta, mas a documentação sim: nestes, áudio sozinho é recusado. */
const needsVisual=(entry:HiggsfieldEntry)=>/seedance-2\.[06]|minimax\/h3/.test(entry.id);
function accepts(entry:HiggsfieldEntry,images:number,videos:number,audios=0){
 if(audios&&!images&&!videos&&needsVisual(entry))return false;
 const defaults={...defaultsOf(entry.schema.properties),...(entry.schema.properties.prompt?{prompt:'cena'}:{})};
 return placements(entry,Array(images).fill(sampleImage),Array(videos).fill(sampleVideo),Array(audios).fill(sampleAudio)).some(media=>validator(entry.schema)({...defaults,...media}));
}
export function describeHiggsfield(entry:HiggsfieldEntry){
 const properties=(entry.schema?.properties??{})as Record<string,Json>;const referenceFields=Object.keys(properties).filter(name=>isImageField(name,properties[name]));
 let requiredInputs=strings(entry.schema?.required);let unavailableReason:string|undefined;
 try{requiredInputs=requirements(entry.schema,referenceFields);validator(entry.schema);}catch{unavailableReason='O schema oficial deste modelo ainda não está disponível.';}
 const video=entry.kind==='video'?mediaFields(properties,'video'):{single:false,list:0},videoMax=(video.single?1:0)+video.list;let videoMin=0;
 const sound=entry.kind==='video'?mediaFields(properties,'audio'):{single:false,list:0};let audioMax=(sound.single?1:0)+sound.list,soundAlone=false;
 if(!unavailableReason&&entry.schema?.properties){
  const text=accepts(entry,0,0),image=accepts(entry,1,0),film=!!videoMax&&accepts(entry,0,1),both=!!videoMax&&accepts(entry,1,1);
  soundAlone=!!audioMax&&accepts(entry,0,0,1);
  if(audioMax&&!soundAlone&&!accepts(entry,1,0,1)&&!(videoMax&&(accepts(entry,0,1,1)||accepts(entry,1,1,1))))audioMax=0;
  if(!text&&!image&&(film||both))videoMin=1;
  // Alternativas ("imagem ou vídeo ou áudio") não são exigências: o que vale é o que o schema aceita de fato.
  requiredInputs=requiredInputs.filter(name=>basicInputs.has(name)||defaultValue(property(properties[name]??{}))!==undefined);
  if(!text&&(image&&!videoMin||!film&&both))requiredInputs.push(referenceFields.find(name=>strings(entry.schema.required).includes(name))??referenceFields[0]);
  if(videoMin)requiredInputs.push(video.single?'video_url':'video_urls');
  if(!text&&!image&&!film&&!both)unavailableReason='Este fluxo exige entradas que o editor ainda não oferece.';
 }
 const unsupported=requiredInputs.filter(name=>!basicInputs.has(name)&&!referenceFields.includes(name)&&!/^video_urls?$/.test(name)&&defaultValue(property(properties[name]??{}))===undefined);
 if(unsupported.length)unavailableReason='Este fluxo exige entradas que o editor ainda não oferece.';
 if(/(?:\/train(?:ing)?|soul-id)/i.test(entry.id))unavailableReason='Este fluxo é de treinamento, não de geração de mídia.';
 if(!entry.schema?.properties)unavailableReason='O schema oficial deste modelo ainda não está disponível.';
 const values=(field:string)=>property(properties[field]??{}).enum??[];
 const countField=['num_images','num_outputs','n','batch_size'].find(name=>properties[name]);const countSchema=property(properties[countField??'']??{});const durationSchema=property(properties.duration??{});
 const audioField=entry.kind==='video'?audioControl(properties):undefined;const audio=!!audioField;
 const defaults={...(audio?{generateAudio:defaultValue(property(properties[audioField!.field]))===undefined?true:defaultValue(property(properties[audioField!.field]))===audioField!.on}:{}),aspectRatio:defaultValue(property(properties.aspect_ratio??{})),resolution:defaultValue(property(properties.resolution??{})),duration:Number(defaultValue(durationSchema))>0?Number(defaultValue(durationSchema)):undefined,count:countField?defaultValue(countSchema)??1:1};
 const counts=countField?(Array.isArray(countSchema.enum)?countSchema.enum.filter((n:unknown)=>typeof n==='number'&&n>=1&&n<=4):[1,2,3,4].filter(n=>n>=(countSchema.minimum??1)&&n<=(countSchema.maximum??4))):[1];
 return{id:entry.id,name:entry.name,provider:'higgsfield' as const,kind:entry.kind,canonicalId:identity(entry),supported:!unavailableReason,...(unavailableReason?{unavailableReason}:{}),capabilities:{...(entry.kind==='video'?{audio}:{}),requiredInputs,referenceFields,...(videoMax?{videoReferences:{max:videoMax,...(videoMin?{min:videoMin}:{}),mb:100,types:['video/mp4','video/quicktime']} as VideoLimits}:{}),...(audioMax?{audioReferences:{max:audioMax,mb:15,types:['audio/mpeg','audio/wav'],...(/seedance-2\.0/.test(entry.id)?{totalSeconds:15}:/wan-3\.0/.test(entry.id)?{totalSeconds:30}:{}),...(soundAlone?{}:{needsVisual:true})} as AudioLimits}:{}),aspectRatios:values('aspect_ratio'),resolutions:values('resolution'),durations:values('duration').map(Number).filter(Number.isFinite),durationRange:properties.duration&&durationSchema.const===undefined?{min:durationSchema.minimum,max:durationSchema.maximum}:undefined,counts,defaults,sourceUrl:entry.sourceUrl}};
}

function preferred(schema:Json,value:unknown,field:string){const p=property(schema);const choices=Array.isArray(p.enum)?p.enum:undefined;let candidate=value;
 if(p.type==='string'&&typeof candidate==='number')candidate=String(candidate);
 if(choices){const match=choices.find(item=>typeof item==='string'&&typeof candidate==='string'?item.toLowerCase()===candidate.toLowerCase():item===candidate);if(match!==undefined)return match;
  // 1K is the legacy editor's automatic size. Other explicit values must pass
  // the official schema; never silently downgrade a requested paid output.
  if(field==='resolution'&&String(candidate).toLowerCase()==='1k'&&defaultValue(p)!==undefined)return defaultValue(p);
 }
 return candidate;
}

export function buildHiggsfieldInput(entry:HiggsfieldEntry,input:{prompt:string;aspectRatio:string;resolution:string;duration?:number;generateAudio?:boolean;count:number;references:string[];videos?:string[];audios?:string[]}){
 const videos=input.videos??[],audios=input.audios??[];const description=describeHiggsfield(entry);if(!description.supported)throw new HttpError(400,description.unavailableReason!,'unsupported_model');
 const properties=entry.schema.properties as Record<string,Json>;const body=defaultsOf(properties);
 const proposed:Json={prompt:writeMentions(input.prompt,'higgsfield',entry.id),aspect_ratio:input.aspectRatio,resolution:input.resolution,duration:input.duration,num_images:input.count,num_outputs:input.count,n:input.count,batch_size:input.count};
 for(const[name,value]of Object.entries(proposed))if(value!==undefined&&properties[name]&&property(properties[name]).const===undefined){const selected=preferred(properties[name],value,name);if(selected!==undefined)body[name]=selected;}
 const audio=entry.kind==='video'?audioControl(properties):undefined;
 if(audio&&input.generateAudio!==undefined)body[audio.field]=input.generateAudio?audio.on:audio.off;
 const fields=description.capabilities.referenceFields;
 if(input.count>1&&!['num_images','num_outputs','n','batch_size'].some(name=>properties[name]))throw new HttpError(400,'Este modelo gera uma saída por solicitação.','unsupported_count');
 if(videos.length){
  const limits=description.capabilities.videoReferences;
  if(!limits)throw new HttpError(400,'Este modelo não aceita vídeo de referência.','unsupported_references');
  if(videos.length>limits.max)throw new HttpError(400,`Este modelo aceita no máximo ${limits.max} ${limits.max===1?'vídeo':'vídeos'} de referência.`,'unsupported_references');
 }else if(description.capabilities.videoReferences?.min)throw new HttpError(400,'Este modelo parte de um vídeo. Adicione um vídeo de referência.','missing_references');
 if(audios.length){
  const limits=description.capabilities.audioReferences;
  if(!limits)throw new HttpError(400,'Este modelo não aceita áudio de referência.','unsupported_references');
  if(audios.length>limits.max)throw new HttpError(400,`Este modelo aceita no máximo ${limits.max} ${limits.max===1?'áudio':'áudios'} de referência.`,'unsupported_references');
  if(limits.needsVisual&&!input.references.length&&!videos.length)throw new HttpError(400,'Neste modelo o áudio precisa de uma imagem ou de um vídeo junto.','missing_references');
 }
 if(!input.references.length&&!videos.length&&!audios.length&&description.capabilities.requiredInputs.some(name=>fields.includes(name)))throw new HttpError(400,'Conecte uma referência de imagem para usar este modelo.','missing_references');
 if(input.references.length&&!fields.length)throw new HttpError(400,'Este modelo não aceita imagem de referência.','unsupported_references');
 const options=placements(entry,input.references,videos,audios);
 if(!options.length)throw new HttpError(400,'Este fluxo não aceita esta quantidade de referências.','unsupported_references');
 const validate=validator(entry.schema);const chosen=options.find(media=>validate({...body,...media}))??options[0];Object.assign(body,chosen);
 if(!validate(body)){
  const missing=(validate.errors??[]).filter(error=>error.keyword==='required').map(error=>String(error.params.missingProperty));
  if(missing.some(name=>fields.includes(name)))throw new HttpError(400,'Conecte uma referência de imagem para usar este modelo.','missing_references');
  throw new HttpError(400,'As opções ou referências não atendem ao schema deste modelo.','invalid_model_input');
 }
 return body;
}

export function selectHiggsfield(entries:HiggsfieldEntry[],id:string,kind:'image'|'video',references:number|boolean,videos=0,cited=false,audios=0){
 const selected=entries.find(entry=>entry.id===id&&entry.kind===kind);if(!selected)throw new HttpError(400,'Selecione um modelo do catálogo Higgsfield.','unsupported_model');
 const initial=describeHiggsfield(selected);if(!initial.supported)throw new HttpError(400,initial.unavailableReason!,'unsupported_model');
 const count=typeof references==='number'?references:references?1:0;
 const suitable=(entry:HiggsfieldEntry)=>{
  return describeHiggsfield(entry).supported&&accepts(entry,count,videos,audios);
 };
 // Citou a referência no texto: prefere a rota que a lê como referência, não como primeiro quadro.
 const asReference=cited&&count===1&&/image-to-video/.test(id)?entries.find(entry=>entry.kind===kind&&/reference-to-video/.test(entry.id)&&identity(entry)===identity(selected)&&suitable(entry)):undefined;
 if(asReference)return asReference;
 if(suitable(selected))return selected;
 const same=entries.filter(entry=>entry.kind===kind&&identity(entry)===identity(selected));
 // Sem rota que sirva, devolve a que aceita áudio: é ela que sabe dizer o que falta.
 return same.find(suitable)??(audios?same.find(entry=>describeHiggsfield(entry).capabilities.audioReferences):undefined)??selected;
}

// The documented snapshot is reviewed as a unit. Never replace it with a partial
// crawl of documentation navigation links, which can cross model categories.
export class HiggsfieldCatalog{
 private cache:{entries:HiggsfieldEntry[];source:'cached';verifiedAt:string};
 constructor(seed?:HiggsfieldEntry[]){
  const snapshot=seed?{models:seed,verifiedAt:new Date().toISOString()}:JSON.parse(readFileSync(new URL('./higgsfield-catalog.json',import.meta.url),'utf8'));
  const entries=snapshot.models as HiggsfieldEntry[];
  if(!Array.isArray(entries)||new Set(entries.map(entry=>entry.id)).size!==entries.length||entries.some(entry=>!entry.schema?.properties||!['image','video'].includes(entry.kind)))throw new Error('Invalid Higgsfield catalog snapshot');
  this.cache={entries,source:'cached',verifiedAt:snapshot.verifiedAt};
 }
 async entries(){return this.cache;}
 async models(kind:'image'|'video'|'motion'){return{models:this.cache.entries.filter(entry=>entry.kind===kind).map(describeHiggsfield),source:this.cache.source,verifiedAt:this.cache.verifiedAt,sourceUrl:docsOrigin+'/docs/models',scope:'public-documentation'};}
}
