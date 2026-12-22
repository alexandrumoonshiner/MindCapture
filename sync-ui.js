/* MindCapture 5.1 — local vault, recovery and Data UI integration. */
'use strict';
let syncSession=null,syncVault=null,syncMeta=null,syncHasRecovery=false,syncReady=false,syncRunning=false,syncMessage='',syncError=false;
const SYNC_KEYS={vault:'sync.vault.v1',meta:'sync.meta.v1',recovery:'sync.recovery.v1'};
function syncReadKey(key){return new Promise((resolve,reject)=>{const r=db.transaction('state','readonly').objectStore('state').get(key);r.onsuccess=()=>resolve(r.result??null);r.onerror=()=>reject(r.error);});}
function syncWriteKeys(entries){return new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite'),os=tx.objectStore('state');for(const [k,v] of entries){if(v===null)os.delete(k);else os.put(v,k);}tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Salvarea setărilor Sync a fost întreruptă.'));});}
async function initializeSync(){try{const [v,m,b]=await Promise.all([syncReadKey(SYNC_KEYS.vault),syncReadKey(SYNC_KEYS.meta),syncReadKey(SYNC_KEYS.recovery)]);syncVault=v;syncMeta=m;syncHasRecovery=!!b;syncReady=true;}catch{syncReady=false;syncMessage='Setările Sync nu au putut fi citite.';syncError=true;}if(tab==='data'&&!ioBusy&&!state.settings.discretion)render();}
function syncPanel(){
 const mainLabel=syncRunning?'Sync in progress…':syncSession?'Sync':syncVault?'Unlock & Sync':'Configurează Sync';
 const meta=syncMeta?.lastSync?'Last sync: '+date(syncMeta.lastSync)+(syncMeta.pending?' · new local changes pending':''):'Last sync: —';
 return '<section id="syncCard" class="card"><div class="row spread"><h2>Sincronizare</h2><span class="chip">'+(syncSession?'Deblocat':syncVault?'Blocat':'Neconfigurat')+'</span></div>'+
 '<p class="muted">Sync la cerere prin repository privat. Fără sincronizare în fundal.</p>'+
 '<button data-action="syncStart" class="primary full" '+(!syncReady||syncRunning?'disabled':'')+'>'+mainLabel+'</button>'+
 '<div class="grid">'+btn('syncConfig','Sync configuration')+(syncSession?btn('syncLock','Lock'):'')+'</div>'+
 '<p class="muted" aria-live="polite">'+esc(meta)+'</p>'+
 (syncMeta?.excluded?'<small>'+Number(syncMeta.excluded)+' schițe locale excluse la ultimul Sync.</small>':'')+
 (syncMessage?'<p role="status" class="'+(syncError?'negative':'positive')+'">'+esc(syncMessage)+'</p>':'')+
 (syncSession||syncVault?btn('syncForget','Forget credentials','','full'):'')+
 (syncHasRecovery?btn('syncRecovery','Descarcă copia de recuperare criptată','','full'):'')+
 '<small class="muted">Ștergerile locale nu se propagă; înregistrările vechi pot reapărea. Datele locale nu sunt criptate.</small></section>';
}
function syncRefresh(){if(tab==='data'&&!ioBusy&&!state.settings.discretion)render();}
function lockSync(){syncSession=null;}
function formConfig(){
 const c=syncSession?.config||MindSync.DEFAULT_CONNECTION;
 ioPanel('Sync configuration','<p>Repository-ul trebuie să fie <strong>privat</strong> și separat de MindCapture și MindFocus.</p><form id="syncConfigForm"><label for="syncOwner">GitHub owner</label><input id="syncOwner" required autocomplete="off" autocapitalize="off" spellcheck="false" value="'+esc(c.owner)+'"><label for="syncRepo">Private repository</label><input id="syncRepo" required autocomplete="off" autocapitalize="off" spellcheck="false" value="'+esc(c.repo)+'"><label for="syncBranch">Branch</label><input id="syncBranch" required autocomplete="off" autocapitalize="off" spellcheck="false" value="'+esc(c.branch)+'"><label for="syncPath">Encrypted path</label><input id="syncPath" required autocomplete="off" autocapitalize="off" spellcheck="false" value="'+esc(c.path)+'"><label for="syncToken">Fine-grained GitHub PAT</label><input id="syncToken" type="password" required autocomplete="off" autocapitalize="off" spellcheck="false"><label for="syncSecret">Data passphrase (minimum 12 caractere)</label><input id="syncSecret" type="password" required minlength="12" autocomplete="off"><label for="syncSecret2">Confirmă fraza secretă</label><input id="syncSecret2" type="password" required minlength="12" autocomplete="off"><label class="row"><input type="checkbox" id="syncRemember" checked style="width:auto;min-height:auto"> Salvează conexiunea și tokenul într-un vault local criptat</label><p class="muted">Nu salva parola în clar. Folosește aceeași frază secretă pe toate dispozitivele; tokenul poate fi diferit, dar limitat la același repository.</p><button class="primary full" type="submit">Verifică și salvează</button></form>');
 $('#syncConfigForm').onsubmit=async e=>{e.preventDefault();const p=$('#syncSecret').value;if(p!==$('#syncSecret2').value){ioStatus('Frazele secrete nu coincid.',true);return;}let v;try{v=MindSync.credentials({owner:$('#syncOwner').value,repo:$('#syncRepo').value,branch:$('#syncBranch').value,path:$('#syncPath').value},$('#syncToken').value,p);}catch(x){ioStatus(x.message,true);return;}
 const remember=$('#syncRemember').checked;ioLock(true);ioStatus('Se verifică repository-ul privat…');
 try{await MindSync.githubClient(v.config,v.token).verify();const target=await MindSync.sha256(MindSync.TARGET(v.config));const vault=remember?await MindSync.sealVault(v.config,v.token,v.secret):null;const meta=syncMeta?.target===target?syncMeta:null;await syncWriteKeys([[SYNC_KEYS.vault,vault],[SYNC_KEYS.meta,meta]]);syncVault=vault;syncMeta=meta;syncSession=v;syncMessage='Configurația este pregătită. Apasă Sync.';syncError=false;closeIO();syncRefresh();}
 catch(x){ioStatus(x.message||'Configurația nu a putut fi salvată.',true);if($('#ioDialog').open)ioLock(false);}
 };
}
function unlockAndSync(){
 ioPanel('Unlock & Sync','<form id="syncUnlockForm"><label for="syncUnlock">Fraza secretă</label><input type="password" id="syncUnlock" required autocomplete="off"><button type="submit" class="primary full">Unlock & Sync</button></form>');
 $('#syncUnlockForm').onsubmit=async e=>{e.preventDefault();if(syncRunning)return;let p=$('#syncUnlock').value;$('#syncUnlock').value='';ioLock(true);ioStatus('Se deblochează vault-ul…');try{syncSession=await MindSync.openVault(syncVault,p);p='';closeIO();await runSync();}catch(x){p='';ioStatus(x.message,true);if($('#ioDialog').open)ioLock(false);}};
}
function syncProgressPanel(){ioPanel('Sync in progress','<p>Se sincronizează datele criptate. Nu închide aplicația până la finalizare.</p>');ioLock(true);}
function syncProgress(message){ioStatus(message);}
function confirmRemoteCreate(config){return new Promise(resolve=>{
 ioPanel('Prima sincronizare','<p>Fișierul <strong>'+esc(config.path)+'</strong> nu există pe branch-ul <strong>'+esc(config.branch)+'</strong> din repository-ul privat. Creezi acum fișierul criptat?</p><button id="syncCreate" class="primary full">Creează fișierul criptat</button>');
 const d=$('#ioDialog');d.dataset.locked='1';d.querySelector('.ioCancel').textContent='Anulează';d.querySelector('.ioCancel').onclick=()=>{syncProgressPanel();resolve(false);};$('#syncCreate').onclick=()=>{syncProgressPanel();resolve(true);};
 });}
function chooseSyncConflicts(conflicts){return new Promise(resolve=>{
 const titles={events:'Înregistrare',reflections:'Reflecție',consultations:'Consultare'};
 const cards=conflicts.map((c,i)=>'<div class="card conflict"><strong>'+esc(titles[c.kind])+' · '+esc(c.id)+'</strong><div class="conflictChoices">'+c.variants.map((v,j)=>'<label class="choice"><input type="radio" name="syncConflict-'+i+'" value="'+j+'" style="width:auto;min-height:auto"> '+esc(v.sources.join(', '))+'<pre>'+esc(JSON.stringify(v.item,null,2))+'</pre></label>').join('')+'</div></div>').join('');
 ioPanel('Conflicte Sync','<p>Alege explicit versiunea păstrată pentru fiecare ID. Anularea nu scrie date.</p>'+cards+'<button id="syncResolve" class="primary full">Confirmă variantele</button>');const d=$('#ioDialog');d.dataset.locked='1';d.querySelector('.ioCancel').textContent='Anulează';d.querySelector('.ioCancel').onclick=()=>{syncProgressPanel();resolve(null);};
 $('#syncResolve').onclick=()=>{const choices=new Map();for(let i=0;i<conflicts.length;i++){const a=d.querySelector('input[name="syncConflict-'+i+'"]:checked');if(!a){ioStatus('Selectează toate conflictele.',true);return;}choices.set(conflicts[i].key,Number(a.value));}syncProgressPanel();resolve(choices);};
 });}
function atomicSyncCommit(expected,next,backup,meta){
 return new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite'),os=tx.objectStore('state'),r=os.get('main');let changed=false;
 r.onsuccess=()=>{if(!r.result||!same(r.result,expected)){changed=true;tx.abort();return;}if(backup)os.put(backup,SYNC_KEYS.recovery);os.put(next,'main');os.put(meta,SYNC_KEYS.meta);};tx.oncomplete=()=>resolve(true);tx.onerror=()=>reject(tx.error);tx.onabort=()=>changed?resolve(false):reject(tx.error||Error('Salvarea locală a fost întreruptă.'));});
}
async function reconcileLocal(result,session){
 const target=await MindSync.sha256(MindSync.TARGET(session.config));
 // No overwrite of in-flight captures. The compare-and-swap is over the entire state; backup, state and metadata are committed together.
 for(let i=0;i<4;i++){
  while(busy)await new Promise(r=>setTimeout(r,25));busy=true;
  try{
   const fresh=await read();validateStateV5(fresh);if(fresh.deviceId!==result.deviceId)throw Error('Starea locală a fost restaurată între timp. Repetă Sync.');
   const {next,pending}=await MindSync.reconcile(fresh,result);validateStateV5(next);
   // Preserve the last recovery point when no portable records change. Avoid changing only array order.
   const changed=MindSync.canonicalRecords(MindTransfer.project(fresh))!==MindSync.canonicalRecords(MindTransfer.project(next));
   const final=changed?next:fresh;
   let backup=null;if(changed){syncProgress('Se creează copia locală de recuperare criptată…');backup=await MindTransfer.seal(MindTransfer.payload(MindTransfer.project(fresh),'MindCapture',fresh.deviceId,fresh),session.secret);}
   const meta={lastSync:now(),target,sha:result.sha,pending,excluded:final.events.filter(e=>!e.closed).length};
   if(await atomicSyncCommit(fresh,final,backup,meta)){state=final;syncMeta=meta;if(backup)syncHasRecovery=true;clearUndo();return meta;}
  }finally{busy=false;}
 }
 throw Error('Datele locale s-au modificat repetat. Nu au fost suprascrise. Repetă Sync.');
}
async function runSync(){
 if(syncRunning||!syncSession)return;const session=syncSession;syncRunning=true;syncError=false;syncMessage='Sync in progress';syncRefresh();syncProgressPanel();let remoteConfirmed=false,remoteUploaded=false;
 try{
  if(navigator.onLine===false)throw Error('Offline. Conectează-te la internet și încearcă Sync din nou.');
  const result=await MindSync.synchronize({client:MindSync.githubClient(session.config,session.token),secret:session.secret,readLocal:read,confirmCreate:()=>confirmRemoteCreate(session.config),choose:chooseSyncConflicts,validateLocal:validateStateV5,progress:syncProgress});
  remoteConfirmed=true;remoteUploaded=result.uploaded;syncProgress('Se reconciliază datele locale…');const meta=await reconcileLocal(result,session);
  syncMessage='Sync complete · '+(remoteUploaded?'Remote actualizat.':'Fără commit nou.')+(meta.pending?' New local changes pending — repetă Sync.':'')+(meta.excluded?' '+meta.excluded+' schițe locale excluse.':'');syncError=false;
 }catch(e){syncError=true;syncMessage=(e?.message||'Sync a eșuat.')+(remoteConfirmed?(remoteUploaded?' Fișierul remote a fost actualizat; reconcilierea locală nu este confirmată. Repetă Sync.':' Reconcilierea locală nu este confirmată. Repetă Sync.'):' Datele locale rămân intacte.');}
 finally{syncRunning=false;closeIO();syncRefresh();if(!state.settings.discretion)notify(syncError?'Sync nefinalizat. Vezi Data.':'Sync complete'+(syncMeta?.pending?' · new local changes pending':''));}
}
async function handleSync(a){
 if(!a.startsWith('sync'))return false;if(!syncReady||syncRunning)return true;
 switch(a){
  case 'syncConfig':formConfig();break;
  case 'syncStart':if(syncSession)await runSync();else if(syncVault)unlockAndSync();else formConfig();break;
  case 'syncLock':lockSync();syncMessage='Credențiale blocate.';syncError=false;syncRefresh();break;
  case 'syncForget':if(confirm('Ștergi vault-ul local și credențialele din memorie? Observațiile și fișierul remote rămân intacte.')){try{await syncWriteKeys([[SYNC_KEYS.vault,null]]);syncVault=null;lockSync();syncMessage='Credențiale uitate. Datele nu au fost șterse.';syncError=false;syncRefresh();}catch{notify('Vault-ul nu a putut fi șters.');}}break;
  case 'syncRecovery':{try{const b=await syncReadKey(SYNC_KEYS.recovery);if(!b)throw Error();download('MindCapture-sync-recovery-'+stamp()+'.mcbak',JSON.stringify(b),'application/json');}catch{notify('Copia de recuperare nu este disponibilă.');}break;}
 }
 return true;
}
window.addEventListener('pagehide',()=>{if(!syncRunning)lockSync();});
window.addEventListener('pageshow',e=>{if(e.persisted&&!syncRunning){lockSync();if(syncReady&&state)syncRefresh();}});
