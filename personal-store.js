'use strict';
globalThis.PersonalStore=(()=>{
 const LEGACY='voice-balance-personal-v1',PREFIX='voice-balance-personal-v2:';
 const mode=m=>['voice','manual','mixed'].includes(m)?m:'voice';
 const combine=(a,b)=>a===b?a:'mixed';
 function create(storage,planIds){
  const source=storage;
  function connect(){storage=typeof source==='function'?source():source;}
  const allowed=new Set(planIds),writer=globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(16).slice(2);
  const memory=new Map(),bindings=new Map(),pending=new Set();let ok=true,accessible=true;
  const parse=text=>{try{return JSON.parse(text)}catch{return null}};
  function persist(key){
   connect();
   let value=memory.get(key);
   const previous=parse(storage.getItem(key));
   if(key.startsWith(PREFIX+'award:')&&previous?.id===value.id)value=previous;
   if(key.startsWith(PREFIX+'session:legacy:')&&previous?.id===value.id&&previous.progress>value.progress)value=previous;
   storage.setItem(key,JSON.stringify(value));memory.set(key,value);pending.delete(key);
  }
  function put(key,value){memory.set(key,value);pending.add(key);try{persist(key)}catch{ok=false}ok=accessible&&pending.size===0;}
  function flush(){if(accessible)for(const key of pending){try{persist(key)}catch{break}}ok=accessible&&pending.size===0;}
  const valid=s=>s&&typeof s.id==='string'&&s.id.length<=120&&allowed.has(s.planId)&&Number.isInteger(s.progress)&&s.progress>=0;
  function read(){
   const records=new Map();let legacy=null;
   try{connect();legacy=parse(storage.getItem(LEGACY));for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key?.startsWith(PREFIX))records.set(key,parse(storage.getItem(key)))}accessible=true;}catch{accessible=false;ok=false}
   flush();
   for(const [key,value] of memory)records.set(key,value);
   const awards=Object.create(null),entries=[];
   function take(key,value){if(key.startsWith(PREFIX+'award:')){if(value&&typeof value.id==='string'&&value.id.length<=120&&['house','garden','tree'].includes(value.symbol))awards[value.id]=value;}else if(key.startsWith(PREFIX+'session:')&&valid(value))entries.push(value);}
   for(const [key,value] of records)take(key,value);
   // Import, never erase, the previous format. Old-version tabs cannot overwrite v2 records.
   if(legacy&&typeof legacy.awards==='object'&&legacy.awards){for(const [id,a] of Object.entries(legacy.awards)){if(id.length>120||!a||!['house','garden','tree'].includes(a.symbol)||awards[id])continue;const value={...a,id};const key=PREFIX+'award:'+encodeURIComponent(id);put(key,value);awards[id]=value;}}
   if(valid(legacy?.current)){
    const s=legacy.current,key=PREFIX+'session:legacy:'+encodeURIComponent(s.id);
    const old=records.get(key),value={...s,mode:mode(s.mode),generation:0,edit:0,updated:0};
    if(!old||old.progress<value.progress){put(key,value);entries.push(value)}else entries.push(old);
   }
   const sessions=Object.create(null);
   for(const entry of entries){
    const e={...entry,generation:Number.isFinite(entry.generation)?entry.generation:0,edit:Number.isFinite(entry.edit)?entry.edit:0,updated:Number.isFinite(entry.updated)?entry.updated:0,mode:mode(entry.mode)};
    const bound=bindings.get(e.id);if(!bound||e.edit>bound.edit)bindings.set(e.id,e);
    const old=sessions[e.planId];
    if(!old||e.generation>old.generation||(e.generation===old.generation&&e.id>old.id)){sessions[e.planId]=e;continue}
    if(e.generation!==old.generation||e.id!==old.id)continue;
    if(e.edit>old.edit)sessions[e.planId]=e;
    else if(e.edit===old.edit)sessions[e.planId]={...old,progress:Math.max(old.progress,e.progress),mode:old.progress===0?e.mode:e.progress===0?old.mode:combine(old.mode,e.mode),updated:Math.max(old.updated,e.updated)};
   }
   const current=Object.values(sessions).sort((a,b)=>b.updated-a.updated||b.generation-a.generation)[0]||null;
   return{current,sessions,awards};
  }
  function saveSession(saved,intent='advance'){
   const previous=bindings.get(saved?.id),data=read();if(!valid(saved))return data;
   const latest=data.sessions[saved.planId],bound=bindings.get(saved.id);
   let generation=bound?.generation;
   if(generation===undefined)generation=(latest?.generation??-1)+1;
   if(latest&&latest.generation>generation&&latest.id!==saved.id)return data;
   const inputEdit=Number.isInteger(saved.edit)?saved.edit:(previous?.edit||0);
   if(intent!=='rewind'&&latest?.id===saved.id&&inputEdit<latest.edit)return data;
   let edit=bound?.edit||0;
   if(latest?.id===saved.id)edit=Math.max(edit,latest.edit);
   if(intent==='rewind')edit++;
   const existing=latest?.id===saved.id&&latest.edit===edit?latest:null;
   const progress=intent==='rewind'?saved.progress:Math.max(saved.progress,existing?.progress||0);
   const updated=Math.max(Date.now(),...Object.values(data.sessions).map(s=>s.updated+1));
   const savedMode=saved.progress===0&&existing?.progress>0?existing.mode:existing?.progress>0?combine(mode(saved.mode),existing.mode):mode(saved.mode);
   const value={...saved,progress,mode:savedMode,generation,edit,updated};
   const key=PREFIX+'session:'+writer+':'+encodeURIComponent(saved.planId),own=memory.get(key);
   if(intent!=='select'&&own&&['id','progress','mode','generation','edit'].every(k=>own[k]===value[k]))return data;
   put(key,value);bindings.set(saved.id,value);return read();
  }
  function addAward(id,award){const data=read();if(!data.awards[id])put(PREFIX+'award:'+encodeURIComponent(id),{...award,id});return read()}
  return{read,saveSession,addAward,get ok(){return ok},isStorageKey:key=>key===LEGACY||key?.startsWith(PREFIX)};
 }
 return{create,PREFIX,LEGACY};
})();
if(typeof module!=='undefined')module.exports=globalThis.PersonalStore;
