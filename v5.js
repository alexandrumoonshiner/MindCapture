/* v5.0 UI and data workflows. Loaded before the v4.1-compatible core. */
'use strict';
let ioBusy=false, invitation=null, inviteTimer=null;
let checkValues=new Map(),checkSaved=new Map(),checkTouched=new Set();
let searchText='',historyQuery='',histFrom='',histTo='',histDim='',histPol='',analysisDay='',analysisMode='abacus',analysisZoom=1,selectedGraph=[],graphLinks=[];
let flashGesture=null, flashKeyboard=new Map(), maskTimer=null;
const defaultFlash={dwell:200,radius:24,trail:true};
function validateStateV5(s){
 if(!s||s.version!==6||typeof s.deviceId!=='string'||!s.deviceId||!s.settings||typeof s.settings.discretion!=='boolean')throw Error('Stare locală v6 invalidă.');
 const f=s.settings.flash;if(!f||!Number.isInteger(f.dwell)||f.dwell<0||f.dwell>1000||f.dwell%25||!Number.isInteger(f.radius)||f.radius<12||f.radius>36||f.radius%2||typeof f.trail!=='boolean')throw Error('Setări Flash invalide.');
 validItems(s.items);validVersions(s.catalogVersions);validContexts(s.checkinContexts);validatePublicMeta(s);
 if(s.centralCatalogs){for(const t of PUBLIC_TYPES)if(s.centralCatalogs[t])validateModule(s.publicCatalogs?.[t],t);}
 MindTransfer.validateRecords(s,{allowOpen:true});
 if(s.active!==null&&!s.events.some(e=>e.id===s.active&&e.kind==='synapse'&&!e.closed))throw Error('Experiență activă invalidă.');
 if(s.navigation!==null&&s.navigation!==undefined&&(!s.navigation||!SPER.includes(s.navigation.type)||![null,'positive','negative','legacy'].includes(s.navigation.polarity)||!(s.navigation.branch===null||typeof s.navigation.branch==='string')))throw Error('Navigare invalidă.');
 return s;
}
function familyFor(t,i){
 if(!i)return null;const a=ancestry(state,i);
 if(t==='stimulus')return a.find(x=>x.type==='context')?.id||a[0]?.id||null;
 if(t==='perception'){const f=a[1];const m=f?.id.match(/^mc21-perception-(?:positive|negative)-(0[1-6])$/);return m?'mc21-perception-family-'+m[1]:f?.id||null;}
 if(t==='emotion')return a[0]?.id||null;return null;
}
function clearInvitation(){clearTimeout(inviteTimer);invitation=null;const el=document.querySelector('#instantReflection');if(el)el.remove();}
function offerReflection(eid){clearInvitation();invitation={eid,until:Date.now()+5000};inviteTimer=setTimeout(clearInvitation,5000);render();}
function navSnapshot(){return SPER.includes(type)?{type,branch:branch||null,polarity:polarity||null}:null;}
async function rememberNav(){if(!state.active)return true;const n=navSnapshot();if(MindTransfer.canonical(state.navigation??null)===MindTransfer.canonical(n))return true;return mutate(s=>{s.navigation=n;});}
function restoreNavigation(){type=null;branch=null;polarity=null;all=false;mode='synapse';}
function openResume(){const n=state.navigation;if(n&&SPER.includes(n.type)){openType(n.type);polarity=n.polarity;branch=n.branch;if(branch&&(!itemBy(branch)||(hybrid(type)&&!hybridCategories(type,polarity).some(i=>i.id===branch))))branch=null;}else{const e=eventBy();const j=e?SPER.indexOf(e.nodes.filter(n=>SPER.includes(n.type)).at(-1)?.type):-1;openType(SPER[Math.min(Math.max(j+1,0),3)]);}searchText='';}
function summaryV5(e){if(!e)return '';return '<div class="sperSummary">'+SPER.map((t,j)=>{const a=e.nodes.filter(n=>n.type===t);return '<div><b>'+['S','P','E','R'][j]+'</b><span>'+ (a.length?a.map(n=>'<span class="poltext '+esc(n.polarity||'')+'">'+esc(nodeTitle(n)||'Reacție')+'</span>').join(' · '):'—')+'</span></div>';}).join('')+'</div>';}
function captureV5(){
 if(mode==='checkin')return checkinV5();if(mode==='flash')return flashV5();if(type)return pickerV5();
 const e=eventBy();let s='';
 if(invitation&&Date.now()<invitation.until)s+='<div id="instantReflection">'+btn('instant','Scrii reflecția acum?',invitation.eid,'primary full')+'</div>';
 if(e)s+='<div class="card activecard"><div class="row spread"><strong>Experiență în curs</strong><small>'+e.nodes.length+' noduri</small></div>'+summaryV5(e)+'<div class="grid">'+btn('continue','Continuă','','primary')+btn('finish','Închide')+'</div>'+btn('pause','Continuă mai târziu','','full')+'</div>';
 if(!state.items.some(i=>SPE.includes(i.type)))s+='<div class="card">'+esc(publicStatus||'Inițializare cataloage…')+' '+btn('goto','Verifică în Data','data','full')+'</div>';
 else if(pendingTypes().length)s+='<div class="card"><small>Actualizări de catalog în așteptare.</small> '+btn('goto','Vezi în Data','data','full')+'</div>';
 s+=tiles()+'<div class="grid captureV5Modes">'+btn('mode',icon('checkin')+' Check-in','checkin','modebutton')+btn('mode','<span aria-hidden="true">⚡</span> MindFlash','flash','modebutton')+'</div>';
 return s;
}
const hybrid=t=>t==='stimulus'||t==='perception';
function hybridCategories(t,pol){
 if(!['positive','negative'].includes(pol))return [];
 if(t==='stimulus')return children(t,null).filter(i=>i.type==='context'&&children(t,i.id).some(j=>isPolBranch(state,j,t)&&branchPol(j)===pol));
 return polarityRoots(t,pol);
}
function hybridSnapshot(t,category,pol,text){
 if(!hybridCategories(t,pol).some(i=>i.id===category?.id))throw Error('Categorie indisponibilă');
 const item=t==='stimulus'?children(t,category.id).find(i=>isPolBranch(state,i,t)&&branchPol(i)===pol):category;
 return {item,extra:{action:'hybrid_capture',polarity:pol,label:category.label,path:path(item),description:category.description||null,freeText:text.trim(),familyId:familyFor(t,item)}};
}
function hybridPicker(t){
 const cats=hybridCategories(t,polarity),b=cats.find(i=>i.id===branch);
 if(!polarity)return '<div class="grid segmented polarity">'+btn('polarity',polLabel(t,'positive'),'positive')+btn('polarity',polLabel(t,'negative'),'negative')+'</div>';
 const crumb='<div class="breadcrumb">'+esc(TYPES[t]+' › '+polLabel(t,polarity)+(b?' › '+b.label:''))+'</div>';
 if(!b)return crumb+'<h2>Categorie</h2><div class="grid">'+cats.map(i=>btn('branch',esc(i.label)+' <span class="chevron">›</span>',i.id,'branch')).join('')+'</div>';
 return crumb+'<div class="card"><label for="hybridText">Descriere (opțional)</label><textarea id="hybridText" placeholder="'+(t==='stimulus'?'Descrie ce s-a întâmplat…':'Descrie cum ai interpretat situația…')+'">'+esc(reflectionDraft)+'</textarea>'+btn('hybridSave','Salvează și continuă','','primary full')+btn('hybridMore','Salvează și adaugă încă unul','','full')+'</div>';
}
function unsavedCapture(){return tab==='capture'&&(type==='reaction'||hybrid(type))&&reflectionDraft.trim();}
function searchResultsV5(){
 const q=fold(searchText);if(!q)return '';
 const found=catItems(type).filter(i=>eligible(i,type)&&(!polarity||polarityMatches(type,i,polarity))&&fold(i.label+' '+(i.description||'')+' '+path(i)).includes(q));
 return found.length?found.slice(0,100).map(i=>'<div class="entry">'+tag(i,type)+'<small>'+esc(path(i))+'</small></div>').join(''):'<p class="muted">Niciun rezultat.</p>';
}
function pickerV5(){
 const t=type;if(!SPER.includes(t))return '';
 let back=SPE.includes(t)&&!!polarity;
 let s='<div class="pickerhead"><div class="row"><h1>'+TYPES[t]+'</h1>'+(back?btn('hierback','Înapoi'):'')+'</div>'+btn('finish','Închide')+'</div><p class="muted">'+SPER_DESC[SPER.indexOf(t)]+'</p>';
 if(eventBy())s+=summaryV5(eventBy());
 if(t==='reaction'){
  s+='<div class="grid segmented polarity">'+btn('polarity','Pozitivă','positive',polarity==='positive'?'selected':'')+btn('polarity','Negativă','negative',polarity==='negative'?'selected':'')+'</div>';
  if(polarity)s+='<div class="card"><label for="textnode">Reacție '+(polarity==='positive'?'pozitivă':'negativă')+'</label><textarea id="textnode" placeholder="Descrie reacția ta…">'+esc(reflectionDraft)+'</textarea>'+btn('textnode','Salvează reacția','','primary full')+'</div>';
  s+='<div class="grid quickclosure">'+btn('quickclose','Închide Pozitiv','positive','closepositive')+btn('quickclose','Închide Negativ','negative','closenegative')+'</div>';return s;
 }
 if(!catItems(t).length)return s+'<p class="muted">Nomenclator indisponibil. Verifică actualizările în Data.</p>';
 if(hybrid(t))return s+hybridPicker(t);
 s+='<input id="catalogSearch" type="search" placeholder="Caută în nomenclator" aria-label="Caută în nomenclator" value="'+esc(searchText)+'"><div id="catalogResults">'+searchResultsV5()+'</div><div id="catalogBrowse" '+(searchText?'hidden':'')+'>';
 s+='<div class="grid segmented polarity">'+btn('polarity',polLabel(t,'positive'),'positive',polarity==='positive'?'selected':'')+btn('polarity',polLabel(t,'negative'),'negative',polarity==='negative'?'selected':'')+'</div>';
 if(hasLegacy(t))s+=btn('polarity','Nespecificată · nomenclator anterior','legacy',polarity==='legacy'?'selected full':'full');
 if(!polarity)return s+'</div>';
 const roots=polarityRoots(t,polarity),b=roots.find(i=>i.id===branch);
 s+='<div class="breadcrumb">'+esc(TYPES[t]+' › '+(polLabel(t,polarity)||'Nespecificată')+(b?' › '+cleanLabel(b.label):''))+'</div>';
 if(b){
  if(t==='emotion'){
   const groups=children(t,b.id).filter(c=>emotionBranchAllows(state,c,polarity));
   s+=groups.map(c=>'<section class="cluster"><h2>'+esc(c.label)+'</h2><div class="grid">'+children(t,c.id).filter(i=>eligible(i,t)&&polarityMatches(t,i,polarity)).map(i=>tag(i,t)).join('')+'</div></section>').join('')||'<p class="muted">Nicio emoție disponibilă.</p>';
  }else{
   const vals=t==='perception'?children(t,b.id).filter(i=>eligible(i,t)&&polarityMatches(t,i,polarity)):srValues(t,b,polarity);
   s+='<div class="grid">'+vals.map(i=>tag(i,t)).join('')+'</div>';
  }
 }else s+='<h2>'+({emotion:'Emoții primare',perception:'Dimensiuni',stimulus:'Categorii'})[t]+'</h2><div class="grid">'+roots.map(i=>btn('branch',esc(cleanLabel(i.label))+' <span class="chevron">›</span>',i.id,'branch')).join('')+'</div>';
 return s+'</div>';
}
async function logNodeV5(label,item=null,extra={},stay=false){
 if(!SPER.includes(type)||mode!=='synapse'||busy)return;
 if(item&&extra.action!=='hybrid_capture'&&!eligible(item,type))return notify('Selectează o valoare finală.');
 if(type!=='reaction'&&!item)return;
 if(type==='reaction'&&!['positive','negative'].includes(extra.polarity))return;
 const t=type,prior=eventBy(),previous=prior?clone(prior):null,activeBefore=state.active,view={type,branch,polarity,all,mode:'synapse',reflectionDraft,reactionDraft:t==='reaction'?label:''};
 const n={id:id(),type:t,itemId:item?.id||null,label,path:item?path(item):label,description:item?.description||null,created:now(),source:'manual',contextId:item?rootContext(item):null,polarity:item?itemPolarity(state,item,t):null,catalogVersion:item?captureCatalogVersion(state,t):null,familyId:item?familyFor(t,item):null,...extra};const eid=prior?.id||id(),closes=t==='reaction',next=stay?t:SPER[SPER.indexOf(t)+1];
 if(!await mutate(s=>{let e=s.events.find(x=>x.id===eid);if(!e){e={id:eid,kind:'synapse',created:n.created,updated:n.created,startType:t,direction:'forward',closed:false,nodes:[]};s.events.push(e);}e.nodes.push(n);e.updated=n.created;if(closes){closedKind(e);s.active=null;s.navigation=null;}else{s.active=eid;s.navigation={type:next,branch:null,polarity:null};}MindTransfer.validateRecords(s,{allowOpen:true});}))return;
 clearUndo();undo={eid,nid:n.id,previous,activeBefore,view,label:nodeTitle(n)||'Reacție',expires:Date.now()+30000};undoTimer=setTimeout(()=>{clearUndo();renderUndo()},30000);
 infoId=null;reflectionDraft='';searchText='';if(closes){type=null;polarity=null;branch=null;render();notify(eventBy(eid).kind==='orphan'?'Punct salvat.':'Experiență salvată.');offerReflection(eid);}else{openType(next);render();window.scrollTo(0,0);}
}
function closedKind(e){e.closed=true;if(e.nodes.length===1&&SPER.includes(e.nodes[0].type)){e.kind='orphan';e.direction=null;}else{e.kind='synapse';e.direction=e.direction||'forward';}}
async function closeV5(pause=false){
 if(mode==='checkin'){leaveCheckin();return;}if(mode==='flash'){cancelFlash();mode='synapse';render();return;}
 if(unsavedCapture()&&!confirm('Textul nu a fost salvat. Continui fără el?'))return;
 const e=eventBy();if(!e){type=null;branch=null;polarity=null;render();return;}
 const eid=e.id;
 if(await mutate(s=>{const x=s.events.find(z=>z.id===eid);if(!pause)closedKind(x);x.updated=now();s.active=null;if(!pause)s.navigation=null;MindTransfer.validateRecords(s,{allowOpen:true});})){
  clearUndo();reflectionDraft='';mode='synapse';type=null;branch=null;polarity=null;searchText='';render();notify(pause?'Experiență salvată pentru mai târziu.':eventBy(eid).kind==='orphan'?'Punct salvat.':'Experiență salvată.');if(!pause)offerReflection(eid);
 }
}
function renderV5(){
 if(!state)return;
 if(state.settings.discretion){
  clearInvitation();cancelFlash();clearUndo();infoId=null;document.body.classList.add('discreet');$('#main').innerHTML='';$('#stepnav').hidden=true;$('#undo').hidden=true;$('#sheet').hidden=true;$('#toast').style.display='none';$('#mask').hidden=false;return;
 }
 document.body.classList.remove('discreet');$('#mask').hidden=true;
 scheduleInstall();
 $('#main').innerHTML=editing?editor():({capture,history,catalogs:catalog,data:dataPage}[tab]());
 document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
 const flash=tab==='capture'&&mode==='flash';document.body.classList.toggle('flashing',flash);
 const show=tab==='capture'&&mode==='synapse'&&SPER.includes(type)&&!editing;$('#stepnav').hidden=!show;document.body.classList.toggle('picking',show);
 if(show){const j=SPER.indexOf(type);$('#stepnav').innerHTML=(j>0?btn('step','‹ '+TYPES[SPER[j-1]],SPER[j-1]):'<span></span>')+'<span class="stepCurrent">'+['S','P','E','R'][j]+'</span>'+(j<3?btn('step',TYPES[SPER[j+1]]+' ›',SPER[j+1]):'<span></span>');}
 renderInfo();renderUndo();
 if(flash)paintFlash(flashKeyboard);
}
function gotoV5(t){
 if(mode==='checkin'&&!canLeaveCheckin())return; if(mode==='flash')cancelFlash();
 if(unsavedCapture()&&!confirm('Textul nu a fost salvat. Continui fără el?'))return;
 clearInvitation();mode='synapse';checkValues.clear();checkSaved.clear();checkTouched.clear();flashKeyboard.clear();
 contextEdit=null;historyAction=null;consultationView=null;reflectionDraft='';tab=t;type=null;branch=null;polarity=null;all=false;editing=false;infoId=null;searchText='';selectedGraph=[];render();window.scrollTo(0,0);
}
function checkinV5(){
 const cs=contextList().filter(c=>!c.archived);return '<div class="pickerhead"><h1>Check-in</h1><div class="row">'+btn('saveCheck','Salvează','','primary')+btn('closeCheck','Închide')+'</div></div><div class="vu-legend"><span class="poltext negative">Negativ</span><span>Neutru</span><span class="poltext positive">Pozitiv</span></div><div class="context-grid">'+cs.map(c=>'<div class="context-row"><div class="context-label" title="'+esc(c.description)+'">'+esc(c.label)+'<small class="checkStatus" data-checkstat="'+esc(c.id)+'">'+checkStatus(c.id)+'</small></div>'+meter(checkValues.get(c.id)||0,true,c)+'</div>').join('')+'</div>'+(!cs.length?'<p class="empty">Nu există contexte active. Publică nomenclatorul Check-in în GitHub.</p>':'')+'<p class="muted context-help">Alege valorile, apoi Salvează. Neutru nu generează o înregistrare.</p>';
}
function checkStatus(cid){const v=checkValues.get(cid)||0;return esc(LEVEL_NAMES[v+3]+(checkTouched.has(cid)&&v===(checkSaved.get(cid)||0)?' · salvat':v!==(checkSaved.get(cid)||0)?' · nesalvat':''));}
function updateCheck(el,v){setMeter(el,v);const cid=el.dataset.context;checkValues.set(cid,v);const n=el.closest('.context-row')?.querySelector('.checkStatus');if(n)n.textContent=LEVEL_NAMES[v+3]+(checkTouched.has(cid)&&v===(checkSaved.get(cid)||0)?' · salvat':v!==(checkSaved.get(cid)||0)?' · nesalvat':'');}
function checkDirty(){return [...checkValues].some(([k,v])=>v!==(checkSaved.get(k)||0));}
function canLeaveCheckin(){return !checkDirty()||confirm('Există valori nesalvate. Renunți la ele?');}
function leaveCheckin(){if(!canLeaveCheckin())return false;checkValues.clear();checkSaved.clear();checkTouched.clear();mode='synapse';render();return true;}
async function saveCheck(){
 const dirty=[...checkValues].filter(([k,v])=>v!==(checkSaved.get(k)||0)),entries=[];
 for(const [cid,v] of dirty){const c=state.checkinContexts.find(x=>x.id===cid&&!x.archived);if(!c||!v)continue;const time=now(),pol=v>0?'positive':'negative',n={id:id(),type:'checkin_context',itemId:null,label:c.label,path:c.label,description:c.description,created:time,source:'manual',action:'contextual_checkin',contextId:c.id,polarity:pol,catalogVersion:state.publicCatalogs?.checkin?.version||null,intensity:Math.abs(v),signedValue:v,polarityMeaning:v>0?c.positiveMeaning:c.negativeMeaning,contextDescription:c.description,contextActiveFrom:c.monitoringPeriods.find(p=>p.to===null)?.from||c.created};entries.push({id:id(),kind:'checkin',created:time,updated:time,startType:n.type,direction:null,closed:true,nodes:[n]});}
 if(!dirty.length)return notify('Nicio modificare de salvat.');
 if(entries.length&&!await mutate(s=>{s.events.push(...entries);MindTransfer.validateRecords(s,{allowOpen:true});}))return;
 for(const [k,v] of dirty){checkSaved.set(k,v);checkTouched.add(k);}clearUndo();render();notify(entries.length?entries.length+' valori salvate.':'Neutru · nicio înregistrare nouă.');
}
document.addEventListener('pointerdown',e=>{const el=e.target.closest('.vu-slider');if(!el||busy||sliderDrag||e.button!==0)return;sliderDrag={el,pointer:e.pointerId,old:Number(el.dataset.level)};el.setPointerCapture(e.pointerId);updateCheck(el,meterValue(el,e.clientX));});
document.addEventListener('pointermove',e=>{if(sliderDrag?.pointer===e.pointerId)updateCheck(sliderDrag.el,meterValue(sliderDrag.el,e.clientX));});
document.addEventListener('pointerup',e=>{if(sliderDrag?.pointer===e.pointerId){updateCheck(sliderDrag.el,meterValue(sliderDrag.el,e.clientX));sliderDrag=null;}});
for(const k of ['pointercancel','lostpointercapture'])document.addEventListener(k,e=>{if(sliderDrag?.pointer===e.pointerId){updateCheck(sliderDrag.el,sliderDrag.old);sliderDrag=null;}});
document.addEventListener('keydown',e=>{const el=e.target.closest('.vu-slider');if(!el||busy)return;let v=Number(el.dataset.level);if(['ArrowLeft','ArrowDown','ArrowRight','ArrowUp','Home','End','Escape'].includes(e.key)){e.preventDefault();updateCheck(el,e.key==='Escape'?0:e.key==='Home'?-3:e.key==='End'?3:Math.max(-3,Math.min(3,v+(['ArrowRight','ArrowUp'].includes(e.key)?1:-1))));}});
function flashV5(){
 return '<div class="flashpanel"><div class="flashhead"><h1>MindFlash</h1><div class="row">'+btn('flashKeyboardSave','Salvează','','flash-keysave')+btn('closeFlash','Închide')+'</div></div><div id="flashBoard" aria-label="MindFlash – gest continuu">'+SPER.map((t,j)=>'<div class="flashquadrant" data-q="'+t+'"><div class="flashinitial">'+['S','P','E','R'][j]+'</div>'+MindTransfer.positions.map(([v,intensity],k)=>'<button class="flashpoint fp'+(k+1)+' val'+(v===-1?'neg':v===1?'pos':'neu')+' int'+intensity+'" data-ft="'+t+'" data-fp="'+(k+1)+'" type="button" aria-label="'+esc(TYPES[t]+' '+(v===-1?'negativ':v===1?'pozitiv':'neutru')+' '+intensity)+'" aria-pressed="false"></button>').join('')+'</div>').join('')+'<svg class="flashtrail" aria-hidden="true"><polyline id="flashLine" points="" /></svg></div><p class="flashhint">Ține degetul pe punct, apoi continuă spre următorul cadran. Ridică degetul pentru a salva.</p></div>';
}
function flashSel(el){const pos=Number(el.dataset.fp),[valence,intensity]=MindTransfer.positions[pos-1];return {type:el.dataset.ft,position:pos,valence,intensity,created:now()};}
function paintFlash(map){document.querySelectorAll('.flashpoint').forEach(el=>{const on=map.get(el.dataset.ft)?.position===Number(el.dataset.fp);el.classList.toggle('confirmed',on);el.setAttribute('aria-pressed',String(on));});}
function clearCandidate(){if(!flashGesture)return;clearTimeout(flashGesture.timer);flashGesture.candidate?.classList.remove('candidate');flashGesture.candidate=null;}
function cancelFlash(){if(flashGesture){clearCandidate();flashGesture=null;}document.querySelectorAll('.flashpoint.candidate').forEach(e=>e.classList.remove('candidate'));const l=$('#flashLine');if(l)l.setAttribute('points','');paintFlash(new Map());}
function flashHit(x,y){
 let best=null,dist=Infinity;const all=[...document.querySelectorAll('.flashpoint')];const cs=all.map(el=>{const r=el.getBoundingClientRect();return {el,x:r.left+r.width/2,y:r.top+r.height/2};});
 let nearestGap=Infinity;for(let i=0;i<cs.length;i++)for(let j=i+1;j<cs.length;j++)nearestGap=Math.min(nearestGap,Math.hypot(cs[i].x-cs[j].x,cs[i].y-cs[j].y));
 const radius=Math.min(state.settings.flash.radius,nearestGap*.45);
 for(const c of cs){const d=Math.hypot(x-c.x,y-c.y);if(d<=radius&&d<dist){best=c.el;dist=d;}}return best;
}
function flashMove(e){
 const g=flashGesture;if(!g||g.pointer!==e.pointerId)return;const board=$('#flashBoard');if(!board)return;const r=board.getBoundingClientRect();
 if(state.settings.flash.trail){g.trail.push([Math.round(e.clientX-r.left),Math.round(e.clientY-r.top)]);if(g.trail.length>240)g.trail.shift();$('#flashLine').setAttribute('points',g.trail.map(x=>x.join(',')).join(' '));}
 const target=flashHit(e.clientX,e.clientY);if(target===g.candidate)return;clearCandidate();if(!target)return;
 g.candidate=target;target.classList.add('candidate');const confirmNode=()=>{if(flashGesture!==g||g.candidate!==target)return;const sel=flashSel(target);g.selected.delete(sel.type);g.selected.set(sel.type,sel);paintFlash(g.selected);target.classList.remove('candidate');};
 const wait=state.settings.flash.dwell;if(wait===0)confirmNode();else g.timer=setTimeout(confirmNode,wait);
}
async function saveFlash(map){
 if(!map.size){notify('Nicio valoare selectată.');return;}
 const ns=[...map.values()].sort((a,b)=>Date.parse(a.created)-Date.parse(b.created)).map(x=>{const pol=x.valence===0?'neutral':x.valence>0?'positive':'negative',label=(x.valence===0?'Neutră':x.valence>0?'Pozitivă':'Negativă')+' · '+x.intensity+'/3';return {...x,id:id(),itemId:null,label,path:label,description:null,source:'flash',action:'flash_capture',polarity:pol,catalogVersion:null,contextId:null};});
 const eid=id(),e={id:eid,kind:'flash',created:ns[0].created,updated:now(),startType:ns[0].type,direction:null,closed:true,nodes:ns};
 if(await mutate(s=>{s.events.push(e);MindTransfer.validateRecords(s,{allowOpen:true});})){clearUndo();flashKeyboard.clear();mode='synapse';type=null;render();notify('Flash salvat.');offerReflection(eid);}
}
document.addEventListener('pointerdown',e=>{
 if(flashGesture&&e.pointerId!==flashGesture.pointer){cancelFlash();return;}const board=e.target.closest('#flashBoard');if(!board)return;if(busy||e.button!==0||!e.isPrimary)return;
 e.preventDefault();flashKeyboard.clear();flashGesture={pointer:e.pointerId,selected:new Map(),trail:[],candidate:null,timer:null};paintFlash(flashGesture.selected);board.setPointerCapture(e.pointerId);flashMove(e);
});
document.addEventListener('pointermove',e=>{if(flashGesture?.pointer===e.pointerId){e.preventDefault();flashMove(e);}});
document.addEventListener('pointerup',e=>{if(flashGesture?.pointer===e.pointerId){const chosen=new Map(flashGesture.selected);cancelFlash();saveFlash(chosen);}});
for(const k of ['pointercancel','lostpointercapture'])document.addEventListener(k,e=>{if(flashGesture?.pointer===e.pointerId)cancelFlash();});
window.addEventListener('blur',()=>{if(flashGesture)cancelFlash();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&flashGesture)cancelFlash();});
document.addEventListener('click',e=>{const point=e.target.closest('.flashpoint');if(point&&e.detail===0&&!flashGesture&&mode==='flash'){const sel=flashSel(point);flashKeyboard.delete(sel.type);flashKeyboard.set(sel.type,sel);paintFlash(flashKeyboard);}});
function localDay(iso){const d=new Date(iso);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
function today(){return localDay(new Date());}
function dayRecord(day){return state.events.filter(e=>e.closed&&localDay(e.created)===day);}
function historyFiltered(){
 return [...state.events].filter(e=>(historyFilter==='all'||e.kind===historyFilter)&&(!histFrom||localDay(e.created)>=histFrom)&&(!histTo||localDay(e.created)<=histTo)&&(!histDim||e.nodes.some(n=>n.type===histDim&&(!histPol||n.polarity===histPol)))&&(!histPol||e.nodes.some(n=>n.polarity===histPol))&&(!historyQuery||fold([kind(e),e.id,...e.nodes.flatMap(n=>[n.label,n.path,n.description,n.freeText,n.polarityMeaning]),...reflectionsFor(e).map(r=>r.text)].join(' ')).includes(fold(historyQuery)))).sort((a,b)=>Date.parse(b.created)-Date.parse(a.created)||a.id.localeCompare(b.id));
}
function historyCard(e){
 const rs=reflectionsFor(e),requested=state.consultations.some(c=>c.record_id===e.id),display={...e,nodes:e.nodes.filter(n=>SPER.includes(n.type)||n.type==='checkin_context')},legacy=e.nodes.filter(n=>!SPER.includes(n.type)&&n.type!=='reflection'&&n.type!=='checkin_context');
 return '<div class="card recordcard" id="record-'+esc(e.id)+'"><div class="row spread"><span class="chip">'+icon(e.kind==='orphan'?'point':e.kind==='checkin'?'checkin':'sequence')+' '+kind(e)+'</span><small>'+date(e.created)+'</small></div>'+nodes(display)+(rs.length?'<h2>Reflecție</h2>'+rs.map(r=>'<div class="entry"><small>'+date(r.created)+'</small><div class="observedtext">'+esc(r.text)+'</div></div>').join(''):'')+(legacy.length?'<details><summary>Date istorice din versiuni anterioare</summary>'+nodes({...e,nodes:legacy})+'</details>':'')+(!e.closed?'<p class="muted">Experiență deschisă / incompletă</p>'+btn('resume','Completează',e.id,'full'):'<div class="grid historyactions">'+btn('reflect',icon('reflection')+' Reflecție',e.id)+btn('consult',icon('consult')+' Consultare',e.id)+'</div>'+btn('exportEvent','Exportă '+(e.kind==='synapse'?'experiența':'înregistrarea'),e.id,'full'))+(requested?'<p class="consultflag">'+icon('check')+' Consultare solicitată</p>':'')+'</div>';
}
function historyResults(){return historyFiltered().map(historyCard).join('')||'<p class="empty">Nicio înregistrare.</p>';}
function historyV5(){
 if(historyAction){const e=eventBy(historyAction.id);if(!e){historyAction=null;return historyV5();}if(historyAction.kind==='reflection')return topbar('Reflecție',kind(e)+' · '+date(e.created))+'<div class="card"><label for="reflectiontext">Reflecție</label><textarea id="reflectiontext" placeholder="Introdu reflecția ta…"></textarea>'+btn('savereflection','Salvează reflecția',e.id,'primary full')+btn('historyback','Închide','','full')+'</div>';
 if(historyAction.kind==='consultation')return topbar('Consultare',kind(e)+' · '+date(e.created))+'<div class="card"><p>Se exportă numai înregistrarea selectată și reflecțiile existente. Verifică textul înainte de a-l transmite unui AI extern.</p>'+(consultationView?'<label for="consultprompt">Înregistrare pentru consultare</label><textarea id="consultprompt" class="promptarea" readonly>'+esc(consultationView.text)+'</textarea>'+btn('copyprompt',icon('copy')+' Copiază pentru consultare','','primary full'):btn('generateconsult','Generează pentru consultare',e.id,'primary full'))+btn('historyback','Închide','','full')+'</div>';}
 if(!analysisDay)analysisDay=today();
 const es=dayRecord(analysisDay),count=MindTransfer.count({events:es,reflections:es.flatMap(reflectionsFor),consultations:[]});
 let s=topbar('History','')+'<section class="card daily"><div class="row spread"><h2>Sumar zilnic</h2><input aria-label="Ziua analizei" id="analysisDay" type="date" value="'+esc(analysisDay)+'"></div><div class="dailyCounts">'+[['Experiențe',count.synapse],['Puncte',count.orphan],['Check-in',count.checkin],['Flash',count.flash],['Reflecții',count.reflections],['Total',count.events]].map(([l,v])=>'<div><strong>'+v+'</strong><span>'+l+'</span></div>').join('')+'</div><div class="grid">'+btn('exportDay','Exportă ziua')+btn('exportWeek','Exportă săptămâna')+'</div><div class="row analysisTabs">'+[['abacus','Abacus'],['synapse','Synapse Map'],['flash','Flash Map']].map(([v,l])=>btn('analysis',l,v,analysisMode===v?'selected':'')).join('')+'</div>'+graphV5(es)+'</section>';
 s+='<div class="row historyfilters">'+[['all','Toate'],['orphan','Puncte'],['synapse','Experiențe'],['checkin','Check-in'],['flash','Flash']].map(([v,l])=>btn('filter',l,v,historyFilter===v?'selected':'')).join('')+'</div><div class="card filtercard"><input id="histSearch" type="search" aria-label="Caută în History" placeholder="Caută în experiențe și reflecții" value="'+esc(historyQuery)+'"><details '+(histFrom||histTo||histDim||histPol?'open':'')+'><summary>Filtre</summary><div class="grid"><div><label for="histFrom">De la</label><input id="histFrom" type="date" value="'+esc(histFrom)+'"></div><div><label for="histTo">Până la</label><input id="histTo" type="date" value="'+esc(histTo)+'"></div><select id="histDim" aria-label="Dimensiune"><option value="">Toate dimensiunile</option>'+[...SPER,'checkin_context'].map(t=>'<option value="'+t+'" '+(histDim===t?'selected':'')+'>'+esc(TYPES[t]||'Check-in')+'</option>').join('')+'</select><select id="histPol" aria-label="Polaritate"><option value="">Toate polaritățile</option>'+[['positive','Pozitiv'],['negative','Negativ'],['neutral','Neutru']].map(([v,l])=>'<option value="'+v+'" '+(histPol===v?'selected':'')+'>'+l+'</option>').join('')+'</select></div>'+btn('resetFilters','Resetează filtrele','','full')+'</details></div><div id="historyResults">'+historyResults()+'</div>';
 return s;
}
function graphSelect(ids){selectedGraph=[...new Set(ids)];const el=$('#graphDetails');if(el)el.innerHTML=graphDetails();document.querySelectorAll('[data-graphpick]').forEach(n=>{const pick=graphLinks[Number(n.dataset.graphpick)]||[];n.classList.toggle('graphDim',selectedGraph.length>0&&!pick.some(x=>selectedGraph.includes(x)));});}
function graphPick(ids){const index=graphLinks.push([...new Set(ids)])-1;return 'data-graphpick="'+index+'" tabindex="0" role="button" aria-label="Vezi '+ids.length+' înregistrări"';}
function graphDetails(){if(!selectedGraph.length)return '<p class="muted graphhelp">Selectează un punct sau traseu pentru detalii.</p>';return '<div class="row spread"><strong>'+selectedGraph.length+' înregistrări</strong>'+btn('graphReset','Închide')+'</div>'+selectedGraph.map(id=>{const e=eventBy(id);if(!e)return '';return '<div class="entry"><div class="row spread"><b>'+kind(e)+'</b><small>'+date(e.created)+'</small></div><small>'+esc(e.id)+'</small>'+nodes(e)+reflectionsFor(e).map(r=>'<p class="observedtext">'+esc(r.text)+'</p>').join('')+(analysisMode==='abacus'?'<div class="grid">'+btn('historyJump','Vezi în History',e.id)+btn('exportEvent','Exportă',e.id)+'</div>':'')+'</div>';}).join('');}
function colorFor(n){return n.polarity==='positive'?'#279a64':n.polarity==='negative'?'#d0505a':'#8798aa';}
function graphV5(es){
 graphLinks=[];const list=es.filter(e=>analysisMode==='flash'?e.kind==='flash':['orphan','synapse'].includes(e.kind)),graph=analysisMode==='abacus'?abacusV5(list):synapseV5(list,analysisMode==='flash');
 return graph+'<div id="graphDetails" class="graphdetails">'+graphDetails()+'</div>';
}
function abacusV5(list){
 if(!list.some(e=>e.nodes.some(n=>SPER.includes(n.type))))return '<p class="empty">Nu există experiențe pentru această zi.</p>';
 const day=new Date(analysisDay+'T00:00:00'),end=new Date(day);end.setDate(end.getDate()+1);const t0=day.getTime(),dayEnd=end.getTime(),max=Math.max(dayEnd,...list.flatMap(e=>e.nodes.filter(n=>SPER.includes(n.type)).map(n=>Date.parse(n.created))))+1;
 const W=760,H=252,x=t=>45+(Math.max(t0,Date.parse(t))-t0)/(max-t0)*(W-70),y=t=>43+SPER.indexOf(t)*52;
 let svg='<svg class="abacus" viewBox="0 0 '+W+' '+H+'" style="width:'+Math.round(100*analysisZoom)+'%;min-width:'+Math.round(550*analysisZoom)+'px" aria-label="Abacus zilnic">';
 for(let j=0;j<4;j++){const yy=y(SPER[j]);svg+='<text x="12" y="'+(yy+4)+'">'+['S','P','E','R'][j]+'</text><line x1="40" y1="'+yy+'" x2="'+(W-18)+'" y2="'+yy+'" class="graphgrid"/>';}
 for(let hour=0;hour<=24;hour+=4){const t=new Date(day);t.setHours(hour);const xx=x(t.toISOString());svg+='<line x1="'+xx+'" x2="'+xx+'" y1="24" y2="218" class="graphgrid"/><text x="'+xx+'" y="238" text-anchor="middle" class="graphTick">'+String(hour).padStart(2,'0')+':00</text>';}
 if(max>dayEnd+60000)svg+='<text x="'+(W-20)+'" y="12" text-anchor="end" class="graphTick">Continuare</text>';
 const collisions=new Map();
 for(const e of list){const ns=e.nodes.filter(n=>SPER.includes(n.type)).sort((a,b)=>Date.parse(a.created)-Date.parse(b.created));if(!ns.length)continue;
 const coords=ns.map(n=>{const k=n.type+':'+Math.round(x(n.created)/3),idx=collisions.get(k)||0;collisions.set(k,idx+1);return {n,x:x(n.created),y:y(n.type)+(idx%5-2)*2};});
 if(coords.length>1){const points=coords.map(c=>c.x+','+c.y).join(' ');svg+='<polyline class="abacusPath" points="'+points+'" '+graphPick([e.id])+'/><polyline class="graphHit" points="'+points+'" '+graphPick([e.id])+'/>';}
 for(const c of coords)svg+='<circle cx="'+c.x+'" cy="'+c.y+'" r="6" fill="'+colorFor(c.n)+'" class="abacusPoint" '+graphPick([e.id])+'/>';
 }
 // Group visually coincident points to expose all associated records, instead of hiding one under another.
 const hitGroups=new Map();for(const e of list)for(const n of e.nodes.filter(n=>SPER.includes(n.type))){const k=n.type+':'+Math.round(x(n.created)/8);if(!hitGroups.has(k))hitGroups.set(k,{x:x(n.created),y:y(n.type),ids:new Set()});hitGroups.get(k).ids.add(e.id);}
 for(const q of hitGroups.values())if(q.ids.size>1)svg+='<circle cx="'+q.x+'" cy="'+q.y+'" r="12" fill="transparent" stroke="none" '+graphPick([...q.ids])+'/>';
 return '<div class="row spread"><small>Ora locală</small><div class="row">'+btn('graphZoom','−','out')+btn('graphZoom','+','in')+'</div></div><div class="graphScroll">'+svg+'</svg></div>';
}
function synapsePosition(n,flash){
 if(flash)return n.position;
 if(n.type==='reaction')return n.polarity==='positive'?3:n.polarity==='negative'?7:0;
 const i=itemBy(n.itemId);const f=n.familyId||(i?familyFor(n.type,i):null);
 if(n.type==='stimulus'){const m=f?.match(/^mc21-context-(0[1-6])$/);return m?Number(m[1]):0;}
 if(n.type==='perception'){const m=f?.match(/^mc21-perception-family-(0[1-6])$/);return m?Number(m[1]):0;}
 if(n.type==='emotion')return ['gem-061','gem-074','gem-087','gem-100','gem-113','gem-120','gem-127'].indexOf(f)+1;
 return 0;
}
function synapseV5(list,flash){
 if(!list.length)return '<p class="empty">Nu există înregistrări pentru această zi.</p>';
 const centers=[[105,105],[315,105],[105,315],[315,315]],offsets=[[0,-58],[58,-58],[58,0],[58,58],[0,58],[-58,58],[-58,0],[-58,-58]];
 const coord=(key)=>{const [q,p]=key.split(':').map(Number);return [centers[q][0]+offsets[p-1][0],centers[q][1]+offsets[p-1][1]];};
 const counts=new Map(),edges=new Map();let unmapped=0;
 for(const e of list){const keys=e.nodes.filter(n=>SPER.includes(n.type)).sort((a,b)=>Date.parse(a.created)-Date.parse(b.created)).map(n=>{const p=synapsePosition(n,flash);if(!p){unmapped++;return null;}return SPER.indexOf(n.type)+':'+p;});
 for(const k of new Set(keys.filter(Boolean))){if(!counts.has(k))counts.set(k,new Set());counts.get(k).add(e.id);}
 for(let i=1;i<keys.length;i++){if(!keys[i-1]||!keys[i]||keys[i-1]===keys[i])continue;const k=keys[i-1]+'>'+keys[i];if(!edges.has(k))edges.set(k,new Set());edges.get(k).add(e.id);}
 }
 let svg='<svg viewBox="0 0 420 420" class="synapseGraph" aria-label="'+(flash?'Daily Flash Map':'Daily Synapse Map')+'">';
 centers.forEach(([x,y],j)=>{svg+='<rect x="'+(x-94)+'" y="'+(y-94)+'" width="188" height="188" rx="22" class="quadBg"/><text x="'+x+'" y="'+(y+7)+'" text-anchor="middle" class="quadLetter">'+['S','P','E','R'][j]+'</text>';});
 for(const [key,ids] of edges){const [a,b]=key.split('>'),[x1,y1]=coord(a),[x2,y2]=coord(b),w=Math.min(9,1.2+Math.sqrt(ids.size)*1.3);svg+='<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke-width="'+w+'" class="synapseLine" '+graphPick([...ids])+'/><line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" class="graphHit" '+graphPick([...ids])+'/>';}
 for(let q=0;q<4;q++)for(let p=1;p<=8;p++){const k=q+':'+p,ids=counts.get(k)||new Set(),[x,y]=coord(k),allowed=flash||(q===0||q===1?p<=6:q===2?p<=7:[3,7].includes(p)),r=ids.size?Math.min(24,5+Math.sqrt(ids.size)*4):4;
 let fill='#7897bb';if(flash){const v=MindTransfer.positions[p-1][0];fill=v===1?'#35a46e':v===-1?'#cf5661':'#8798aa';}else if(q===3)fill=p===3?'#35a46e':'#cf5661';
 svg+='<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+(allowed?fill:'#8495a5')+'" opacity="'+(ids.size?'.94':allowed?'.45':'.12')+'" class="mapBubble" '+(ids.size?graphPick([...ids]):'')+'/>';}
 return svg+'</svg>'+(unmapped?'<p class="muted">'+unmapped+' noduri fără mapare sigură. Disponibile în History.</p>':'');
}
function exportAnalysis(es,period){
 if(!confirm('Exportul pentru analiză este necriptat. Continui?'))return;
 const exp={format:'mindcapture-analysis-v1',period,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,exportedAt:now(),records:es.map(e=>({id:e.id,tip:kind(e),created:e.created,updated:e.updated,closed:e.closed,SPER:orderedNodes(e).filter(n=>SPER.includes(n.type)),other:orderedNodes(e).filter(n=>!SPER.includes(n.type)&&n.type!=='reflection'),reflections:reflectionsFor(e),consultations:state.consultations.filter(c=>c.record_id===e.id)}))};
 download('MindCapture-analiza-'+today()+'.json',JSON.stringify(exp,null,2),'application/json');
}
function weekRange(day){const a=new Date(day+'T00:00:00'),w=(a.getDay()+6)%7;a.setDate(a.getDate()-w);const b=new Date(a);b.setDate(b.getDate()+6);return [localDay(a),localDay(b)];}
document.addEventListener('click',e=>{const g=e.target.closest('[data-graphpick]');if(g)graphSelect(graphLinks[Number(g.dataset.graphpick)]||[]);});
document.addEventListener('keydown',e=>{const g=e.target.closest('[data-graphpick]');if(g&&['Enter',' '].includes(e.key)){e.preventDefault();graphSelect(graphLinks[Number(g.dataset.graphpick)]||[]);}});
document.addEventListener('input',e=>{const el=e.target;if(el.id==='catalogSearch'){searchText=el.value;$('#catalogResults').innerHTML=searchResultsV5();$('#catalogBrowse').hidden=!!searchText;}if(el.id==='histSearch'){historyQuery=el.value;$('#historyResults').innerHTML=historyResults();}if(tab==='capture'&&((type==='reaction'&&el.id==='textnode')||(hybrid(type)&&el.id==='hybridText')))reflectionDraft=el.value;});
document.addEventListener('change',e=>{const el=e.target;if(el.id==='analysisDay'){if(el.value){analysisDay=el.value;selectedGraph=[];render();}}else if(['histFrom','histTo','histDim','histPol'].includes(el.id)){if(el.id==='histFrom')histFrom=el.value;if(el.id==='histTo')histTo=el.value;if(el.id==='histDim')histDim=el.value;if(el.id==='histPol')histPol=el.value;$('#historyResults').innerHTML=historyResults();}});
function dataV5(){
 const f=state.settings.flash;
 return topbar('Data','Datele sunt salvate local; sincronizarea este manuală.')+syncPanel()+'<section class="card"><h2>Transfer manual · opțional</h2>'+btn('transferExport','Export pentru MindMerge','','primary full')+btn('transferImport','Import consolidat','','full')+'<p class="muted">Fișiere criptate cu aceeași parolă. Importul reunește datele, nu le înlocuiește.</p></section><section class="card"><h2>Backup și analiză</h2>'+btn('backup','Backup complet criptat','','full')+btn('restore','Restaurare backup criptat','','full')+btn('legacyImport','Migrare backup anterior (JSON)','','full')+btn('csv','Export CSV · toate înregistrările','','full')+'<p class="muted">CSV și exporturile pentru analiză sunt necriptate. Nu publica fișierele private.</p></section><section class="card"><h2>Setări MindFlash</h2><label for="dwell">Durata de staționare (ms): <output id="dwellOut">'+f.dwell+'</output></label><input id="dwell" type="range" min="0" max="1000" step="25" value="'+f.dwell+'"><label for="radius">Rază de detecție (px): <output id="radiusOut">'+f.radius+'</output></label><input id="radius" type="range" min="12" max="36" step="2" value="'+f.radius+'"><label class="row"><input style="width:auto;min-height:auto" type="checkbox" id="trail" '+(f.trail?'checked':'')+'> Afișează traseul degetului</label>'+btn('saveFlashSettings','Salvează setările','','primary full')+btn('resetFlashSettings','Revino la setările implicite','','full')+'</section><section class="card"><h2>Discretion Mode</h2>'+btn('maskOn','Activează Discretion Mode','','full')+'<p class="muted">Mascare vizuală. Baza de date locală nu este criptată.</p></section>'+publicPanel()+'<section class="card"><h2>Stocare și offline</h2><p>'+state.events.length+' înregistrări · '+state.events.reduce((s,e)=>s+e.nodes.length,0)+' noduri</p>'+btn('persist','Solicită stocare persistentă','','full')+btn('clear','Șterge toate înregistrările locale','','danger full')+'<p class="muted">Ștergerile nu se propagă; înregistrările pot reapărea din exporturi vechi. Fă backup înainte de ștergere. Nu deschide simultan mai multe ferestre.</p></section>';
}
document.addEventListener('input',e=>{if(e.target.id==='dwell')$('#dwellOut').textContent=e.target.value;if(e.target.id==='radius')$('#radiusOut').textContent=e.target.value;});
function closeIO(){const d=$('#ioDialog');d.dataset.locked='0';d.innerHTML='';if(d.open)d.close();ioBusy=false;scheduleInstall();}
function ioPanel(title,body){const d=$('#ioDialog');ioBusy=true;d.dataset.locked='0';d.innerHTML='<div class="row spread"><h2>'+esc(title)+'</h2><button type="button" class="ioCancel">Închide</button></div><div id="ioBody">'+body+'</div><p id="ioStatus" role="status" class="muted"></p>';if(!d.open)d.showModal();d.querySelector('.ioCancel').onclick=closeIO;}
function ioStatus(text,error=false){const n=$('#ioStatus');if(n){n.textContent=text;n.classList.toggle('negative',error);}}
function ioLock(b){const d=$('#ioDialog');d.querySelectorAll('button,input,select').forEach(x=>{if(b){x.dataset.ioDisabled=x.disabled?'1':'0';x.disabled=true;}else if('ioDisabled' in x.dataset){x.disabled=x.dataset.ioDisabled==='1';delete x.dataset.ioDisabled;}});d.dataset.locked=b?'1':'0';}
document.querySelector('#ioDialog').addEventListener('cancel',e=>{e.preventDefault();if(e.currentTarget.dataset.locked!=='1')closeIO();});
function passwordForm(title,desc,confirmPassword,onPass){
 ioPanel(title,'<p>'+esc(desc)+'</p><form id="ioPassword"><label for="pw">Parola comună</label><input id="pw" type="password" autocomplete="off" required>'+(confirmPassword?'<label for="pw2">Confirmă parola</label><input id="pw2" type="password" autocomplete="off" required>':'')+'<button class="primary full" type="submit">Continuă</button></form>');
 $('#ioPassword').onsubmit=async e=>{e.preventDefault();let pw=$('#pw').value;if(!pw)return; if(confirmPassword&&pw!==$('#pw2').value)return ioStatus('Parolele nu coincid.',true);
 $('#pw').value='';if(confirmPassword)$('#pw2').value='';ioLock(true);ioStatus('Se procesează local…');try{await onPass(pw);}catch(err){ioStatus(err.message,true);}finally{pw='';if($('#ioDialog').open&&$('#ioPassword'))ioLock(false);}};
}
function stamp(){return now().replace(/[-:]/g,'').slice(0,13).replace('T','-');}
async function encryptedBackup(password,full=true){
 const p=MindTransfer.payload(MindTransfer.project(state),'MindCapture',state.deviceId,full?state:undefined);
 const result=await MindTransfer.seal(p,password);download('MindCapture-'+(full?'backup-':'')+stamp()+'.mcbak',JSON.stringify(result),'application/json');
}
function beginExport(full){
 const drafts=state.events.filter(e=>!e.closed).length;
 if(!full&&drafts&&!confirm('Există '+drafts+' experiențe deschise, care nu vor fi transferate. Continuă fără ele?'))return;
 passwordForm(full?'Backup complet criptat':'Export pentru MindMerge',full?'Backupul include schițe, date și setări.':'Exportul include toate înregistrările închise și datele asociate.',true,async password=>{await encryptedBackup(password,full);closeIO();notify('Fișier criptat generat.');});
}
function conflictHTML(plan){
 return plan.conflicts.map((c,i)=>'<div class="card conflict"><b>'+esc(c.kind)+' · '+esc(c.id)+'</b><div class="conflictChoices">'+c.variants.map((v,j)=>'<label class="choice"><input type="radio" name="conflict-'+i+'" value="'+j+'" style="width:auto;min-height:auto"> '+esc(v.sources.join(', '))+'<pre>'+esc(JSON.stringify(v.item,null,2))+'</pre></label>').join('')+'</div></div>').join('');
}
async function fileV5(f,which){
 if(ioBusy||busy)return;
 if(f.size>MindTransfer.MAX_FILE)return notify('Fișier prea mare (max. 50 MB).');
 const legacy=which==='legacy',restore=which==='restore';
 passwordForm(legacy?'Migrare backup anterior':restore?'Restaurare backup':'Import consolidat',legacy?'JSON-ul vechi nu este criptat. Parola este folosită pentru copia de siguranță înainte de migrare.':'Introdu parola comună pentru a decripta fișierul.',legacy,async password=>{
  const raw=await f.text();let p;
  if(legacy){let a;try{a=JSON.parse(raw);}catch{throw Error('Fișier JSON invalid.');}if(!['mindcapture-backup-v1','mindcapture-backup-v2','mindcapture-backup-v3','mindcapture-backup-v4','mindcapture-backup-v5'].includes(a.format)||a.state?.version===6)throw Error('Alege un backup anterior MindCapture.');MindTransfer.guard(a);const old=upgrade(clone(a.state));p=MindTransfer.payload(MindTransfer.project(old),'MindCapture',old.deviceId,old);}
  else p=await MindTransfer.open(raw,password);
  let desired,plan=null;
  if(restore){if(p.scope!=='device-backup')throw Error('Alege un backup complet al dispozitivului.');desired=clone(p.deviceState);validateStateV5(desired);desired.deviceId=state.deviceId;desired=restoreCatalogPolicy(desired,state);validateStateV5(desired);}
  else{
   const opened=new Set(state.events.filter(e=>!e.closed).map(e=>e.id));if(p.records.events.some(e=>opened.has(e.id)))throw Error('Un ID coincide cu o experiență deschisă. Închide experiența locală înainte de import.');
   plan=MindTransfer.plan([{records:MindTransfer.project(state),source:'Local'},{records:p.records,source:f.name}]);
  }
  const n=MindTransfer.count(p.records), excluded=p.deviceState?.events.filter(e=>!e.closed).length||0,local=MindTransfer.project(state),newIds=['events','reflections','consultations'].reduce((sum,k)=>{const seen=new Set(local[k].map(x=>x.id));return sum+p.records[k].filter(x=>!seen.has(x.id)).length;},0);
  ioPanel(restore?'Confirmă restaurarea':'Previzualizare import','<p>'+esc(f.name)+' · '+n.events+' înregistrări · '+n.nodes+' noduri · '+n.reflections+' reflecții · '+n.consultations+' consultări</p>'+(restore?'<p class="warning">Restaurarea va înlocui datele locale, inclusiv schițele; cataloagele centrale nu sunt retrogradate.</p>':'<p>'+newIds+' entități noi, '+plan.unique+' identități unice, '+plan.duplicates+' duplicate, '+plan.conflicts.length+' conflicte. '+excluded+' schițe din fișier nu vor fi importate.</p>'+conflictHTML(plan))+'<button id="backupBefore" class="full">Descarcă copia de siguranță criptată</button><label class="row"><input id="confirmBackup" type="checkbox" disabled style="width:auto;min-height:auto"> Am păstrat copia de siguranță</label><button id="applyImport" class="primary full" disabled>'+ (restore?'Restaurează':'Aplică importul')+'</button>');
  $('#confirmBackup').disabled=true;$('#applyImport').disabled=true;
  $('#backupBefore').onclick=async()=>{ioLock(true);try{await encryptedBackup(password,true);ioStatus('Copia de siguranță a fost generată. Confirmă că ai păstrat-o.');}catch(e){ioStatus(e.message,true);return;}finally{ioLock(false);}$('#confirmBackup').disabled=false;$('#applyImport').disabled=!$('#confirmBackup').checked;};
  $('#confirmBackup').onchange=()=>{$('#applyImport').disabled=!$('#confirmBackup').checked;};
  $('#applyImport').onclick=async()=>{
   if(!$('#confirmBackup').checked)return;
   try{
    if(!restore){const choices=new Map();plan.conflicts.forEach((c,i)=>{const a=$('#ioDialog').querySelector('input[name="conflict-'+i+'"]:checked');if(a)choices.set(c.key,Number(a.value));});const r=MindTransfer.resolve(plan,choices);desired=clone(state);desired.events=[...r.events,...state.events.filter(e=>!e.closed)];const keep=new Set(state.events.filter(e=>!e.closed).map(e=>e.id));desired.reflections=[...r.reflections,...state.reflections.filter(x=>keep.has(x.record_id))];desired.consultations=[...r.consultations,...state.consultations.filter(x=>keep.has(x.record_id))];validateStateV5(desired);}
    ioLock(true);if(await mutate(s=>{for(const k of Object.keys(s))delete s[k];Object.assign(s,clone(desired));})){clearUndo();closeIO();restoreNavigation();gotoV5('data');notify(restore?'Backup restaurat.':'Import finalizat fără duplicare.');checkPublic(false);}else {ioLock(false);ioStatus('Salvarea a eșuat. Datele anterioare sunt păstrate.',true);}
   }catch(e){ioLock(false);ioStatus(e.message,true);}
  };
  // the password is scoped to these handlers until the dialog closes.
 });
}
function startFile(which){importMode=which;const f=$('#file');f.removeAttribute('accept');f.click();}
async function handleV5(a,v){
 if(ioBusy)return true;
 if(await handleSync(a))return true;
 switch(a){
  case 'pick':case 'step':if(!SPER.includes(v))return true;if(unsavedCapture()&&!confirm('Text nesalvat. Continui fără el?'))return true;clearInvitation();openType(v);searchText='';reflectionDraft='';await rememberNav();render();window.scrollTo(0,0);return true;
  case 'continue':openResume();render();return true;
  case 'branch':if(hybrid(type)&&!hybridCategories(type,polarity).some(i=>i.id===v))return true;reflectionDraft='';branch=v;all=true;searchText='';await rememberNav();render();return true;
  case 'hierback':if(unsavedCapture()&&!confirm('Text nesalvat. Continui fără el?'))return true;reflectionDraft='';if(branch)branch=null;else {polarity=null;branch=null;}searchText='';await rememberNav();render();return true;
  case 'polarity':if(hybrid(type)&&unsavedCapture()&&!confirm('Text nesalvat. Continui fără el?'))return true;if(hybrid(type))reflectionDraft='';if(type==='reaction'){polarity=v||null;branch=null;}else {polarity=v||null;branch=null;all=true;}searchText='';await rememberNav();render();return true;
  case 'hybridSave':case 'hybridMore':{if(!hybrid(type)||!branch)return true;const b=itemBy(branch),text=$('#hybridText')?.value??reflectionDraft;const {item,extra}=hybridSnapshot(type,b,polarity,text);await logNodeV5(b.label,item,extra,a==='hybridMore');return true;}
  case 'rank':case 'up':case 'down':return true;
  case 'tag':if(hybrid(type))return true;return false;
  case 'textnode':{const text=$('#textnode')?.value.trim();if(type==='reaction'&&polarity&&text)await logNodeV5(text,null,{polarity,action:'reaction_text'});else notify('Introdu textul sau alege Închide Pozitiv / Negativ.');return true;}
  case 'quickclose':if(type==='reaction'&&['positive','negative'].includes(v)){if(reflectionDraft.trim()&&!confirm('Închizi fără textul introdus?'))return true;await logNodeV5('',null,{polarity:v,action:'polarity_only_closure'});}return true;
  case 'finish':await closeV5();return true;
  case 'pause':await closeV5(true);return true;
  case 'mode':clearInvitation();type=null;branch=null;polarity=null;searchText='';reflectionDraft='';mode=v==='checkin'?'checkin':v==='flash'?'flash':'synapse';if(mode==='checkin'){checkValues.clear();checkSaved.clear();checkTouched.clear();}if(mode==='flash')flashKeyboard.clear();render();return true;
  case 'resume':{const e=eventBy(v);if(!e||e.closed||e.kind!=='synapse')return true;if(eventBy()&&state.active!==v&&!confirm('Experiența activă rămâne salvată. Deschizi alta?'))return true;if(await mutate(s=>{if(s.active!==v)s.navigation=null;s.active=v;})){tab='capture';mode='synapse';openResume();render();}return true;}
  case 'saveCheck':await saveCheck();return true;
  case 'closeCheck':leaveCheckin();return true;
  case 'closeFlash':cancelFlash();mode='synapse';flashKeyboard.clear();render();return true;
  case 'flashKeyboardSave':await saveFlash(flashKeyboard);return true;
  case 'instant':clearInvitation();clearUndo();tab='history';mode='synapse';historyAction={id:v,kind:'reflection'};render();return true;
  case 'reflect':case 'consult':clearInvitation();clearUndo();return false;
  case 'analysis':analysisMode=v;selectedGraph=[];render();return true;
  case 'graphZoom':analysisZoom=Math.min(4,Math.max(1,analysisZoom+(v==='in'?.5:-.5)));render();return true;
  case 'graphReset':graphSelect([]);return true;
  case 'historyJump':historyQuery=v;historyFilter='all';histFrom=histTo=histDim=histPol='';selectedGraph=[];render();document.getElementById('record-'+v)?.scrollIntoView({block:'start'});return true;
  case 'resetFilters':historyQuery=histFrom=histTo=histDim=histPol='';historyFilter='all';render();return true;
  case 'exportEvent':{const e=eventBy(v);if(e)exportAnalysis([e],{type:'event',id:v});return true;}
  case 'exportDay':exportAnalysis(dayRecord(analysisDay),{type:'day',day:analysisDay});return true;
  case 'exportWeek':{const [from,to]=weekRange(analysisDay);exportAnalysis(state.events.filter(e=>e.closed&&localDay(e.created)>=from&&localDay(e.created)<=to),{type:'week',from,to});return true;}
  case 'transferExport':beginExport(false);return true;
  case 'backup':beginExport(true);return true;
  case 'transferImport':startFile('merge');return true;
  case 'restore':startFile('restore');return true;
  case 'legacyImport':startFile('legacy');return true;
  case 'csv':if(confirm('Exportul CSV este necriptat. Continui?'))exportCSV();return true;
  case 'saveFlashSettings':{const f={dwell:Number($('#dwell').value),radius:Number($('#radius').value),trail:$('#trail').checked};if(await mutate(s=>{s.settings.flash=f;}))notify('Setări salvate.');return true;}
  case 'resetFlashSettings':if(await mutate(s=>{s.settings.flash={...defaultFlash};})){render();notify('Setări implicite restaurate.');}return true;
  case 'maskOn':if(await mutate(s=>{s.settings.discretion=true;})){render();}return true;
  case 'clear':if(confirm('Ștergi TOATE înregistrările locale? Ștergerea nu se propagă; înregistrările pot reapărea din backupuri vechi. Fă backup înainte.')){if(await mutate(s=>{s.events=[];s.active=null;s.reflections=[];s.consultations=[];s.navigation=null;})){clearUndo();render();notify('Înregistrări șterse local.');}}return true;
  default:return false;
 }
}
const maskEl=document.querySelector('#mask');
maskEl.addEventListener('pointerdown',e=>{if(e.button!==0||!e.isPrimary||!e.target.closest('#maskUnlock'))return;e.preventDefault();e.target.setPointerCapture(e.pointerId);clearTimeout(maskTimer);maskTimer=setTimeout(async()=>{if(await mutate(s=>{s.settings.discretion=false;}))render();},1500);});
for(const k of ['pointerup','pointercancel','lostpointercapture'])maskEl.addEventListener(k,()=>clearTimeout(maskTimer));
