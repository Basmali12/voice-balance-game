'use strict';
globalThis.DevotionEngine=(()=>{
 const joined={بسمالله:'بسم الله',الحمدلله:'الحمد لله',سبحانالله:'سبحان الله',اللهاكبر:'الله اكبر'};
 const plain=s=>s.normalize('NFKC').replace(/\p{M}/gu,'').replace(/[ـٰ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/[^\u0621-\u064A\s]/g,' ').replace(/\s+/g,' ').trim().replace(/(^| )(بسمالله|الحمدلله|سبحانالله|اللهاكبر)(?= |$)/g,(_,space,word)=>space+joined[word]);
 const aliases={العلمين:'العالمين',ملك:'مالك',الصرط:'الصراط',صرط:'صراط',السموت:'السماوات',الرحمان:'الرحمن',ييوده:'يوده',يووده:'يوده'};
 const tokens=s=>plain(s).split(' ').filter(Boolean).map(w=>aliases[w]||w);
 const readingWords=plan=>plan.verses.flatMap(v=>v.text.split(/\s+/).filter(w=>plain(w)).map(w=>({text:w,verse:v.number,match:tokens(w)[0]})));
 const phrases=text=>Array.from(plain(text).matchAll(/(?:^| )(سبحان الله العظيم|سبحان الله وبحمده|الله اكبر|الحمد لله|سبحان الله)(?= |$)/g)).map(m=>m[1]);
 class Session {
  constructor(plan,saved=null){this.plan=plan;this.total=plan.kind==='reading'?readingWords(plan).length:plan.kind==='counter'?plan.phases.reduce((n,p)=>n+p.target,0):1;this.id=saved?.id||globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(16).slice(2);this.progress=Math.max(0,Math.min(this.total,Number.isInteger(saved?.progress)?saved.progress:0));this.complete=this.progress===this.total;this.mode=saved?.mode||'voice';this.records=new Map();}
  phase(){let before=0;for(const phase of this.plan.phases||[]){if(this.progress<before+phase.target)return{...phase,count:this.progress-before,before};before+=phase.target}return null;}
  increment(mode='manual'){if(this.complete)return false;this.mode=this.progress===0?mode:this.mode===mode?mode:'mixed';this.progress++;this.complete=this.progress===this.total;return true;}
  receive(key,text){if(this.complete)return 0;let record=this.records.get(key);if(!record){record={base:this.progress,used:new Set()};this.records.set(key,record)}const before=this.progress;
   if(this.plan.kind==='counter'){const occurrences=new Map();phrases(text).forEach(phrase=>{const ordinal=occurrences.get(phrase)||0;occurrences.set(phrase,ordinal+1);const identity=phrase+':'+ordinal;if(record.used.has(identity))return;record.used.add(identity);if(plain(this.phase()?.phrase||'')===phrase)this.increment('voice');});}
   else if(this.plan.kind==='reading'){const heard=tokens(text),target=readingWords(this.plan).map(w=>w.match);let best=0;for(let start=0;start<heard.length;start++){let n=0;while(start+n<heard.length&&record.base+n<target.length&&heard[start+n]===target[record.base+n])n++;best=Math.max(best,n);}const desired=Math.min(this.total,record.base+best);while(this.progress<desired)this.increment('voice');}
   return this.progress-before;
  }
  manual(){if(this.plan.kind!=='reading')return this.increment('manual');const words=readingWords(this.plan),verse=words[this.progress]?.verse;while(!this.complete&&words[this.progress].verse===verse)this.increment('manual');return true;}
  repeatVerse(){if(this.plan.kind!=='reading'||this.complete)return false;const words=readingWords(this.plan),verse=words[this.progress]?.verse;this.progress=words.findIndex(w=>w.verse===verse);this.records.clear();return true;}
  saved(){return{id:this.id,planId:this.plan.id,progress:this.progress,mode:this.mode};}
 }
 return {Session,plain,tokens,readingWords,phrases};
})();
if(typeof module!=='undefined')module.exports=globalThis.DevotionEngine;
