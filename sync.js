/* MindCapture 5.1: on-demand encrypted transport. Pure protocol + vault helpers. */
(function(root){
'use strict';
const T=root.MindTransfer||(typeof require==='function'?require('./transfer.js'):null);
const DEFAULT_CONNECTION=Object.freeze({owner:'alexandrumoonshiner',repo:'MindCapture-Data',branch:'main',path:'mindcapture-data.mcbak'});
const FIELDS=['events','reflections','consultations'], E=new TextEncoder(), D=new TextDecoder('utf-8',{fatal:true});
const EMPTY=()=>({events:[],reflections:[],consultations:[]}), obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const err=(code,message)=>Object.assign(new Error(message),{code});
const fail=(code,message)=>{throw err(code,message);};
const lockError=()=>err('cancelled','Sync anulat. Datele locale nu au fost modificate.');
const sha256=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',E.encode(v))),x=>x.toString(16).padStart(2,'0')).join('');
const b64=a=>{let s='';for(let i=0;i<a.length;i+=16000)s+=String.fromCharCode(...a.subarray(i,i+16000));return btoa(s);};
const unb64=(s,max)=>{if(typeof s!=='string'||s.length>Math.ceil(max/3)*4+4||s.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))fail('format','Codificare Base64 invalidă.');let a;try{a=Uint8Array.from(atob(s),x=>x.charCodeAt(0));}catch{fail('format','Codificare Base64 invalidă.');}if(a.length>max||b64(a)!==s)fail('format','Codificare Base64 invalidă.');return a;};
function connection(c){
 if(!obj(c))fail('config','Configurație Sync invalidă.');
 const x={owner:String(c.owner||'').trim(),repo:String(c.repo||'').trim(),branch:String(c.branch||'').trim(),path:String(c.path||'').trim()};
 if(!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(x.owner)||!/^[A-Za-z0-9_.-]{1,100}$/.test(x.repo)||['.','..','mindcapture','mindfocus','mindfocus-data'].includes(x.repo.toLowerCase()))fail('config','Owner sau repository invalid. Folosește un repository privat separat, MindCapture-Data.');
 if(!x.branch||x.branch.length>200||/[\x00-\x20~^:?*\[\]\\]/.test(x.branch)||x.branch.includes('..')||x.branch.includes('@{')||x.branch.startsWith('/')||x.branch.endsWith('/')||x.branch.endsWith('.')||x.branch.split('/').some(s=>!s||s.startsWith('.')||s.endsWith('.lock')))fail('config','Branch invalid.');
 if(x.path.length>200||!/[.](?:mcbak|json)$/i.test(x.path)||x.path.split('/').some(s=>!s||s==='.'||s==='..'||/^\.git(?:hub)?$/i.test(s)||/[\x00-\x1f\\]/.test(s)))fail('config','Calea criptată trebuie să fie un fișier .mcbak sau .json, în afara directoarelor Git.');
 return x;
}
function credentials(c,token,secret){const config=connection(c);if(typeof token!=='string'||!token.trim()||token.trim().length>1024||/\s/.test(token.trim()))fail('config','Introdu tokenul GitHub valid.');if(typeof secret!=='string'||secret.length<12)fail('config','Fraza secretă trebuie să aibă minimum 12 caractere.');return {config,token:token.trim(),secret};}
const TARGET=c=>T.canonical(connection(c));
const VAULT='mindcapture-sync-vault-v1', VITER=600000;
async function vaultKey(secret,salt,usage){const b=await crypto.subtle.importKey('raw',E.encode(secret),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:VITER},b,{name:'AES-GCM',length:256},false,[usage]);}
const vaultAAD=(s,i)=>E.encode(VAULT+'|PBKDF2-SHA256|'+VITER+'|AES-256-GCM|'+s+'|'+i);
async function sealVault(c,token,secret){const v=credentials(c,token,secret),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),s=b64(salt),i=b64(iv);const key=await vaultKey(secret,salt,'encrypt');const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:vaultAAD(s,i),tagLength:128},key,E.encode(JSON.stringify({config:v.config,token:v.token})));return {format:VAULT,kdf:'PBKDF2-SHA256',iterations:VITER,cipher:'AES-256-GCM',salt:s,iv:i,ciphertext:b64(new Uint8Array(ct))};}
async function openVault(v,secret){try{if(!obj(v)||v.format!==VAULT||v.kdf!=='PBKDF2-SHA256'||v.iterations!==VITER||v.cipher!=='AES-256-GCM'||Object.keys(v).length!==7||typeof secret!=='string'||secret.length<12)throw Error();const salt=unb64(v.salt,16),iv=unb64(v.iv,12),ct=unb64(v.ciphertext,8192);if(salt.length!==16||iv.length!==12||ct.length<16)throw Error();const key=await vaultKey(secret,salt,'decrypt'),plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:vaultAAD(v.salt,v.iv),tagLength:128},key,ct),x=JSON.parse(D.decode(plain));return credentials(x.config,x.token,secret);}catch{fail('vault','Vault-ul nu a putut fi deblocat. Verifică fraza secretă sau integritatea vault-ului.');}}
function githubClient(config,token,fetcher=globalThis.fetch){
 const c=connection(config);if(typeof token!=='string'||!token.trim()||/\s/.test(token.trim()))fail('config','Token GitHub invalid.');
 const base='https://api.github.com/repos/'+encodeURIComponent(c.owner)+'/'+encodeURIComponent(c.repo),url=base+'/contents/'+c.path.split('/').map(encodeURIComponent).join('/');
 const h={Accept:'application/vnd.github+json',Authorization:'Bearer '+token.trim(),'X-GitHub-Api-Version':'2022-11-28'};
 async function request(target,opts={}){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),35000);try{return await fetcher(target,{...opts,headers:{...h,...opts.headers},cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',credentials:'omit',signal:controller.signal});}catch{fail('network','GitHub nu este accesibil. Verifică internetul și încearcă Sync din nou.');}finally{clearTimeout(timer);}}
 function status(res,where){if(res.status===401)fail('auth','GitHub: token invalid sau expirat (401).');if(res.status===403||res.status===429)fail('permission','GitHub: acces refuzat sau limită API ('+res.status+'). Verifică permisiunile tokenului și încearcă mai târziu.');if(res.status===404)fail('missing',where+' nu este accesibil (404). Verifică owner, repository, branch și accesul tokenului.');fail('http','GitHub: operațiunea '+where+' a eșuat ('+res.status+').');}
 async function json(res){try{return await res.json();}catch{fail('response','Răspuns GitHub invalid. Repetă Sync pentru reconciliere.');}}
 async function verify(){const res=await request(base);if(!res.ok)status(res,'Repository-ul');const r=await json(res);if(r.private!==true)fail('public','Sincronizarea este blocată: repository-ul nu este privat.');if(r.archived===true||r.disabled===true)fail('permission','Repository-ul privat este arhivat sau dezactivat.');}
 async function get(){const res=await request(url+'?ref='+encodeURIComponent(c.branch));if(res.status===404){const b=await request(base+'/branches/'+encodeURIComponent(c.branch));if(!b.ok)status(b,'Branch-ul');await json(b);return null;}if(!res.ok)status(res,'Fișierul');const x=await json(res);if(!obj(x)||x.type!=='file'||typeof x.sha!=='string'||!/^[a-f0-9]{40,64}$/i.test(x.sha)||x.path!==c.path)fail('format','Calea remote nu desemnează fișierul de date așteptat.');if(Number(x.size)>T.MAX_FILE)fail('size','Fișierul remote depășește 50 MB.');let v=x;if(v.encoding!=='base64'||typeof v.content!=='string'){const b=await request(base+'/git/blobs/'+encodeURIComponent(x.sha));if(!b.ok)status(b,'Blob-ul');v=await json(b);if(v.sha!==x.sha||v.encoding!=='base64'||typeof v.content!=='string')fail('response','Blob remote invalid.');}let envelope;try{envelope=JSON.parse(D.decode(unb64(v.content.replace(/\s/g,''),T.MAX_FILE)));}catch{fail('format','Fișierul remote nu este un envelope JSON criptat valid.');}return {sha:x.sha,envelope};}
 async function put(envelope,sha){await verify();const bytes=E.encode(JSON.stringify(envelope));if(bytes.length>T.MAX_FILE)fail('size','Datele criptate depășesc limita de 50 MB.');const body=JSON.stringify({message:'MindCapture sync',content:b64(bytes),branch:c.branch,...(sha?{sha}:{})});let res;try{res=await request(url,{method:'PUT',headers:{'Content-Type':'application/json'},body});}catch(e){if(e.code==='network')fail('uncertain','Scrierea remote nu a putut fi confirmată. Repetă Sync pentru reconciliere.');throw e;}if(res.status===409||res.status===422)return {conflict:true,status:res.status};if(!res.ok)status(res,'de scriere');const x=await json(res);if(!x?.content||typeof x.content.sha!=='string'||!/^[a-f0-9]{40,64}$/i.test(x.content.sha))fail('response','Scrierea remote nu a putut fi confirmată. Repetă Sync pentru reconciliere.');return {ok:true,sha:x.content.sha};}
 return {verify,get,put};
}
// The optional authenticated extension stays outside records, and does not change the transfer schema.
// v5.0/MindMerge accepts unknown payload metadata; ordinary manual exports do not include it.
const RULE_VERSION=1, hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function rules(raw){
 if(raw===undefined)return [];
 if(!obj(raw)||raw.version!==RULE_VERSION||!Array.isArray(raw.items)||raw.items.length>10000)fail('format','Decizii Sync incompatibile.');
 const out=[],seen=new Set();
 for(const r of raw.items){if(!obj(r)||!FIELDS.includes(r.kind)||typeof r.id!=='string'||!r.id||r.id.length>512||!Array.isArray(r.variants)||r.variants.length<2||r.variants.length>100||!r.variants.every(hex)||new Set(r.variants).size!==r.variants.length||!hex(r.winner)||!r.variants.includes(r.winner))fail('format','Decizie Sync invalidă.');const clean={kind:r.kind,id:r.id,variants:[...r.variants].sort(),winner:r.winner},k=T.canonical(clean);if(!seen.has(k)){seen.add(k);out.push(clean);}}
 return out.sort((a,b)=>{const x=T.canonical(a),y=T.canonical(b);return x<y?-1:x>y?1:0;});
}
function canonicalRecords(r){T.validateRecords(r);return T.canonical(Object.fromEntries(FIELDS.map(k=>[k,[...r[k]].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)])));}
function checkDrafts(s,r){const ids=new Set(r.events.map(e=>e.id));if(s.events.some(e=>!e.closed&&ids.has(e.id)))fail('draft','O schiță locală are același ID cu o înregistrare închisă remote. Închide sau rezolvă schița în Capture/History înainte de Sync.');}
function applyRecords(s,r){T.validateRecords(r);checkDrafts(s,r);const drafts=s.events.filter(e=>!e.closed),ids=new Set(drafts.map(e=>e.id)),n=T.clone(s);n.events=[...r.events,...drafts];n.reflections=[...r.reflections,...s.reflections.filter(x=>ids.has(x.record_id))];n.consultations=[...r.consultations,...s.consultations.filter(x=>ids.has(x.record_id))];T.validateRecords(n,{allowOpen:true});return n;}
async function mergeRecords(local,remote,remoteRules,choose,cache=new Map()){
 const plan=T.plan([{records:local,source:'Local'},{records:remote,source:'Remote'}]),selected=new Map(),unresolved=[],current=rules({version:1,items:remoteRules||[]});
 const match=(r,c)=>r.kind===c.kind&&r.id===c.id&&c.hashes.every(h=>r.variants.includes(h))&&c.hashes.includes(r.winner);
 for(const c of plan.conflicts){const hashes=await Promise.all(c.variants.map(v=>sha256(v.signature)));const detail={...c,hashes,signature:T.canonical([c.kind,c.id,[...hashes].sort()])},matches=current.filter(r=>match(r,detail)),winners=new Set(matches.map(r=>r.winner));if(winners.size===1){selected.set(c.key,hashes.indexOf([...winners][0]));continue;}const remembered=cache.get(detail.signature);if(remembered&&hashes.includes(remembered)){selected.set(c.key,hashes.indexOf(remembered));for(let j=current.length-1;j>=0;j--)if(match(current[j],detail))current.splice(j,1);current.push({kind:c.kind,id:c.id,variants:[...hashes].sort(),winner:remembered});continue;}unresolved.push(detail);}
 if(unresolved.length){const picks=await choose(unresolved);if(!picks)throw lockError();for(const c of unresolved){const i=picks.get(c.key);if(!Number.isInteger(i)||!c.hashes[i])fail('conflict','Alege o variantă pentru fiecare conflict.');selected.set(c.key,i);const winner=c.hashes[i];cache.set(c.signature,winner);for(let j=current.length-1;j>=0;j--)if(match(current[j],c))current.splice(j,1);current.push({kind:c.kind,id:c.id,variants:[...c.hashes].sort(),winner});}}
 return {records:T.resolve(plan,selected),rules:rules({version:1,items:current}),conflicts:plan.conflicts.length,duplicates:plan.duplicates};
}
async function synchronize({client,secret,readLocal,confirmCreate=async()=>false,choose=async()=>null,validateLocal=()=>{},progress=()=>{},retries=4}){
 if(typeof secret!=='string'||secret.length<12)fail('config','Fraza secretă trebuie să aibă minimum 12 caractere.');
 await client.verify();let allowed=false;const cache=new Map();
 for(let i=0;i<Math.min(4,retries);i++){
  progress('Se citește repository-ul privat…'+(i?' Tentativa '+(i+1)+'/4.':''));
  const r=await client.get();if(!r&&!allowed){allowed=await confirmCreate();if(!allowed)throw lockError();}
  let remote=EMPTY(),remoteRules=[];
  if(r){progress('Se decriptează și verifică datele…');const p=await T.open(r.envelope,secret);if(p.scope!=='records')fail('format','Fișierul remote trebuie să conțină records, nu backupul unui dispozitiv.');remote=p.records;remoteRules=rules(p.syncResolution);}
  const s=await readLocal();checkDrafts(s,remote);const local=T.project(s);T.validateRecords(local);
  progress('Se reunesc observațiile…');const m=await mergeRecords(local,remote,remoteRules,choose,cache);const next=applyRecords(s,m.records);validateLocal(next);
  const same=r&&canonicalRecords(m.records)===canonicalRecords(remote)&&T.canonical(m.rules)===T.canonical(remoteRules);
  if(same)return {...m,uploaded:false,sha:r.sha,deviceId:s.deviceId};
  const p=T.payload(m.records,'MindCapture',s.deviceId);if(m.rules.length)p.syncResolution={version:1,items:m.rules};progress('Se criptează și salvează în GitHub…');const sealed=await T.seal(p,secret),put=await client.put(sealed,r?.sha);
  if(put.ok)return {...m,uploaded:true,sha:put.sha,deviceId:s.deviceId};if(!put.conflict)fail('response','Scrierea remote nu a putut fi confirmată.');
 }
 fail('retry','GitHub a refuzat scrierea (409/422) după 4 tentative. Verifică concurența, branch-ul și drepturile de scriere, apoi repetă Sync. Datele locale nu au fost modificate.');
}
async function reconcile(s,result){checkDrafts(s,result.records);const m=await mergeRecords(T.project(s),result.records,result.rules,async()=>{fail('pending','Au apărut conflicte locale noi în timpul Sync. Repetă Sync pentru rezolvarea lor.');});const next=applyRecords(s,m.records);return {next,pending:canonicalRecords(m.records)!==canonicalRecords(result.records)};}
const api={DEFAULT_CONNECTION,connection,credentials,TARGET,sealVault,openVault,githubClient,canonicalRecords,sha256,mergeRecords,applyRecords,checkDrafts,rules,synchronize,reconcile,EMPTY};
root.MindSync=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
