/* MindCapture / MindMerge portable format v1. No network or storage. */
(function(root){
'use strict';
const FORMAT='mindcapture-encrypted-v1', PAYLOAD='mindcapture-transfer-v1', ITER=600000, KDF='PBKDF2-SHA256', CIPHER='AES-256-GCM', MAX_FILE=50*1024*1024, MAX_TOTAL=250*1024*1024;
const SPER=['stimulus','perception','emotion','reaction'], TYPES=[...SPER,'condition','intervention','reflection'], FIELDS=['events','reflections','consultations'];
const enc=new TextEncoder(), dec=new TextDecoder('utf-8',{fatal:true});
const fail=m=>{throw new Error(m)}, obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x), str=x=>typeof x==='string', sid=x=>str(x)&&x.length>0&&x.length<=512, ts=x=>str(x)&&Number.isFinite(Date.parse(x)), uuid=()=>crypto.randomUUID();
const clone=x=>JSON.parse(JSON.stringify(x));
const positions=[[0,3],[1,3],[1,2],[1,1],[0,1],[-1,1],[-1,2],[-1,3]];
const recordType=e=>e.kind==='orphan'?'point':e.kind==='synapse'?'sequence':e.kind==='checkin'?'checkin':e.kind==='flash'?'flash':undefined;
const guard=(x,depth=0)=>{if(depth>60)fail('Structură prea adâncă.');if(Array.isArray(x))for(const v of x)guard(v,depth+1);else if(obj(x))for(const k of Object.keys(x)){if(['__proto__','prototype','constructor'].includes(k))fail('Câmp nepermis.');guard(x[k],depth+1);}};
function validateRecords(r,{allowOpen=false}={}){
 guard(r);if(!obj(r)||FIELDS.some(k=>!Array.isArray(r[k])))fail('Date portabile invalide.');
 const events=new Map(),nodes=new Set();
 for(const e of r.events){
  if(!obj(e)||!sid(e.id)||events.has(e.id)||!recordType(e)||!ts(e.created)||!ts(e.updated)||typeof e.closed!=='boolean'||(!allowOpen&&!e.closed)||!Array.isArray(e.nodes)||!e.nodes.length||!(TYPES.includes(e.startType)||(e.kind==='checkin'&&e.startType==='checkin_context')))fail('Eveniment invalid sau duplicat.');
  if(e.kind==='synapse'){if(!['forward','reverse'].includes(e.direction))fail('Direcție invalidă.');}
  else if(e.direction!==null||!e.closed||(e.kind==='flash'?e.nodes.length>4:e.nodes.length!==1))fail('Structură eveniment invalidă.');
  events.set(e.id,e);const dims=new Set();
  for(const n of e.nodes){
   if(!obj(n)||!sid(n.id)||nodes.has(n.id)||!str(n.label)||!str(n.path)||!ts(n.created)||!(n.itemId===null||sid(n.itemId))||!(TYPES.includes(n.type)||(e.kind==='checkin'&&e.startType==='checkin_context'&&n.type==='checkin_context')))fail('Nod invalid sau duplicat.');
   if(n.action==='hybrid_capture'&&(!['stimulus','perception'].includes(n.type)||!['positive','negative'].includes(n.polarity)||!sid(n.itemId)||!str(n.freeText)))fail('Captare hibridă invalidă.');
   nodes.add(n.id);
   if(e.kind==='flash'){const p=positions[n.position-1];if(!SPER.includes(n.type)||dims.has(n.type)||n.source!=='flash'||n.itemId!==null||!Number.isInteger(n.position)||!p||n.valence!==p[0]||n.intensity!==p[1]||n.polarity!==({0:'neutral',1:'positive','-1':'negative'})[n.valence])fail('Coordonată Flash invalidă.');dims.add(n.type);}
  }
  if(e.kind==='flash'&&e.startType!==e.nodes[0].type)fail('Ordine Flash invalidă.');
  if(e.kind==='checkin'){
   const n=e.nodes[0];if(e.startType==='checkin_context'){if(n.type!=='checkin_context'||!Number.isInteger(n.signedValue)||!n.signedValue||Math.abs(n.signedValue)>3||n.intensity!==Math.abs(n.signedValue)||n.polarity!==(n.signedValue>0?'positive':'negative')||!sid(n.contextId)||!str(n.polarityMeaning))fail('Check-in contextual invalid.');}
   else if(e.startType!=='emotion'||n.type!=='emotion'||!['positive','negative'].includes(n.polarity))fail('Check-in istoric invalid.');
  }
 }
 for(const k of FIELDS.slice(1)){
  const seen=new Set();
  for(const x of r[k]){
   const e=events.get(x?.record_id);
   if(!obj(x)||!sid(x.id)||seen.has(x.id)||!e||x.record_type!==recordType(e)||(k==='reflections'?(!ts(x.created)||!str(x.text)||!x.text.trim()):(!ts(x.requested_at)||!str(x.prompt_version))))fail('Referință sau dată asociată invalidă.');
   seen.add(x.id);
  }
 }
 return r;
}
function project(state){const events=state.events.filter(e=>e.closed),ids=new Set(events.map(e=>e.id));return clone({events,reflections:(state.reflections||[]).filter(r=>ids.has(r.record_id)),consultations:(state.consultations||[]).filter(r=>ids.has(r.record_id))});}
function canonical(x){if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(obj(x))return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';return JSON.stringify(x);}
function count(r){return {events:r.events.length,nodes:r.events.reduce((s,e)=>s+e.nodes.length,0),reflections:r.reflections.length,consultations:r.consultations.length,orphan:r.events.filter(e=>e.kind==='orphan').length,synapse:r.events.filter(e=>e.kind==='synapse').length,checkin:r.events.filter(e=>e.kind==='checkin').length,flash:r.events.filter(e=>e.kind==='flash').length};}
function validatePayload(p){
 guard(p);if(!obj(p)||p.format!==PAYLOAD||p.schemaVersion!==6||!['records','device-backup'].includes(p.scope)||!sid(p.bundleId)||!ts(p.exportedAt)||!['MindCapture','MindMerge'].includes(p.sourceApp)||!sid(p.sourceDeviceId))fail('Format de transfer necunoscut.');
 validateRecords(p.records);
 if(p.scope==='device-backup'){if(!obj(p.deviceState)||p.deviceState.version!==6)fail('Backup complet invalid.');validateRecords(p.deviceState,{allowOpen:true});if(canonical(project(p.deviceState))!==canonical(p.records))fail('Proiecție de backup neconformă.');}
 else if('deviceState' in p)fail('Stare locală nepermisă în transfer.');
 return p;
}
function payload(records,sourceApp,sourceDeviceId,deviceState){const p={format:PAYLOAD,schemaVersion:6,scope:deviceState?'device-backup':'records',bundleId:uuid(),exportedAt:new Date().toISOString(),sourceApp,sourceDeviceId,records:clone(records)};if(deviceState)p.deviceState=clone(deviceState);return validatePayload(p);}
function b64(a){let s='';for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s);}
function unb64(s){if(!str(s)||s.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))fail('Codificare invalidă.');const a=Uint8Array.from(atob(s),c=>c.charCodeAt(0));if(b64(a)!==s)fail('Codificare necanonică.');return a;}
function aad(salt,iv){return enc.encode(FORMAT+'|'+KDF+'|'+ITER+'|'+CIPHER+'|'+salt+'|'+iv);}
async function keyFor(password,salt,usage){if(!str(password)||!password.length)fail('Introdu parola.');if(!crypto.subtle)fail('Este necesar HTTPS sau localhost.');const secret=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ITER},secret,{name:'AES-GCM',length:256},false,[usage]);}
async function seal(p,password){validatePayload(p);const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),s=b64(salt),v=b64(iv);const key=await keyFor(password,salt,'encrypt');const bytes=enc.encode(JSON.stringify(p));if(bytes.length>MAX_FILE*0.72)fail('Datele depășesc limita fișierului.');const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(s,v),tagLength:128},key,bytes);return {format:FORMAT,kdf:KDF,iterations:ITER,cipher:CIPHER,salt:s,iv:v,ciphertext:b64(new Uint8Array(ct))};}
async function open(input,password){
 if(str(input)&&input.length>MAX_FILE)fail('Fișier prea mare.');
 let x;try{x=str(input)?JSON.parse(input):input;}catch{fail('Fișier invalid.');}
 if(!obj(x)||x.format!==FORMAT||x.kdf!==KDF||x.iterations!==ITER||x.cipher!==CIPHER||Object.keys(x).length!==7||!str(x.ciphertext)||x.ciphertext.length>MAX_FILE)fail('Format criptat incompatibil.');
 const s=unb64(x.salt),v=unb64(x.iv),ct=unb64(x.ciphertext);if(s.length!==16||v.length!==12||ct.length<16)fail('Envelope invalid.');
 let decrypted;try{const key=await keyFor(password,s,'decrypt');decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:v,additionalData:aad(x.salt,x.iv),tagLength:128},key,ct);}catch{fail('Parolă incorectă sau fișier alterat.');}
 let p;try{p=JSON.parse(dec.decode(decrypted));}catch{fail('Conținut invalid.');}return validatePayload(p);
}
function plan(inputs){
 const maps=Object.fromEntries(FIELDS.map(k=>[k,new Map()]));let duplicates=0,read=0;
 for(const {records,source} of inputs){validateRecords(records);for(const k of FIELDS)for(const item of records[k]){read++;let arr=maps[k].get(item.id);if(!arr){arr=[];maps[k].set(item.id,arr);}const sig=canonical(item),same=arr.find(x=>x.signature===sig);if(same){duplicates++;same.sources.push(source);}else arr.push({item:clone(item),signature:sig,sources:[source]});}}
 const conflicts=[];for(const k of FIELDS)for(const [id,variants] of maps[k])if(variants.length>1)conflicts.push({key:k+':'+id,kind:k,id,variants});
 return {maps,conflicts,duplicates,read,unique:FIELDS.reduce((a,k)=>a+maps[k].size,0)};
}
function resolve(plan,choices=new Map()){
 const result={};for(const k of FIELDS){result[k]=[];for(const [id,arr] of plan.maps[k]){const n=arr.length===1?0:choices.get(k+':'+id);if(!Number.isInteger(n)||!arr[n])fail('Rezolvă toate conflictele.');result[k].push(clone(arr[n].item));}result[k].sort((a,b)=>Date.parse(a.created||a.requested_at)-Date.parse(b.created||b.requested_at)||a.id.localeCompare(b.id));}
 return validateRecords(result);
}
const api={FORMAT,PAYLOAD,MAX_FILE,MAX_TOTAL,SPER,positions,recordType,guard,validateRecords,validatePayload,project,payload,count,canonical,seal,open,plan,resolve,uuid,clone};
root.MindTransfer=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
