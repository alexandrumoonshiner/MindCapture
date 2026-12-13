'use strict';
const TYPES={condition:'Condition',stimulus:'Stimul',perception:'Percepție',emotion:'Emoție',reaction:'Reacție',intervention:'Intervenție',reflection:'Reflecție'};
const KEYS=Object.keys(TYPES), CAPTURE_KEYS=['stimulus','perception','emotion','reaction','intervention','reflection'], SPE=['stimulus','perception','emotion'], SPER=['stimulus','perception','emotion','reaction'], $=s=>document.querySelector(s), id=()=>crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`, now=()=>new Date().toISOString();
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(a,t,v='',cl='')=>`<button data-action="${a}" data-value="${esc(v)}" class="${cl}">${t}</button>`;
const blank=()=>({version:4,items:[],events:[],active:null,catalogVersions:{},reflections:[],consultations:[]});
let db,state,tab='capture',mode=null,type=null,all=false,editId=null,editParent='',historyFilter='all',expanded=null,busy=false,toastTimer;
let branch=null, polarity=null, undo=null, undoTimer, infoId=null, editReturn=null;
// Unsaved reflection draft: in-memory only, scoped to the Reaction/Reflection navigation pair.
let reflectionDraft='';
const clone=x=>JSON.parse(JSON.stringify(x));
// Public standard distribution. Only same-origin GETs; observations never leave IndexedDB.
const PUBLIC_TYPES=SPE, LEGACY_PUBLIC_TYPES=[...SPE,'reaction','intervention'];
const SR=['stimulus','reaction'];
let historyAction=null, consultationView=null;
const ICONS={download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',upload:'<path d="M12 15V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',point:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/>',sequence:'<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><path d="M6 9v6a3 3 0 0 0 3 3h6"/>',checkin:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/><path d="M3 12h5l2-4 3 8 2-4h6"/>',reflection:'<path d="M4 3h12v18H4zM2 7h4M2 12h4M2 17h4M12 15l7-7 2 2-7 7-3 1z"/>',consult:'<path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5zM20 2v4M18 4h4"/>',capture:'<circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/>',history:'<path d="M3 12a9 9 0 1 1 2.6 6.4M3 4v8h8M12 7v5l3 2"/>',data:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',catalogs:'<path d="M4 3h14v18H4zM8 3v18M11 8h4M11 12h4"/>',copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'};
const icon=k=>`<svg class="mcicon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]||''}</svg>`;
let publicRemote=null, publicStatus='', publicChecking=false;
const same=(a,b)=>JSON.stringify(a===undefined?null:a)===JSON.stringify(b===undefined?null:b);
const core=i=>{const {rank,...rest}=i;return rest};
function coreEqual(a,b){if(!a||!b)return a===b;return [...new Set([...Object.keys(core(a)),...Object.keys(core(b))])].every(k=>same(a[k],b[k]));}
function validPublicModule(m,t){
 if(!m||m.format!=='mindcapture-standard-catalog-v3'||m.type!==t||!LEGACY_PUBLIC_TYPES.includes(t)||typeof m.version!=='string'||!m.version.trim()||m.version.length>120||!Array.isArray(m.items)||m.items.some(i=>!i||!(i.type===t||(SR.includes(t)&&i.type==='context'))||Object.keys(i.rank||{}).length))throw Error('Catalog standard invalid: '+t);
 validItems(m.items);normalizeSR({items:clone(m.items)});
 if(m.items.some(i=>i.type==='context'&&i.parent!==null))throw Error('Context comun invalid');
 if(m.items.some(i=>i.type===t&&depthIn({items:m.items},i)>hierarchyLimit(t)))throw Error('Ierarhie standard invalidă: '+t);
 return m;
}
function commonItems(m){return m.items.filter(i=>i.type==='context').sort((a,b)=>a.id.localeCompare(b.id));}
function sameContexts(a,b){const x=commonItems(a),y=commonItems(b);return x.length===y.length&&x.every((i,k)=>i.id===y[k].id&&coreEqual(i,y[k]));}
function validatePublicMeta(s){if(s.publicCatalogs===undefined)return;const m=s.publicCatalogs;if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).some(t=>!LEGACY_PUBLIC_TYPES.includes(t)))throw Error('Metadate catalog public invalide');for(const [t,v] of Object.entries(m))validPublicModule(v,t);}
async function publicJSON(file){const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),10000);try{const r=await fetch('./catalogs/'+file,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});if(!r.ok)throw Error('Fișierele standard nu sunt încă disponibile ('+r.status+').');return await r.json();}finally{clearTimeout(timer)}}
async function loadPublic(){const idx=await publicJSON('index.json');if(!idx||idx.format!=='mindcapture-catalog-index-v3'||idx.distributionVersion!=='3.0'||!idx.catalogs||!PUBLIC_TYPES.every(t=>idx.catalogs[t]))throw Error('Index standard incompatibil.');const entries=await Promise.all(PUBLIC_TYPES.map(async t=>{const x=idx.catalogs[t];if(!x||x.file!==t+'.json'||typeof x.version!=='string')throw Error('Index invalid: '+t);const m=validPublicModule(await publicJSON(x.file),t);if(m.version!==x.version)throw Error('Publicare incompletă: '+t);return [t,m]}));const modules=Object.fromEntries(entries);return modules;}
function pendingTypes(){return state&&publicRemote?PUBLIC_TYPES.filter(t=>state.publicCatalogs?.[t]?.version!==publicRemote[t].version):[];}
function commonNeedsJoint(s,remote,selected){if(!selected.some(t=>SR.includes(t))||SR.every(t=>selected.includes(t)))return false;const t=selected.find(t=>SR.includes(t)),other=SR.find(x=>x!==t),old=s.publicCatalogs?.[other]||s.publicCatalogs?.[t];if(old)return !sameContexts(old,remote[t]);const local={items:s.items.filter(i=>i.type==='context'&&commonItems(remote[t]).some(x=>x.id===i.id))};return !sameContexts(local,remote[t]);}
function buildPublicPlan(s,remote,selected){
 if(!selected.length||selected.some(t=>!PUBLIC_TYPES.includes(t)))throw Error('Selectează un catalog.');
 
 const next=clone(s), original=new Map(next.items.map(i=>[i.id,i])), map=new Map(original), incoming=new Map(), baseline=new Map(), changes=[];
 for(const t of selected){const m=remote[t],old=s.publicCatalogs?.[t];validPublicModule(m,t);if(old&&old.version===m.version&&!same(old,m))throw Error('Conținut modificat fără versiune nouă: '+TYPES[t]);for(const i of m.items)incoming.set(i.id,i);for(const i of old?.items||[])baseline.set(i.id,i);}
 for(const [k,r] of incoming){const local=map.get(k),old=baseline.get(k);if(!local){if(old){changes.push({kind:'local',label:r.label,detail:'absent local – păstrat'});continue;}map.set(k,clone(r));changes.push({kind:'add',label:r.label});continue;}
  if(local.type!==r.type)throw Error('Identificator în conflict: '+r.label);
  const result=clone(local);let conflict=false,changed=false;
  for(const field of new Set([...Object.keys(core(local)),...Object.keys(core(r)),...Object.keys(core(old||{}))])){
   if(['id','type'].includes(field))continue;
   if(old?same(local[field],old[field]):(same(local[field],r[field])||(field==='polarity'&&local[field]===undefined&&['emotion','perception'].includes(local.type)&&itemPolarity(s,local,local.type)===r[field]))){if(!same(local[field],r[field])){changed=true;if(r[field]===undefined)delete result[field];else result[field]=clone(r[field]);}}
   else if(!same(local[field],r[field]))conflict=true;
  }
  map.set(k,result);if(changed)changes.push({kind:'change',label:r.label});if(conflict)changes.push({kind:'local',label:local.label,detail:'personalizare păstrată'});
 }
 // Retain removed standard items when customized, favored, or needed as parents.
 const remove=new Set();for(const [k,b] of baseline){if(incoming.has(k))continue;const local=map.get(k);if(!local)continue;if(coreEqual(local,b)&&!Object.keys(local.rank||{}).length)remove.add(k);else changes.push({kind:'local',label:local.label,detail:'retras din standard, păstrat local'});}
 let again=true;while(again){again=false;for(const [k,i] of map)if(!remove.has(k)&&remove.has(i.parent)){remove.delete(i.parent);again=true;}}
 for(const k of remove){changes.push({kind:'remove',label:map.get(k).label});map.delete(k);}
 // If an upstream item refers to a locally removed parent, reject the whole transaction.
 next.items=[...map.values()];validItems(next.items);normalizeSR(next);
 for(const t of PUBLIC_TYPES)if(next.items.some(i=>matches(i,t)&&depthIn(next,i)>hierarchyLimit(t)))throw Error('Ierarhie incompatibilă: '+TYPES[t]);
 // No update may silently invalidate an existing favorite.
 for(const i of s.items)for(const t of Object.keys(i.rank||{}))if(eligibleIn(s,i,t)&&!eligibleIn(next,map.get(i.id),t))throw Error('Actualizarea ar invalida un Favorite: '+i.label);
 next.publicCatalogs||={};next.catalogVersions||={};for(const t of selected){next.publicCatalogs[t]=clone(remote[t]);const expected=new Map(remote[t].items.map(i=>[i.id,i]));const actual=next.items.filter(i=>matches(i,t));const pristine=actual.length===expected.size&&actual.every(i=>coreEqual(i,expected.get(i.id)));next.catalogVersions[t]=pristine?remote[t].version:revision(next,t);}
 validatePublicMeta(next);validBackup(next);return {next,changes};
}
function refreshPublicUI(){if(state&&!editing&&!type&&(tab==='data'||tab==='capture'))render();}
async function checkPublic(manual){if(publicChecking||busy)return;publicChecking=true;publicStatus='Se verifică disponibilitatea cataloagelor standard…';refreshPublicUI();try{
 const remote=await loadPublic();for(const t of PUBLIC_TYPES){const old=state.publicCatalogs?.[t];if(old&&old.version===remote[t].version&&!same(old,remote[t]))throw Error('Catalog modificat fără versiune nouă: '+TYPES[t]);}
 publicRemote=remote;
 // Auto-bootstrap exclusively on a device with no catalog content and no previous adoption.
 if(!state.items.some(i=>SPE.includes(i.type))&&!state.publicCatalogs){if(await mutate(s=>{if(s.items.some(i=>SPE.includes(i.type))||s.publicCatalogs)throw Error('Configurația locală a fost modificată.');Object.assign(s,buildPublicPlan(s,remote,PUBLIC_TYPES).next)})){publicStatus='Cataloage standard inițializate.';if(manual)notify(publicStatus);}else publicStatus='Inițializarea nu a fost finalizată. Verifică din nou.';}
 else publicStatus=pendingTypes().length?'Actualizări / conectare la standard disponibile.':'Cataloagele standard sunt la zi.';
 }catch(e){publicRemote=null;publicStatus=(navigator.onLine?'Cataloage standard indisponibile: '+e.message:'Offline. Configurația locală este păstrată.');if(manual)notify(publicStatus);}finally{publicChecking=false;refreshPublicUI();}}
function publicPanel(){let html=`<div class="card"><h2 style="margin-top:0">Cataloage standard · v3.0</h2><p class="muted">${esc(publicStatus||'Verifică dacă sunt disponibile cataloagele standard.')}</p>${btn('publiccheck','Verifică actualizările','','full')}<p class="muted">Actualizările sunt opționale. Personalizările și istoricul rămân locale. La prima conectare a unui catalog existent, diferențele locale sunt păstrate.</p>`;const pending=pendingTypes();for(const t of PUBLIC_TYPES){const old=state.publicCatalogs?.[t],remote=publicRemote?.[t];html+=`<div class="entry"><b>${TYPES[t]}</b><br><small>Standard local: ${esc(old?.version||'neconectat')} · Configurație: ${esc(catalogVersion(state,t)||'neatribuită')}${remote?' · Disponibil: '+esc(remote.version):''}</small>`;if(pending.includes(t)){try{const p=buildPublicPlan(state,publicRemote,[t]);html+=publicDiff(p.changes)+btn('publicapply','Actualizează '+TYPES[t],t,'full');}catch(e){html+=`<p class="muted">${esc(e.message)}</p>`;}}html+='</div>';}
 return html+'</div>';}
function publicDiff(changes){const names={add:'Adăugare',change:'Modificare',remove:'Retragere',local:'Păstrat local'};return `<details><summary>Vezi modificările (${changes.length})</summary>${changes.length?changes.map(c=>`<div class="entry"><small>${names[c.kind]} · ${esc(c.label)}${c.detail?' · '+esc(c.detail):''}</small></div>`).join(''):'<p class="muted">Nicio modificare de conținut.</p>'}</details>`;}
async function applyPublic(selected){if(!publicRemote||publicChecking)return;try{const remote=publicRemote;const plan=buildPublicPlan(state,remote,selected);if(!confirm('Actualizezi '+selected.map(t=>TYPES[t]).join(', ')+'? '+plan.changes.length+' diferențe. Datele istorice rămân neschimbate.'))return;if(await mutate(s=>Object.assign(s,buildPublicPlan(s,remote,selected).next))){clearUndo();publicStatus=pendingTypes().length?'Mai există actualizări disponibile.':'Cataloagele standard sunt la zi.';notify('Cataloage actualizate.');render();}}catch(e){notify('Actualizare oprită: '+e.message);}}

function openDB(){return new Promise((resolve,reject)=>{let r=indexedDB.open('MindCapture-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function read(){return new Promise((resolve,reject)=>{let r=db.transaction('state').objectStore('state').get('main');r.onsuccess=()=>resolve(r.result||blank());r.onerror=()=>reject(r.error);});}
function write(next){return new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put(next,'main');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Salvarea a fost întreruptă'));});}
async function mutate(fn){if(busy)return false;busy=true;try{const next=JSON.parse(JSON.stringify(state));fn(next);await write(next);state=next;return true;}catch(e){notify('Nu s-a salvat: '+e.message);return false;}finally{busy=false;}}
function notify(msg){const el=$('#toast');el.textContent=msg;el.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.style.display='none',3600);}
function eventBy(eid=state.active){return state.events.find(e=>e.id===eid)}
function itemBy(iid){return state.items.find(i=>i.id===iid)}
function matches(i,t){return i.type===t||(i.type==='context'&&['stimulus','reaction'].includes(t))}
function path(i){let a=[],seen=new Set();while(i&&!seen.has(i.id)){seen.add(i.id);a.unshift(i.label);i=itemBy(i.parent);}return a.join(' › ')}
function catItems(t){return state.items.filter(i=>matches(i,t))}
function ranked(t){return catItems(t).filter(i=>eligible(i,t)&&(i.rank?.[t]||0)>0).sort((a,b)=>a.rank[t]-b.rank[t])}
function kind(e){return e.kind==='checkin'?'Check-in':e.kind==='orphan'?'Punct':'Secvență'}
function date(s){return new Date(s).toLocaleString('ro-RO',{dateStyle:'short',timeStyle:'short'})}
function topbar(title,subtitle=''){return `<h1>${title}</h1>${subtitle?`<p class="muted">${subtitle}</p>`:''}`}
function nodeTitle(n){return n.action==='polarity_only_closure'?'Reacție · '+POL_LABEL[n.polarity]+' (fără text)':n.label;}
function orderedNodes(e){return [...e.nodes].sort((a,b)=>{const order=t=>SPER.includes(t)?SPER.indexOf(t):t==='reflection'?4:5;return order(a.type)-order(b.type)||Date.parse(a.created)-Date.parse(b.created);});}
function nodes(e){return orderedNodes(e).map(n=>`<div class="entry"><div class="row spread"><b>${e.kind==='checkin'?'Emoție predominantă':TYPES[n.type]}</b><small>${date(n.created)}</small></div><div class="observedtext">${esc(n.action==='polarity_only_closure'?'Fără text':n.label)}${n.polarity?` <span class="polmark ${esc(n.polarity)}">${esc(POL_LABEL[n.polarity]||'')}</span>`:''}</div>${n.path&&n.path!==n.label?`<small>${esc(n.path)}</small>`:''}</div>`).join('')}
function tiles(){return `<div class="grid quicktiles">${SPER.map((t,j)=>btn('pick',`<span class="tileletter">${['S','P','E','R'][j]}</span><b>${TYPES[t]}</b>`,t,'tile')).join('')}</div>`}
function capture(){let e=eventBy();if(type)return picker();let s=topbar('Quick Capture','');if(e){s+=`<div class="card activecard"><div class="row spread"><span class="chip">${kind(e)} · activă</span><small>${e.nodes.length} noduri</small></div>${btn('finish','Finalizează secvența','','primary full')}${btn('pause','Continuă mai târziu','','full')}</div>`+btn('mode',icon('checkin')+' Check-in','checkin','full modebutton');}else{s+=`<div class="grid segmented capturemodes">${btn('mode',icon('point')+' Punct','orphan',mode==='orphan'?'selected':'')}${btn('mode',icon('sequence')+' Secvență','synapse',mode==='synapse'?'selected':'')}${btn('mode',icon('checkin')+' Check-in','checkin',mode==='checkin'?'selected':'')}</div>`;}if(!state.items.some(i=>SPE.includes(i.type)))s+=`<div class="card">${esc(publicStatus||'Inițializare cataloage standard…')} ${btn('goto','Cataloage și import local','data','full')}</div>`;else if(pendingTypes().length)s+=`<div class="card">Actualizări de catalog disponibile. ${btn('goto','Vezi actualizările','data','full')}</div>`;s+=tiles();if(e?.nodes.length)s+=`<h2>Noduri salvate</h2><div class="card">${nodes(e)}</div>`;return s;}
function tag(i,t){const pol=SPER.includes(t)?itemPolarity(state,i,t):null;return `<div class="tagwrap">${btn('tag',esc(i.label)+(pol?` <span class="polmark ${pol}" aria-label="${POL_LABEL[pol]}">${pol==='positive'?'+':'−'}</span>`:''),i.id,'tag')}${i.description?btn('info','ⓘ',i.id,'infobutton'):''}</div>`}
function tree(t,parent=null,manage=false){const arr=catItems(t).filter(i=>(i.parent||null)===parent&&(manage||!i.archived));return arr.map(i=>`<div class="entry">${manage?`<div class="row spread"><div><b>${esc(i.label)}</b> ${i.archived?'<span class="chip">Inactiv</span>':''}${i.type==='context'?'<small> · categorie Stimul</small>':''}</div>${i.rank?.[t]&&eligible(i,t)?`<span class="chip">★ ${i.rank[t]}</span>`:''}</div>${i.description?`<small>${esc(i.description)}</small>`:''}<div class="actions">${isPolBranch(state,i,t)?'':btn('edititem','Editează',i.id)}${eligible(i,t)?btn('rank',i.rank?.[t]?'Scoate din Favorites':'★ Adaugă',i.id):''}${btn('archive',i.archived?'Reactivează':'Dezactivează',i.id)}${!i.archived&&(!polarized(t)||depthIn(state,i)===1)?btn('child','+ Sub-element',i.id):''}</div>`:eligible(i,t)?tag(i,t):`<b>${esc(i.label)}</b>`}${catItems(t).some(c=>c.parent===i.id&&(manage||!c.archived))?`<div class="tree">${tree(t,i.id,manage)}</div>`:''}</div>`).join('')}
function picker(){
 const t=type,r=ranked(t),syn=mode==='synapse'||!!state.active;
 let s=`<div class="pickerhead"><h1>${mode==='checkin'?'Check-in':TYPES[t]}</h1><span class="chip">${mode==='checkin'?'Stare':syn?'Secvență':'Punct'}${mode!=='checkin'&&eventBy()?' · '+eventBy().nodes.length+' noduri':''}</span></div>`;
 if(mode==='checkin')s+='<p class="muted">Cum mă simt acum, în general?</p>';
 if(t==='reaction'){
  if(polarity)return s+`<div class="card"><label for="textnode">Reacție ${polarity==='positive'?'pozitivă':'negativă'}</label><textarea id="textnode" placeholder="Descrie reacția ta…"></textarea>${btn('textnode','Salvează reacția','','primary full')}${btn('polarity','‹ Polaritate','','full')}</div>`;
  s+=`<div class="grid segmented polarity">${btn('polarity','Pozitivă','positive')}${btn('polarity','Negativă','negative')}</div>`;
  if(eventBy())s+=`<div class="grid quickclosure">${btn('quickclose','Închide Pozitiv','positive','closepositive')}${btn('quickclose','Închide Negativ','negative','closenegative')}</div>`;
  return s;
 }
 if(SPER.includes(t)){
  // Favorites bypass the hierarchy; the saved polarity belongs to the selected item.
  if(mode!=='checkin'&&r.length&&!polarity)s+=`<h2>Favorites</h2><div class="grid">${r.map(i=>tag(i,t)).join('')}</div>`;
  if(polarity&&r.length&&mode!=='checkin')s+=btn('polarity','‹ Polaritate / Favorites','','full');
  s+=`<div class="grid segmented polarity">${btn('polarity','Pozitivă','positive',polarity==='positive'?'selected':'')}${btn('polarity','Negativă','negative',polarity==='negative'?'selected':'')}</div>`;
  if(mode!=='checkin'&&hasLegacy(t))s+=btn('polarity','Nespecificată · nomenclator anterior','legacy',polarity==='legacy'?'selected full':'full');
  if(!polarity)return mode==='checkin'?s:s+'<p class="muted">Alege polaritatea sau o etichetă favorită.</p>'+btn('additem','+ Etichetă nouă','','full');
  const roots=polarityRoots(t,polarity),b=roots.find(i=>i.id===branch);
  if(b){
   s+=`<div class="row spread crumb">${btn('hierback','‹ '+(t==='emotion'?'Emoții primare':t==='perception'?'Dimensiuni':'Categorii'))}<b>${esc(b.label)}</b></div>`;
   if(t==='emotion'){
    const groups=children(t,b.id).filter(c=>emotionBranchAllows(state,c,polarity));
    s+=groups.map(c=>`<section class="cluster"><h2>${esc(c.label)}</h2><div class="grid">${children(t,c.id).filter(i=>eligible(i,t)&&polarityMatches(t,i,polarity)).map(i=>tag(i,t)).join('')||'<small>Nicio emoție terțiară.</small>'}</div></section>`).join('')||'<p class="muted">Nicio emoție disponibilă.</p>';
   }else{
    const vals=t==='perception'?children(t,b.id).filter(i=>eligible(i,t)&&polarityMatches(t,i,polarity)):srValues(t,b,polarity);
    s+=`<div class="grid">${vals.map(i=>tag(i,t)).join('')||'<p class="muted">Nicio etichetă pentru această polaritate. Poți adăuga una.</p>'}</div>`;
   }
  }else{
   s+=`<h2>${t==='emotion'?'Emoții primare':t==='perception'?'Dimensiuni':'Categorii'}</h2><div class="${t==='emotion'?'grid':'stack'}">${roots.map(i=>btn('branch',esc(i.label)+' <span class="chevron">›</span>',i.id,'branch')).join('')||'<p class="muted">Nicio categorie disponibilă.</p>'}</div>`;
  }
  return mode==='checkin'?s:s+btn('additem','+ Etichetă nouă','','full');
 }
 if(t==='intervention')s+=`<p class="muted">Selectează un program sau înregistrează o cerere de sfat.</p>${btn('advice','Cere un sfat · jurnalizare','','full')}`;
 if(r.length)s+=`<h2>Favorites</h2><div class="grid">${r.map(i=>tag(i,t)).join('')}</div>`;
 if(r.length)s+=btn('showall',all?'Ascunde lista completă':'Show All','','full');
 if(all||!r.length)s+=`<div class="tree">${tree(t)||'<p class="muted">Nicio etichetă.</p>'}</div>`;
 return s+btn('additem','+ Etichetă nouă','','full')+(t==='intervention'?btn('freetext','+ Notă liberă','','full'):'');
}
function srValues(t,b,pol){const direct=children(t,b.id);return (pol==='legacy'?direct:direct.filter(g=>isPolBranch(state,g,t)&&branchPol(g)===pol).flatMap(g=>children(t,g.id))).filter(i=>eligible(i,t)&&polarityMatches(t,i,pol));}
function polarityMatches(t,i,pol){return (itemPolarity(state,i,t)||'legacy')===pol;}
function hasLegacy(t){return catItems(t).some(i=>eligible(i,t)&&!itemPolarity(state,i,t));}
function polarityRoots(t,pol){
 if(t==='perception')return children(t,null).filter(i=>(itemPolarity(state,i,t)||'legacy')===pol).flatMap(i=>children(t,i.id));
 if(t==='emotion')return children(t,null).filter(i=>emotionBranchAllows(state,i,pol));
 return children(t,null).filter(i=>pol!=='legacy'||srValues(t,i,pol).length);
}
function contextualBranch(t){return null;}
function selectPolarity(v){polarity=v||null;branch=null;all=true;if(!polarity||type==='reaction')return;const roots=polarityRoots(type,polarity);const hint=contextualBranch(type);if(hint&&roots.some(x=>x.id===hint))branch=hint;else if(roots.length===1)branch=roots[0].id;}
function catalog(){let s=topbar('Catalogs','Nomenclatoare locale · ierarhii · Favorites');s+=`<div class="grid">${SPE.map(t=>btn('catalogtype',TYPES[t],t,t===type?'selected':'')).join('')}</div>`;if(!type||type==='reflection')return s;const r=ranked(type);s+=`<div class="card"><div class="row spread"><h2 style="margin:0">${TYPES[type]} · Favorites</h2>${btn('additem','+ Add')}</div><p class="muted">Versiune catalog: ${esc(catalogVersion(state,type)||'neatribuită')}</p>${r.map((i,j)=>`<div class="entry row spread"><span>${j+1}. ${esc(i.label)}${SPER.includes(type)&&itemPolarity(state,i,type)?' · '+POL_LABEL[itemPolarity(state,i,type)]:''}</span><div class="actions">${btn('up','↑',i.id)}${btn('down','↓',i.id)}${btn('rank','×',i.id)}</div></div>`).join('')||'<p class="muted">Nicio etichetă favorită.</p>'}</div>${btn('showall',all?'Ascunde lista completă':'Show All','','full')}${all||!r.length?`<div class="card">${tree(type,null,true)||'<p class="muted">Catalog gol.</p>'}</div>`:''}`;return s;}
function editor(){let i=itemBy(editId),parents=catItems(type).filter(x=>!x.archived&&x.id!==editId&&!isDescendant(x.id,editId)&&depthIn(state,x)<hierarchyLimit(type)&&(!polarized(type)||depthIn(state,x)===1));let parentValue=polarized(type)&&i&&depthIn(state,i)===3?itemBy(i.parent)?.parent:(i?.parent||editParent);let editPol=polarized(type)?(i?itemPolarity(state,i,type):polarity):null;let s=topbar(i?'Editează etichetă':'Etichetă nouă',TYPES[type]);s+=`<div class="card"><label for="label">Nume</label><input id="label" maxlength="240" value="${esc(i?.label||'')}"><label for="desc">Detaliere</label><textarea id="desc">${esc(i?.description||'')}</textarea><label for="parent">Părinte (opțional)</label><select id="parent"><option value="">Nivel principal</option>${parents.map(x=>`<option value="${esc(x.id)}" ${parentValue===x.id?'selected':''}>${esc(path(x))}</option>`).join('')}</select>${polarized(type)?`<label for="itempol">Polaritate (pentru etichetă)</label><select id="itempol"><option value="">Nespecificată (numai pentru etichete vechi)</option><option value="positive" ${editPol==='positive'?'selected':''}>Pozitiv</option><option value="negative" ${editPol==='negative'?'selected':''}>Negativ</option></select>`:''}${false?'':''}<label><input id="makeTop" type="checkbox" style="width:auto;min-height:auto" ${i?.rank?.[type]&&eligible(i,type)?'checked':''}> În Favorites</label>${btn('saveitem','Salvează eticheta','','primary full')}${btn('canceledit','Renunță','','full')}</div>`;return s}
function isDescendant(child,parent){if(!parent)return false;let seen=new Set();while(child&&!seen.has(child)){if(child===parent)return true;seen.add(child);child=itemBy(child)?.parent}return false}
function recordType(e){return e.kind==='orphan'?'point':e.kind==='synapse'?'sequence':'checkin';}
function reflectionsFor(e){return [...e.nodes.filter(n=>n.type==='reflection').map(n=>({id:n.id,record_id:e.id,record_type:recordType(e),created:n.created,text:n.label})),...state.reflections.filter(r=>r.record_id===e.id)].sort((a,b)=>Date.parse(a.created)-Date.parse(b.created));}
function history(){
 if(historyAction){const e=eventBy(historyAction.id);if(!e){historyAction=null;return history();}if(historyAction.kind==='reflection')return topbar('Reflecție',kind(e)+' · '+date(e.created))+`<div class="card"><label for="reflectiontext">Reflecție</label><textarea id="reflectiontext" placeholder="Introdu reflecția ta…"></textarea>${btn('savereflection','Salvează reflecția',e.id,'primary full')}${btn('historyback','Renunță','','full')}</div>`;
 if(historyAction.kind==='consultation')return topbar('Consultare',kind(e)+' · '+date(e.created))+`<div class="card"><p>Se exportă numai înregistrarea selectată și reflecțiile existente, fără Master Prompt. Verifică textul înainte de a-l transmite unui AI extern. Nu se transmite nimic automat.</p>${consultationView?`<label for="consultprompt">Înregistrare pentru consultare · text simplu</label><textarea id="consultprompt" class="promptarea" readonly>${esc(consultationView.text)}</textarea>${btn('copyprompt',icon('copy')+' Copiază pentru consultare','','primary full')}`:btn('generateconsult','Generează pentru consultare',e.id,'primary full')}${btn('historyback','Înapoi la History','','full')}</div>`;
 }
 let s=topbar('History','Puncte, secvențe și check-in-uri.');s+=`<div class="row historyfilters">${[['all','Toate'],['orphan','Puncte'],['synapse','Secvențe'],['checkin','Check-in']].map(([v,l])=>btn('filter',l,v,historyFilter===v?'selected':'')).join('')}</div>`;
 let es=[...state.events].reverse().filter(e=>e.nodes.length&&(historyFilter==='all'||e.kind===historyFilter));return s+(es.map(e=>{const rs=reflectionsFor(e),requested=state.consultations.some(c=>c.record_id===e.id);const active=e.kind==='synapse'&&!e.closed;const display={...e,nodes:e.nodes.filter(n=>SPER.includes(n.type))};const legacy=e.nodes.filter(n=>!SPER.includes(n.type)&&n.type!=='reflection');return `<div class="card recordcard"><div class="row spread"><span class="chip">${icon(e.kind==='orphan'?'point':e.kind==='checkin'?'checkin':'sequence')} ${kind(e)}</span><small>${date(e.created)}</small></div>${nodes(display)}${rs.length?`<h2>Reflecție</h2>${rs.map(r=>`<div class="entry"><small>${date(r.created)}</small><div class="observedtext">${esc(r.text)}</div></div>`).join('')}`:''}${legacy.length?`<details><summary>Date istorice din versiuni anterioare</summary>${nodes({...e,nodes:legacy})}</details>`:''}${active?`<p class="muted">Secvență deschisă / incompletă</p>${btn('resume','Completează',e.id,'full')}`:`<div class="grid historyactions">${btn('reflect',icon('reflection')+' Reflecție',e.id)}${btn('consult',icon('consult')+' Consultare',e.id)}</div>`}${requested?`<p class="consultflag">${icon('check')} Consultare solicitată</p>`:''}</div>`}).join('')||'<p class="empty">Nicio înregistrare.</p>');}
// Independent plain-text consultation instances. The master prompt is managed outside Mind Capture.
function consultationText(e,c){
 const lines=[`Consultation ID: ${c.id}`,`Record ID: ${e.id}`,`Tip: ${kind(e)}`,`Data: ${date(e.created)} (${e.created})`,''];
 const labels={stimulus:'S',perception:'P',emotion:'E',reaction:'R'};
 // Indent continuations so a multiline free-text entry stays within its own field.
 const field=(name,value)=>lines.push(`${name}: ${String(value).replace(/\r\n|\r|\n/g,'\n  ')}`);
 const ns=orderedNodes(e);
 for(const t of SPER){
  const group=ns.filter(n=>n.type===t);
  if(!group.length){if(e.kind==='synapse')field(labels[t],'Neînregistrată');continue;}
  for(const n of group){
   const pol=POL_LABEL[n.polarity]||'Nespecificată';
   if(t==='reaction'){
    const value=n.action==='polarity_only_closure'?'Fără text (doar polaritate)':(n.label||'Fără text');
    const legacyPath=n.itemId&&n.path&&n.path!==n.label?' | '+n.path:'';
    field(labels[t],pol+' | '+value+legacyPath);
   }else{
    // Use the historical path, not the current editable catalog. Polarity is shown separately.
    const parts=(n.path||n.label).split(' › ');
    if(t!=='emotion'&&parts.length>1&&n.polarity){const branchIndex=t==='stimulus'?1:0;const aliases=n.polarity==='positive'?['Pozitiv','Pozitivă']:['Negativ','Negativă'];if(branchIndex<parts.length-1&&aliases.includes(parts[branchIndex]))parts.splice(branchIndex,1);}
    field(labels[t],pol+' | '+parts.join(t==='emotion'?' > ':' | '));
   }
  }
 }
 // Retain information for legacy non-SPER records without inventing a SPER classification.
 for(const n of ns.filter(n=>!SPER.includes(n.type)&&n.type!=='reflection'))field(TYPES[n.type]+' (istoric)',n.label);
 const rs=reflectionsFor(e);if(rs.length){for(const r of rs)field('Reflecție',r.text);}else field('Reflecție','Neînregistrată');
 return lines.join('\n');
}
async function generateConsult(eid){
 const e=eventBy(eid);if(!e||!e.closed||historyAction?.id!==eid||historyAction.kind!=='consultation'||consultationView||consultLoading)return;
 consultLoading=true;
 try{
  // Keep the legacy prompt_version field empty for new requests: no prompt was used by the app.
  const c={id:id(),record_id:eid,record_type:recordType(e),requested_at:now(),prompt_version:'',export_format:'plain-text-v1.0'};
  const text=consultationText(e,c);
  if(await mutate(s=>s.consultations.push(c))){consultationView={text};clearUndo();render();notify('Consultare solicitată.');}
 }catch(err){notify('Nu s-a generat consultarea: '+err.message);}finally{consultLoading=false;}
}
let consultLoading=false;

function dataPage(){return topbar('Data','Datele sunt salvate numai în browserul / aplicația web de pe acest dispozitiv.')+publicPanel()+`<div class="card"><b>${state.items.filter(i=>SPE.includes(i.type)||i.type==='context').length} elemente SPE · ${state.events.length} înregistrări · ${state.events.reduce((s,e)=>s+e.nodes.length,0)} noduri</b><h2>Import și backup</h2>${btn('importcatalog',icon('upload')+' Import nomenclatoare JSON','','primary full')}${btn('backup',icon('download')+' Export backup JSON','','full')}${btn('restore',icon('upload')+' Restaurare backup JSON','','full')}${btn('csv',icon('download')+' Export CSV · observații și acțiuni','','full')}${btn('clear','Clear Test Data · toate înregistrările','','danger full')}${btn('resetcatalog','Reset Catalogs · din JSON','','full')}<p class="muted">Clear Test Data șterge toate observațiile locale (nu există marcaj test/real). Reset Catalogs înlocuiește etichetele și favoritele din fișier, dar păstrează istoricul.</p><p class="muted">Etichetele vechi fără polaritate rămân disponibile ca Nespecificată. Polaritatea emoției este înregistrată pentru capturile noi. Importul v2 acceptă versiuni și înlocuire selectivă declarată în JSON.</p><p class="muted">Păstrează fișierele private. Restaurarea înlocuiește datele existente; importul nomenclatoarelor adaugă etichete fără a suprascrie înregistrările.</p></div><div class="card"><h2 style="margin-top:0">Stocare și offline</h2><p id="offline" class="muted">${navigator.onLine?'Online':'Offline'}</p><p class="muted">Datele locale pot fi șterse de browser sau de sistem. Nu există sincronizare, criptare proprie sau cont. Nu deschide simultan aplicația în mai multe ferestre.</p>${btn('persist','Solicită stocare persistentă','','full')}</div>`}
let editing=false;
function render(){if(!state)return;$('#main').innerHTML=editing?editor():({capture,history,catalogs:catalog,data:dataPage}[tab]());document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));const show=tab==='capture'&&type&&!editing;$('#stepnav').hidden=!show;document.body.classList.toggle('picking',!!show);if(show){let j=SPER.indexOf(type),syn=mode!=='checkin'&&(mode==='synapse'||state.active);$('#stepnav').innerHTML=`${syn&&j>0?btn('step','‹ '+TYPES[SPER[j-1]],SPER[j-1]):'<span></span>'}${btn('back',mode==='checkin'?'Înapoi':'Categorii')}${syn&&j>=0&&j<3?btn('step',TYPES[SPER[j+1]]+' ›',SPER[j+1]):'<span></span>'}`;}renderInfo();renderUndo();}
function goto(t){historyAction=null;consultationView=null;if(mode==='checkin')mode=state.active?'synapse':'orphan';reflectionDraft='';tab=t;type=null;branch=null;polarity=null;all=false;editing=false;infoId=null;render();window.scrollTo(0,0)}
function startEdit(iid=null,parent=''){editReturn=branch;editing=true;editId=iid;editParent=parent||((tab==='capture'&&branch&&SPER.includes(type))?branch:'');render()}
function normalizeRanks(s,t){if(CAPTURE_KEYS.includes(t))for(const i of s.items){if(i.rank?.[t]&&!eligibleIn(s,i,t))delete i.rank[t]}s.items.filter(i=>!i.archived&&i.rank?.[t]>0).sort((a,b)=>a.rank[t]-b.rank[t]).forEach((i,j)=>i.rank[t]=j+1)}
async function logNode(label,item=null,extra={},closeSequence=false){
 if(!SPER.includes(type))return;const checkin=mode==='checkin';if(item&&!eligible(item,type)){notify('Selectează o valoare finală.');return}if(type==='emotion'&&!item)return;
 if(checkin&&(type!=='emotion'||!item||!['positive','negative'].includes(polarity)||itemPolarity(state,item,type)!==polarity))return;
 const t=type,prior=checkin?null:eventBy(),captureMode=checkin?'checkin':prior?'synapse':mode==='synapse'?'synapse':'orphan';
 if(t==='reaction'&&!['positive','negative'].includes(extra.polarity))return;
 if(closeSequence&&(!prior||prior.closed||t!=='reaction'))return;
 const closes=t==='reaction'&&captureMode==='synapse';const previous=prior?clone(prior):null,view={type,branch,polarity,all,mode,reflectionDraft,reactionDraft:t==='reaction'?label:''},n={id:id(),type:t,itemId:item?.id||null,label,path:item?path(item):label,description:item?.description||null,created:now(),source:'manual',contextId:item?rootContext(item):null,polarity:item?itemPolarity(state,item,t):null,catalogVersion:item?captureCatalogVersion(state,t):null,...extra};let eid=prior?.id||id(),activeBefore=state.active;
 let ok=await mutate(s=>{let e=s.events.find(x=>x.id===eid);if(!e){e={id:eid,kind:captureMode,created:n.created,updated:n.created,startType:t,direction:captureMode==='synapse'?'forward':null,closed:captureMode!=='synapse',nodes:[]};s.events.push(e);if(captureMode==='synapse')s.active=e.id;}e.nodes.push(n);e.updated=n.created;if(closes){e.closed=true;s.active=null;}});
 if(ok){clearUndo();undo={eid,nid:n.id,previous,activeBefore,view,label:nodeTitle(n),expires:Date.now()+30000};undoTimer=setTimeout(()=>{clearUndo();renderUndo()},30000);infoId=null;reflectionDraft='';let j=SPER.indexOf(t);if(!checkin&&state.active&&j>=0&&j<3){mode='synapse';openType(SPER[j+1]);}else{mode=state.active?'synapse':'orphan';type=null;branch=null;polarity=null;all=false;}render();window.scrollTo(0,0);if(closes)notify('Secvență finalizată · '+POL_LABEL[n.polarity]);}}

function validItems(items){if(!Array.isArray(items))throw Error('Lista items lipsește');const map=new Map();for(const i of items){if(!i||typeof i.id!=='string'||!i.id||map.has(i.id)||![...KEYS,'context'].includes(i.type)||typeof i.label!=='string'||!i.label.trim()||i.label.length>240||!(i.parent===null||typeof i.parent==='string')||!i.rank||typeof i.rank!=='object'||Array.isArray(i.rank)||typeof i.archived!=='boolean'||typeof i.description!=='string')throw Error('Etichetă invalidă');for(const [k,v] of Object.entries(i.rank))if(!KEYS.includes(k)||!Number.isInteger(v)||v<1||!matches(i,k))throw Error('Prioritate invalidă');map.set(i.id,i)}for(const i of items){let p=i.parent,seen=new Set([i.id]);while(p){if(seen.has(p)||!map.has(p))throw Error('Ierarhie invalidă');seen.add(p);const parent=map.get(p);if(!(parent.type===i.type||(parent.type==='context'&&['stimulus','reaction'].includes(i.type))))throw Error('Părinte incompatibil');p=parent.parent}}return true}
function validBackup(s){if(!s||![1,2,3,4].includes(s.version)||!Array.isArray(s.events))throw Error('Backup incompatibil');validItems(s.items);validVersions(s.catalogVersions);let ids=new Set(),ns=new Set();for(const e of s.events){if(!e||typeof e.id!=='string'||ids.has(e.id)||!['orphan','synapse','checkin'].includes(e.kind)||!KEYS.includes(e.startType)||!Array.isArray(e.nodes)||!e.nodes.length||!Number.isFinite(Date.parse(e.created))||!Number.isFinite(Date.parse(e.updated))||typeof e.closed!=='boolean'||(e.kind!=='synapse'?(e.nodes.length!==1||e.direction!==null||!e.closed):!['forward','reverse'].includes(e.direction)))throw Error('Înregistrare invalidă');ids.add(e.id);if(e.kind==='checkin'&&(e.startType!=='emotion'||e.nodes[0]?.type!=='emotion'||!['positive','negative'].includes(e.nodes[0]?.polarity)))throw Error('Check-in invalid');for(const n of e.nodes){if(!n||typeof n.id!=='string'||ns.has(n.id)||!KEYS.includes(n.type)||typeof n.label!=='string'||!Number.isFinite(Date.parse(n.created))||typeof n.path!=='string'||(n.itemId!==null&&typeof n.itemId!=='string'))throw Error('Nod invalid');ns.add(n.id)}}if(s.active!==null&&!s.events.some(e=>e.id===s.active&&e.kind==='synapse'&&!e.closed))throw Error('Secvență activă invalidă');for(const key of ['reflections','consultations']){if(s[key]===undefined&&s.version<4)continue;if(!Array.isArray(s[key]))throw Error('Date asociate invalide');const seen=new Set();for(const r of s[key]){const e=s.events.find(x=>x.id===r?.record_id);if(!r||typeof r.id!=='string'||!r.id||seen.has(r.id)||!e||r.record_type!==recordType(e)||!Number.isFinite(Date.parse(key==='reflections'?r.created:r.requested_at))||(key==='reflections'?(typeof r.text!=='string'||!r.text.trim()):typeof r.prompt_version!=='string'))throw Error('Date asociate invalide');seen.add(r.id);}}}
function download(name,content,mime){const url=URL.createObjectURL(new Blob([content],{type:mime}));let a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function csvCell(v){let s=String(v??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
function exportCSV(){let rows=[['event_id','kind','direction','start_type','event_created','event_updated','closed','capture_order','node_id','node_type','item_id','label','catalog_path','node_created','source','action','context_id','level_1','level_2','level_3','polarity','catalog_version','kind_code','reflection_id','consultation_id','prompt_version']];for(const e of state.events){const base=[e.id,kind(e),e.direction,e.startType,e.created,e.updated,e.closed];e.nodes.forEach((n,j)=>rows.push([...base,j+1,n.id,n.type,n.itemId,n.label,n.path,n.created,n.source,n.action,n.contextId||'',...([0,1,2].map(k=>n.path.split(' › ')[k]||'')),POL_LABEL[n.polarity]||(SPER.includes(n.type)?'Nespecificată':''),n.catalogVersion||'',e.kind,n.type==='reflection'?n.id:'','','']));for(const r of state.reflections.filter(r=>r.record_id===e.id))rows.push([...base,'',r.id,'reflection','',r.text,'',r.created,'manual','','','','','','','',e.kind,r.id,'','']);for(const c of state.consultations.filter(c=>c.record_id===e.id))rows.push([...base,'',c.id,'consultation_requested','','','',c.requested_at,'manual','prompt_generated','','','','','','',e.kind,'',c.id,c.prompt_version]);}download('MindCapture-nodes.csv','\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8')}

let importMode='catalog';
$('#file').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{
 const obj=JSON.parse(await f.text());
 if(importMode==='catalog'||importMode==='reset'){
  if(!['mindcapture-catalog-v1','mindcapture-catalog-v2'].includes(obj.format))throw Error('Alege fișierul de nomenclatoare');
  validItems(obj.items);validVersions(obj.catalogVersions);
  const reset=importMode==='reset',targets=obj.replaceTypes;
  if(targets!==undefined&&(!Array.isArray(targets)||!targets.length||targets.some(t=>!CAPTURE_KEYS.includes(t)||t==='reflection')||new Set(targets).size!==targets.length))throw Error('replaceTypes invalid');
  if(targets&&obj.items.some(i=>i.type!=='context'&&!targets.includes(i.type)))throw Error('Fișierul conține tipuri din afara replaceTypes');
  if(reset&&targets)throw Error('Pentru înlocuirea selectivă folosește Import, nu Reset Catalogs');
  if((reset||targets)&&!confirm(reset?'Înlocuiești toate nomenclatoarele și Favorites? Istoricul rămâne intact.':'Înlocuiești doar cataloagele: '+targets.map(t=>TYPES[t]).join(', ')+'? Istoricul rămâne intact.'))return;
  let count=0;if(await mutate(s=>{
   const old=clone(s.items),affected=new Set();
   if(reset){s.items=[];CAPTURE_KEYS.forEach(t=>affected.add(t));}
   if(targets){s.items=s.items.filter(i=>!targets.includes(i.type));targets.forEach(t=>affected.add(t));}
   const existing=new Map(s.items.map(i=>[i.id,i]));
   for(const i of obj.items){if(existing.has(i.id)){const x=existing.get(i.id);if(targets&&(i.type!=='context'||x.type!=='context'||x.label!==i.label||x.parent!==i.parent))throw Error('ID în conflict sau categorie comună modificată. Păstrează ID-ul și denumirea categoriilor comune.');continue;}
    const v=clone(i);if(targets){const prior=old.find(x=>x.id===v.id&&x.type===v.type&&x.label===v.label);if(prior&&prior.rank)v.rank=clone(prior.rank);}
    s.items.push(v);existing.set(v.id,v);count++;for(const t of CAPTURE_KEYS)if(matches(v,t))affected.add(t);
   }
   validItems(s.items);normalizeSR(s);s.catalogVersions||={};
   for(const t of affected){const has=s.items.some(i=>i.type===t);if(!has){delete s.catalogVersions[t];continue;}const complete=reset||targets?.includes(t)||!old.some(i=>i.type===t);s.catalogVersions[t]=complete&&obj.catalogVersions?.[t]?obj.catalogVersions[t]:revision(s,t);}
   KEYS.forEach(t=>normalizeRanks(s,t));s.version=4;
  })){clearUndo();render();notify(`${count} elemente importate.`)}
 }else{
  if(!['mindcapture-backup-v1','mindcapture-backup-v2','mindcapture-backup-v3','mindcapture-backup-v4'].includes(obj.format))throw Error('Alege un backup MindCapture');validBackup(obj.state);if(!confirm('Restaurarea va ÎNLOCUI toate datele actuale. Continui?'))return;
  if(await mutate(s=>{const restored=upgrade(clone(obj.state));for(const k of Object.keys(s))delete s[k];Object.assign(s,restored)})){clearUndo();mode=state.active?'synapse':'orphan';goto('data');notify('Backup restaurat.')}
 }
}catch(err){notify('Import eșuat: '+err.message)}});
async function handle(a,v){let e=eventBy();switch(a){case 'reflect':case 'consult':{const x=eventBy(v);if(!x||!x.closed)break;historyAction={id:v,kind:a==='reflect'?'reflection':'consultation'};consultationView=null;render();window.scrollTo(0,0);break;}case 'historyback':historyAction=null;consultationView=null;render();break;case 'savereflection':{const x=eventBy(v),text=$('#reflectiontext')?.value.trim();if(!x||!text){notify('Introdu reflecția.');break;}if(await mutate(s=>s.reflections.push({id:id(),record_id:v,record_type:recordType(x),created:now(),text}))){clearUndo();historyAction=null;render();notify('Reflecție salvată.');}break;}case 'generateconsult':await generateConsult(v);break;case 'copyprompt':{if(!consultationView)break;try{await navigator.clipboard.writeText(consultationView.text);notify('Textul pentru consultare a fost copiat.');}catch{const field=$('#consultprompt');field.focus();field.select();notify('Copiază manual textul selectat.');}break;}case 'publiccheck':await checkPublic(true);break;case 'publicapply':await applyPublic(v.split(','));break;case 'goto':goto(v);break;case 'undo':await undoCapture();break;case 'info':infoId=v;renderInfo();break;case 'closeinfo':infoId=null;renderInfo();break;case 'branch':branch=v;all=true;render();window.scrollTo(0,0);break;case 'hierback':branch=null;all=true;if(polarity&&polarityRoots(type,polarity).length===1)polarity=null;render();break;case 'polarity':selectPolarity(v);render();window.scrollTo(0,0);break;case 'quickclose':if(tab==='capture'&&!editing&&type==='reaction'&&e&&['positive','negative'].includes(v))await logNode('',null,{polarity:v,action:'polarity_only_closure'},true);break;case 'step':openType(v);render();window.scrollTo(0,0);break;case 'clear':if(confirm('Ștergi TOATE înregistrările, nu doar o selecție? Nomenclatoarele și Favorites rămân. Fă backup înainte.')){if(await mutate(s=>{s.events=[];s.active=null;s.reflections=[];s.consultations=[]})){clearUndo();reflectionDraft='';mode='orphan';render();notify('Înregistrări șterse.')}}break;case 'resetcatalog':importMode='reset';$('#file').click();break;case 'mode':reflectionDraft='';mode=v;type=null;branch=null;polarity=null;all=false;if(v==='checkin')openType('emotion');render();break;case 'pick':openType(v);render();window.scrollTo(0,0);break;case 'back':reflectionDraft='';if(mode==='checkin')mode=state.active?'synapse':'orphan';type=null;branch=null;polarity=null;all=false;render();break;case 'showall':all=!all;render();break;case 'tag':{let i=itemBy(v);if(i&&eligible(i,type))await logNode(i.label,i,{...(type==='intervention'?{action:'program_selected'}:{})});break;}case 'textnode':{let s=$('#textnode').value.trim();if(s&&type==='reaction')await logNode(s,null,{polarity,action:'reaction_text'});else notify('Introdu textul.');break;}case 'freetext':{if(type!=='intervention')break;let s=prompt('Notă liberă');if(s?.trim())await logNode(s.trim());break;}case 'advice':{let s=prompt('Ce sfat dorești să ceri? (cererea este salvată local, fără AI)');if(s?.trim())await logNode(s.trim(),null,{action:'advice_requested'});break;}case 'finish':case 'pause':if(e&&await mutate(s=>{let x=s.events.find(z=>z.id===s.active);if(a==='finish')x.closed=true;x.updated=now();s.active=null})){clearUndo();reflectionDraft='';mode='orphan';type=null;branch=null;polarity=null;all=false;render();notify(a==='finish'?'Secvență finalizată.':'Secvență salvată pentru mai târziu.')}break;case 'catalogtype':type=v;branch=null;all=false;render();break;case 'additem':startEdit();break;case 'child':startEdit(null,v);break;case 'edititem':startEdit(v);break;case 'canceledit':editing=false;render();break;case 'saveitem':{let label=$('#label').value.trim(),description=$('#desc').value.trim(),parent=$('#parent').value||null,top=$('#makeTop').checked,shared=$('#shared')?.checked,pol=$('#itempol')?.value||null;if(!label){notify('Numele este obligatoriu.');break;}if(shared&&parent){notify('Categoria comună trebuie să fie la nivel principal.');break;}
 if(await mutate(s=>{let i=s.items.find(x=>x.id===editId),old=i&&clone(i);let itemType=i?.type||(shared?'context':type);
 if(polarized(type)&&parent){if(depthIn(s,s.items.find(x=>x.id===parent))!==1)throw Error('Alege categoria principală.');if(!pol&&(!old||itemPolarity(s,old,type)))throw Error('Alege Pozitiv sau Negativ pentru eticheta nouă.');if(pol){let g=s.items.find(x=>x.parent===parent&&isPolBranch(s,x,type)&&branchPol(x)===pol);if(g?.archived)throw Error('Reactivează mai întâi ramura din Catalogs.');if(!g){g={id:id(),type,parent,label:POL_LABEL[pol],role:'polarity',polarity:pol,description:'',rank:{},archived:false};s.items.push(g)}parent=g.id;}}
 if(!i){i={id:id(),type:itemType,label,description,parent,rank:{},archived:false};s.items.push(i)}else Object.assign(i,{label,description,parent});
 if(polarized(type)&&i.type!=='context'){if(pol&&parent)i.polarity=pol;else delete i.polarity;}
 validItems(s.items);normalizeSR(s);
 if(s.items.some(x=>matches(x,type)&&depthIn(s,x)>hierarchyLimit(type)))throw Error('Prea multe niveluri pentru acest nomenclator.');
 if(top&&!eligibleIn(s,i,type))throw Error('Doar valorile selectabile pot fi favorite.');if(top&&!i.rank[type])i.rank[type]=s.items.filter(x=>x.rank?.[type]>0&&eligibleIn(s,x,type)).length+1;else if(!top)delete i.rank[type];normalizeRanks(s,type);
 if(!old||['label','description','parent','polarity'].some(k=>old[k]!==i[k])){for(const t of CAPTURE_KEYS)if(matches(i,t))s.catalogVersions[t]=revision(s,t);}
 })){editing=false;all=true;render();notify('Etichetă salvată.')}break;}case 'rank':case 'up':case 'down':{if(await mutate(s=>{let i=s.items.find(x=>x.id===v);let r=s.items.filter(x=>x.rank?.[type]>0&&eligibleIn(s,x,type)).sort((a,b)=>a.rank[type]-b.rank[type]);if(a==='rank'){if(i.rank[type])delete i.rank[type];else{if(!eligible(i,type))throw Error('Doar valorile selectabile pot fi favorite.');i.rank[type]=r.length+1}}else{let j=r.findIndex(x=>x.id===v),k=j+(a==='up'?-1:1);if(k>=0&&k<r.length){[r[j].rank[type],r[k].rank[type]]=[r[k].rank[type],r[j].rank[type]]}}normalizeRanks(s,type)}))render();break;}case 'archive':{let i=itemBy(v);if(!i.archived&&state.items.some(x=>x.parent===v&&!x.archived)){notify('Dezactivează întâi sub-elementele.');break;}if(i.archived&&i.parent&&itemBy(i.parent)?.archived){notify('Reactivează întâi părintele.');break;}if(await mutate(s=>{let x=s.items.find(z=>z.id===v);x.archived=!x.archived;if(x.archived)x.rank={};KEYS.forEach(t=>normalizeRanks(s,t));for(const t of CAPTURE_KEYS)if(matches(x,t))s.catalogVersions[t]=revision(s,t)}))render();break;}case 'filter':historyFilter=v;render();break;case 'expand':expanded=expanded===v?null:v;render();break;case 'resume':if(eventBy(v)?.kind!=='synapse'||eventBy(v)?.closed)break;clearUndo();if(e&&e.id!==v&&!confirm('Secvența activă rămâne salvată. Deschizi alta?'))break;if(await mutate(s=>{let x=s.events.find(z=>z.id===v);x.closed=false;x.updated=now();s.active=v})){mode='synapse';goto('capture')}break;case 'importcatalog':case 'restore':importMode=a==='restore'?'restore':'catalog';$('#file').click();break;case 'backup':download('MindCapture-backup-'+now().slice(0,10)+'.json',JSON.stringify({format:'mindcapture-backup-v4',state},null,2),'application/json');break;case 'csv':exportCSV();break;case 'persist':try{let yes=await navigator.storage?.persist?.();notify(yes?'Stocare persistentă aprobată.':'Browserul nu a aprobat persistența. Folosește backup.')}catch{notify('Funcția nu este disponibilă.')}break;}}

const POL_LABEL={positive:'Pozitiv',negative:'Negativ'};
function polarized(t){return t==='stimulus'||t==='reaction'}
function branchPol(i){return i?.polarity==='positive'||i?.polarity==='negative'?i.polarity:null}
function isPolBranch(s,i,t){return !!i&&polarized(t)&&i.type===t&&i.role==='polarity'&&depthIn(s,i)===2&&!!branchPol(i)}
function ancestry(s,i){const arr=[],seen=new Set();while(i&&!seen.has(i.id)){arr.unshift(i);seen.add(i.id);i=s.items.find(x=>x.id===i.parent);}return arr;}
const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function emotionPolarity(s,i){
 const chain=ancestry(s,i),[r,c]=chain;if(!r)return null;const declared=[...chain].reverse().find(x=>branchPol(x));if(declared)return branchPol(declared);
 const name=fold(r.label),group=fold(c?.label);
 if(r.id==='gem-127'||name==='fericit')return 'positive';
 if(r.id==='gem-120'||name==='surprins'){
  if(c?.id==='gem-124'||group==='uimit')return 'positive';
  if(c?.id==='gem-121'||group==='socat')return 'negative';
  return null;
 }
 if(['gem-061','gem-074','gem-087','gem-100','gem-113'].includes(r.id)||/^(furios|rau|disconfort|frica|trist|dezgustat)(\b|$)/.test(name))return 'negative';
 return null;
}
function emotionBranchAllows(s,i,pol){return s.items.some(x=>x.type==='emotion'&&eligibleIn(s,x,'emotion')&&ancestry(s,x).some(a=>a.id===i.id)&&(emotionPolarity(s,x)||'legacy')===pol);}
function itemPolarity(s,i,t){if(!i)return null;if(polarized(t)){const p=s.items.find(x=>x.id===i.parent);return isPolBranch(s,p,t)?branchPol(p):null;}if(t==='perception'){const r=ancestry(s,i)[0];if(branchPol(r))return branchPol(r);return /^(bine|pozitiv)/i.test(r?.label||'')?'positive':/^(rău|negativ)/i.test(r?.label||'')?'negative':null;}if(t==='emotion')return emotionPolarity(s,i);return null;}
function validVersions(v){if(v===undefined)return;if(!v||typeof v!=='object'||Array.isArray(v)||Object.entries(v).some(([t,n])=>!CAPTURE_KEYS.includes(t)||typeof n!=='string'||!n.trim()||n.length>120))throw Error('Versiuni de catalog invalide');}
function catalogVersion(s,t){return s.catalogVersions?.[t]||null;}
function captureCatalogVersion(s,t){const v=catalogVersion(s,t);return t==='emotion'?(v||'neatribuită')+'+polarity-v2.2':v;}
function revision(s,t){return 'local-'+now()+'-'+id().slice(0,8);}
function normalizeSR(s){const keys=new Set();for(const i of s.items){if(!polarized(i.type))continue;const d=depthIn(s,i),p=s.items.find(x=>x.id===i.parent);if(d>3)throw Error('Ierarhie Stimul/Reacție prea adâncă');if(i.role==='polarity'){if(!isPolBranch(s,i,i.type))throw Error('Ramură de polaritate invalidă');const k=i.type+'|'+i.parent+'|'+i.polarity;if(keys.has(k))throw Error('Ramură de polaritate duplicată');keys.add(k);continue;}if(d===3){if(!isPolBranch(s,p,i.type))throw Error('Nivelul 3 trebuie să aparțină unei ramuri Pozitiv/Negativ');if(i.polarity&&i.polarity!==p.polarity)throw Error('Polaritate incompatibilă cu ramura');i.polarity=p.polarity;}else if(i.polarity)throw Error('Polaritatea necesită ramură ierarhică');}}
function upgrade(s){validBackup(s);validatePublicMeta(s); s.catalogVersions||={};validVersions(s.catalogVersions);if(s.version<3){for(const t of CAPTURE_KEYS)if(s.items.some(i=>i.type===t)&&!s.catalogVersions[t])s.catalogVersions[t]='legacy-v2.0';}normalizeSR(s);s.reflections||=[];s.consultations||=[];s.version=4;CAPTURE_KEYS.forEach(t=>normalizeRanks(s,t));return s;}
function depthIn(s,i){let d=1,seen=new Set();while(i?.parent){if(seen.has(i.id))return Infinity;seen.add(i.id);i=s.items.find(x=>x.id===i.parent);if(!i)return Infinity;d++;}return d}
function hierarchyLimit(t){return ['stimulus','reaction'].includes(t)?3:['emotion','perception'].includes(t)?3:Infinity}
function children(t,p){return catItems(t).filter(i=>!i.archived&&(i.parent||null)===(p||null))}
function eligibleIn(s,i,t){if(!i||i.archived||!matches(i,t)||i.type==='context')return false;let d=1,p=i.parent,seen=new Set([i.id]);while(p){if(seen.has(p))return false;seen.add(p);const q=s.items.find(x=>x.id===p);if(!q||q.archived)return false;d++;p=q.parent;}if(t==='emotion')return d===3&&!s.items.some(x=>x.parent===i.id);if(t==='perception')return d===3&&!s.items.some(x=>x.parent===i.id);if(polarized(t))return !s.items.some(x=>x.parent===i.id)&&!isPolBranch(s,i,t)&&(d===2||(d===3&&!!itemPolarity(s,i,t)));return true;}
function eligible(i,t){return eligibleIn(state,i,t)}
function rootContext(i){let seen=new Set();while(i&&!seen.has(i.id)){if(i.type==='context')return i.id;seen.add(i.id);i=itemBy(i.parent);}return null;}
function openType(t,keepDraft=false){if(!keepDraft)reflectionDraft='';type=t;branch=null;polarity=null;all=false;infoId=null;}
function clearUndo(){clearTimeout(undoTimer);undo=null;}
function renderUndo(){const el=$('#undo');if(!undo||Date.now()>=undo.expires){el.hidden=true;return;}el.hidden=false;el.innerHTML=`<span>✓ Salvat: ${esc(undo.label)}</span>${btn('undo','Undo')}`;}
async function undoCapture(){if(!undo||Date.now()>=undo.expires){clearUndo();renderUndo();return;}const u=undo;let e=eventBy(u.eid);if(!e||e.nodes.at(-1)?.id!==u.nid){clearUndo();renderUndo();return;}if(await mutate(s=>{let j=s.events.findIndex(x=>x.id===u.eid);if(u.previous)s.events[j]=u.previous;else s.events.splice(j,1);s.active=u.activeBefore;})){clearUndo();tab='capture';editing=false;infoId=null;({type,branch,polarity,all,mode}=u.view);reflectionDraft=u.view.reflectionDraft||'';render();if(type==='reaction'&&$('#textnode'))$('#textnode').value=u.view.reactionDraft||'';window.scrollTo(0,0);notify('Ultima captare a fost anulată.');}}
function renderInfo(){const el=$('#sheet');const i=itemBy(infoId);el.hidden=!i;if(!i)return;el.innerHTML=`<div class="sheetpanel" role="dialog" aria-modal="true" aria-label="Detalii"><div class="handle"></div><h2>${esc(i.label)}</h2><p>${esc(i.description||'Fără descriere.')}</p><small>${esc(path(i))}</small>${eligible(i,type)?btn('tag','Selectează',i.id,'primary full'):''}${btn('closeinfo','Închide','','full')}</div>`;}

document.addEventListener('input',ev=>{if(tab==='capture'&&type==='reflection'&&ev.target.id==='textnode')reflectionDraft=ev.target.value;});
document.addEventListener('click',async ev=>{let b=ev.target.closest('button');if(!b||busy||!state)return;if(b.dataset.tab){goto(b.dataset.tab);return}if(b.dataset.action){try{await handle(b.dataset.action,b.dataset.value)}catch(e){notify('Eroare: '+e.message)}}});
document.querySelectorAll('[data-tab]').forEach(b=>{b.innerHTML=icon(b.dataset.tab)+' '+esc(b.textContent);});
(async()=>{try{db=await openDB();state=await read();const next=upgrade(clone(state));if(JSON.stringify(next)!==JSON.stringify(state))await write(next);state=next;mode=state.active?'synapse':'orphan';render();checkPublic(false);if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>notify('Offline încă indisponibil.'));}catch(e){$('#main').innerHTML=`<div class="card error">Baza de date nu poate fi deschisă: ${esc(e.message)}. Folosește HTTPS sau localhost, fără mod privat.</div>`}})();
