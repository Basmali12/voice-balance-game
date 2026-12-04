 'use strict';
const $=id=>document.getElementById(id),canvas=$('scene'),ctx=canvas.getContext('2d');
const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
const exclusiveRecognition=/Android/i.test(navigator.userAgent||'')||(/Linux.*arm/i.test(navigator.platform||'')&&(navigator.maxTouchPoints||0)>0);
let state='idle',demo=false,balance=1,progress=0,elapsed=0,clock=0,last=0,fallTime=0,recognizer=null,session=0,restarting=null,lastBoost=-10,cueUntil=0;
let stepLeft=0,speed=0,lastPhrase=-100,dangerTime=0,walkPhase=0,audio=null,baseline=0,calibration=[],noise=.003,lastVoiced=-100,levels=[],peak=0,lastPhraseSample=-100;
const BUILD='إصدار 21';
let voiceOwner=null,recognitionEpoch=0,speechReady=false,listenSince=0;
const record=()=>{};let acceptedTotal=0,lastAccepted='';
const PATH_LENGTH=1.2;
const SILENT_SPEED=.008,DANGER_SECONDS=2;
let flight=null,helpReadyAt=0,voiceSpanStart=-100,voiceSegment=0,usedHelpSegment=-1;
const normalize=s=>s.normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/[^\u0621-\u064A\s]/g,' ').replace(/\s+/g,' ').trim().replace(/(^| )(?:ياالله|يالله)(?= |$)/g,'$1يا الله').replace(/(^| )ياعلي(?= |$)/g,'$1يا علي');
const commandText=s=>normalize(s).replace(/(^| )يا\s*ام\s*البني+ن(?= |$)/g,'$1يا ام البنين').replace(/(^| )يا\s*فاطم[ةه]\s*الزهراء(?= |$)/g,'$1يا فاطمة الزهراء');
const gameCommands=s=>Array.from(commandText(s).matchAll(/(?:^| )(يا الله اكبر|يا علي مدد|يا ام البنين|يا فاطمة الزهراء|الله اكبر|يا علي|يا الله|يا رسول الله)(?= |$)/g)).filter(m=>!['يا الله اكبر','يا علي مدد'].includes(m[1])).map(m=>({text:m[1],kind:['يا ام البنين','يا فاطمة الزهراء'].includes(m[1])?'help':'walk'}));
const phraseCount=s=>gameCommands(s).filter(c=>c.kind==='walk').length;
const matches=s=>phraseCount(s)>0;
const helpWords=s=>Array.from(normalize(s).replace(/يا{2,}/g,'يا').replace(/علي{2,}/g,'علي').replace(/الله{2,}/g,'الله').matchAll(/(?:^| )(يا الله اكبر|يا علي مدد|يا علي|يا الله)(?= |$)/g)).some(m=>m[1]==='يا علي'||m[1]==='يا الله');
function canHearStretch(){return clock-lastVoiced<.8&&lastVoiced-voiceSpanStart>=1.25&&voiceSegment!==usedHelpSegment;}
function summonHelp(){if(state!=='playing'||clock<helpReadyAt||progress>=.99)return false;flight={time:0,from:progress,to:Math.min(.99,progress+.12)};state='helping';stepLeft=0;usedHelpSegment=voiceSegment;$('cue').textContent='مساعدة ملائكية خيالية · رفع وحمل ونزول';cueUntil=clock+4.5;buttons();update();return true;}
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
function flightPose(){if(!flight)return {lift:0,arrival:0,exit:0};const t=flight.time;return {lift:80*smooth((t-.65)/.8)*(1-smooth((t-3.25)/.8)),arrival:smooth(t/.65),exit:smooth((t-4.05)/.45)};}
function tickFlight(dt){if(state!=='helping')return;flight.time+=dt;progress=flight.from+(flight.to-flight.from)*smooth((flight.time-1.45)/1.8);if(flight.time>=4.5){progress=flight.to;flight=null;state='playing';balance=1;dangerTime=0;stepLeft=0;lastPhrase=-100;helpReadyAt=clock+8;$('cue').textContent='رجعت للحبل · كمّل بالعبارات';cueUntil=clock+1.6;buttons();}update();}
function mic(text,live=false){$('micStatus').textContent=text;$('dot').classList.toggle('live',live)}
function releaseAudio(resource){if(!resource||resource.closed)return;resource.closed=true;resource.stream?.getTracks().forEach(t=>t.stop());try{Promise.resolve(resource.context?.close()).catch(()=>{})}catch{}}
function closeAudio(){const resource=audio;audio=null;releaseAudio(resource)}
function stopSpeech(){speechReady=false;session++;clearTimeout(restarting);if(recognizer){recognizer.onend=null;recognizer.abort();recognizer=null}closeAudio();$('dot').classList.remove('live')}
function show(title,description,startText='ابدأ بالصوت'){$('title').textContent=title;$('description').textContent=description;$('start').textContent=startText;$('overlay').hidden=false}
function buttons(){for(const id of ['slow','fast','boost','help'])$(id).disabled=!demo||!['playing','lost'].includes(state)}
function newRound(){voiceOwner=null;record('new-round');flight=null;helpReadyAt=0;usedHelpSegment=voiceSegment;state='playing';balance=1;progress=0;elapsed=0;fallTime=0;stepLeft=0;speed=0;dangerTime=0;lastPhrase=-100;lastBoost=-10;cueUntil=0;$('overlay').hidden=true;$('cue').textContent='';buttons();update()}
function reset(){stopSpeech();newRound();state='idle';baseline=0;calibration=[];levels=[];lastVoiced=-100;$('overlay').hidden=false;$('heard').textContent='العبارة تحرّكك؛ الإيقاع يحدد السرعة، وارتفاع نسبي مريح ينقذك.';buttons();update()}
function update(){const assist=$('sceneAssist');assist.hidden=!exclusiveRecognition;assist.disabled=state!=='playing'||clock<helpReadyAt;assist.textContent=state==='helping'?'الملاك يحمل الشخصية':clock<helpReadyAt?'انتظر '+Math.ceil(helpReadyAt-clock)+' ث':'مساعدة الملاك';const pct=Math.round(progress*100);$('progress').style.width=pct+'%';$('percent').textContent=pct+'٪';$('balanceFill').style.width=Math.max(0,balance*100)+'%';$('balanceFill').style.background=balance<.34?'#f07968':'#81c8bf';$('balanceText').textContent=state==='idle'?'جاهز':Math.max(0,Math.round(balance*100))+'٪';$('helpStatus').textContent=state==='helping'?'المساعدة بالطريق':clock<helpReadyAt?'المساعدة ترتاح · '+Math.ceil(helpReadyAt-clock)+' ث':'مساعدة متاحة · مدّ يا علي أو يا الله';$('pace').textContent=state==='helping'?'تحليق · إنزال لطيف':state==='playing'?(balance<.34?'خطر · على رجل واحدة':stepLeft>0?(speed>.055?'مشي سريع':'مشي هادئ'):'مشي بطيء جدًا · السكوت يخلّ بالتوازن'):'توقف';}
function run(){window.stopDevotionVoice?.();newRound();$('mode').textContent=demo?'تجربة يدوية · محاكاة الصوت':'تحكم بالصوت';if(demo)mic('وضع تجربة · المايك مطفأ')}
function phrase({interval=null,loud=false,fresh=true,text='عبارة يدوية'}={}){
 if(!fresh){record('rejected',{reason:'explicit-stale',text});return false;}
 if(state==='lost')newRound();if(state!=='playing'){record('ignored',{reason:state,text});return false;}
 const gap=interval??clock-lastPhrase;lastPhrase=clock;const strong=gap<=1.2&&(loud||exclusiveRecognition),wasDanger=balance<.34;
 balance=strong?.98:Math.min(1,Math.max(wasDanger?.48:0,balance+.36));dangerTime=0;
 if(strong)lastBoost=elapsed;
 speed=gap<1.2?.105:.038;stepLeft=Math.min(1.5,stepLeft+.5);acceptedTotal++;lastAccepted=text;
 $('accepted').textContent='آخر عبارة مقبولة: «'+text+'» · '+(strong?'إنقاذ قوي':wasDanger?'خطوة وتوازن أفضل':gap<1.2?'خطوة سريعة وتوازن أفضل':'خطوة وتوازن أفضل');
 $('cue').textContent=strong?'إنقاذ قوي · رجع التوازن':'تم قبول العبارة · خطوة وتوازن أفضل';cueUntil=clock+1.1;
 record('accepted',{text,strong,gap:+gap.toFixed(2)});update();return true;
}

function sampleAudio(){if(!audio?.analyser||!audio?.data)return;audio.analyser.getFloatTimeDomainData(audio.data);let sum=0;for(const n of audio.data)sum+=n*n;const rms=Math.sqrt(sum/audio.data.length);if(rms>Math.max(.007,noise*2.5)){if(clock-lastVoiced>.16){voiceSpanStart=clock;voiceSegment++;}lastVoiced=clock;levels.push({time:clock,rms});}else noise=noise*.995+rms*.005;levels=levels.filter(s=>clock-s.time<2);peak=rms;$('volumeFill').style.width=Math.min(100,rms/Math.max(.025,baseline*1.7)*100)+'%';}
function phraseVolume(){const recent=levels.filter(s=>s.time>Math.max(lastPhraseSample,clock-1.1));lastPhraseSample=clock;const rms=recent.length?Math.max(...recent.map(s=>s.rms)):0;if(calibration.length<2&&rms>.007){calibration.push(rms);baseline=calibration.reduce((a,b)=>a+b,0)/calibration.length;}const loud=calibration.length>=2&&rms>baseline*1.28;$('volumeText').textContent=calibration.length<2?'قل العبارة مرتين بهدوء للمعايرة':loud?'أعلى نسبيًا · مريح':'الصوت المعتاد · تمت المعايرة';return loud;}
function audioFailure(message){stopSpeech();state='paused';stepLeft=0;buttons();mic(message);show('الصوت متوقف',message+' تقدر تعيد المحاولة أو تختار وضع التجربة.','حاول تشغيل المايك')}
async function beginVoice(){if(state==='waiting')return;window.stopDevotionVoice?.();reset();demo=false;if(!Speech){audioFailure('هذا المتصفح لا يدعم التعرّف على الكلام بالعربية. جرّب Chrome أو وضع التجربة.');return}state='waiting';mic('بانتظار إذن المايك…');$('title').textContent='اسمح باستخدام المايك';$('description').textContent='قل العبارة مرتين بهدوء لمعايرة صوتك. إذا تسكت، تمشي ببطء وتفقد توازنها وتسقط خلال نحو ٥ ثوانٍ.';const id=session;
 if(!exclusiveRecognition){let acquired=null;try{const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:false}});acquired={stream,context:null,analyser:null,data:null,closed:false};if(id!==session){releaseAudio(acquired);return}audio=acquired;acquired.context=new (window.AudioContext||window.webkitAudioContext)();await acquired.context.resume();if(id!==session){releaseAudio(acquired);if(audio===acquired)audio=null;return}const analyser=acquired.context.createAnalyser();analyser.fftSize=1024;acquired.context.createMediaStreamSource(stream).connect(analyser);acquired.analyser=analyser;acquired.data=new Float32Array(analyser.fftSize);
 }catch{releaseAudio(acquired);if(audio===acquired)audio=null;if(id===session)audioFailure('تعذّر الوصول للمايك. جرّب زر تجربة المايك بالأعلى لفحص الإذن والجهاز.');return}}
 const r=new Speech();recognizer=r;r.lang='ar-SA';r.continuous=true;r.interimResults=true;r.maxAlternatives=1;bindRecognition(r,id);
 try{r.start()}catch{audioFailure('تعذّر بدء التعرّف الصوتي بهذا المتصفح.')}}
function bindRecognition(r,id){let counts=new Map(),commandCounts=new Map(),helpIndices=new Set(),epoch=0,awaitingFreshSpeech=false; r.onstart=()=>{if(id!==session)return;counts=new Map();commandCounts=new Map();helpIndices=new Set();awaitingFreshSpeech=epoch!==0;epoch=++recognitionEpoch;record('listening-start');speechReady=true;listenSince=clock;mic('أستمع… قل أي عبارة من الأربع',true);if(state==='waiting'){$('overlay').hidden=true;$('cue').textContent='أستمع… قل إحدى العبارات لبدء الجولة';cueUntil=clock+8;}};
 r.onspeechstart=()=>{if(id===session)awaitingFreshSpeech=false;};
 r.onresult=e=>{
  if(id!==session){record('ignored',{reason:'old-session'});return;}
  for(let i=e.resultIndex;i<e.results.length;i++){
   const result=e.results[i];if(!result)continue;const transcript=result[0]?.transcript||'';
   if(awaitingFreshSpeech){record('ignored',{reason:'restart-awaiting-fresh-speech',index:i});continue;}
   const commands=gameCommands(transcript),n=commands.filter(c=>c.kind==='walk').length,helpers=commands.filter(c=>c.kind==='help').length,previous=counts.get(i)||0,previousHelpers=commandCounts.get(i)||0;
   $('heard').textContent=transcript?(result.isFinal?'سمعت: ':'جارٍ التعرّف: ')+transcript:'بانتظار العبارة التالية…';
   record('recognition',{index:i,final:result.isFinal,text:transcript,count:n,previous,helpers});
   counts.set(i,Math.max(previous,n));commandCounts.set(i,Math.max(previousHelpers,helpers));
   if(state==='waiting'&&(n>previous||helpers>previousHelpers||(!helpers&&helpWords(transcript)))){const firstStretch=canHearStretch();run();if(firstStretch)usedHelpSegment=-1;}
   if(!['playing','lost','falling','helping'].includes(state))continue;
   // Legacy measured stretch remains available where capture can coexist; distinct commands need no RMS.
   const key=epoch+':'+i,sameCall=!voiceOwner||voiceOwner.segment!==voiceSegment||voiceOwner.key===key;
   if((n>0||helpWords(transcript))&&sameCall)voiceOwner={segment:voiceSegment,key};
   const isolatedCall=!helpers&&sameCall&&helpWords(transcript)&&n<=1&&normalize(transcript).split('يا ').length<=2;
   if(!helpIndices.has(i)&&isolatedCall&&canHearStretch()&&summonHelp()){helpIndices.add(i);record('help',{text:transcript});continue;}
   let walkOrdinal=0,helpOrdinal=0;
   for(const command of commands){
    if(command.kind==='help'){
     if(helpOrdinal++<previousHelpers)continue;
     if(state==='lost')newRound();
     const accepted=summonHelp();record('help-command',{text:command.text,accepted,reason:accepted?'accepted':state==='helping'?'in-flight':'cooldown-or-state'});
    }else{
     if(walkOrdinal++<previous)continue;
     if(!['playing','lost'].includes(state))continue;
     // A batch has no per-utterance timing. Grant its steps without inventing a fast rhythm.
     const loud=phraseVolume();phrase({loud,interval:n-previous>1?Infinity:null,text:command.text});
    }
   }
  }
 };

 r.onerror=e=>{if(id!==session)return;record('recognition-error',{reason:e.error});if(e.error==='no-speech'){mic('أستمع · السكوت يزيد خطر السقوط',true);return}const errors={'not-allowed':'لم يُسمح بالمايك. افتح إعدادات الموقع بجانب العنوان ← الأذونات ← الميكروفون ← سماح، أو افحص زر تجربة المايك.','service-not-allowed':'خدمة التعرّف الصوتي غير مسموحة بهذا المتصفح.','audio-capture':'ما لكيت مايك متاح.','network':'تعذّر الاتصال بخدمة التعرّف. تأكد من الإنترنت.','language-not-supported':'خدمة المتصفح ما تدعم العربية المختارة.'};audioFailure(errors[e.error]||'تعذّر تشغيل التعرّف الصوتي: '+e.error)};
 r.onend=()=>{if(id!==session)return;speechReady=false;record('listening-end');if(!['playing','waiting','falling','lost','helping'].includes(state))return;mic('إعادة توصيل الاستماع…');restarting=setTimeout(()=>{if(id!==session)return;try{r.start()}catch{audioFailure('تعذّرت إعادة تشغيل الاستماع.')}},250)};
}
$('sceneAssist').onclick=()=>{if(exclusiveRecognition)summonHelp()};$('start').onclick=beginVoice;$('demo').onclick=()=>{reset();demo=true;run()};$('slow').onclick=()=>{if(demo)phrase({interval:2.2})};$('fast').onclick=()=>{if(demo)phrase({interval:.55})};$('boost').onclick=()=>{if(demo)phrase({interval:.55,loud:true})};$('help').onclick=()=>{if(demo)summonHelp()};$('retry').onclick=()=>{if(['playing','lost','helping'].includes(state)){newRound();return}reset();mic('المايك غير مفعّل');$('mode').textContent='بانتظار البداية';show('مستعد لعبور جديد؟','اختَر الصوت أو وضع التجربة وابدأ من البداية.')};
let demoHold=null,demoHeld=false;
canvas.addEventListener('pointerdown',()=>{if(!demo||!['playing','lost'].includes(state))return;demoHeld=false;demoHold=setTimeout(()=>{demoHeld=true;summonHelp()},1300)});
for(const event of ['pointerup','pointercancel','pointerleave'])canvas.addEventListener(event,()=>{clearTimeout(demoHold);if(event==='pointerup'&&demo&&!demoHeld)phrase({text:'تجربة يدوية'});demoHeld=false});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&['playing','waiting','falling','lost','helping'].includes(state)){stopSpeech();state='paused';stepLeft=0;buttons();mic('الجولة متوقفة');show('وقفنا الجولة','رجعت؟ ابدأ جولة جديدة بالصوت أو بوضع التجربة.')}});
function finish(win){record(win?'won':'fall');state=win?'won':'falling';stepLeft=0;buttons();if(win){stopSpeech();mic('انتهت الجولة');show('وصلت بأمان!','أكملت العبور بصوتك وخطواتك.','العب من جديد بالصوت')}}
function pose(){const danger=state==='playing'&&balance<.34,active=state==='playing';return {danger,moving:active&&!danger,tilt:danger?.5+Math.sin(clock*7)*.065:active?(1-balance)*.38+Math.sin(walkPhase)*(.03+(1-balance)*.05):0};}
let reflectedState=null;
window.pauseGame=()=>{if(['playing','waiting','falling','helping','lost'].includes(state)){stopSpeech();state='paused';stepLeft=0;show('الجولة متوقفة','ابدأ محاولة جديدة عندما ترجع للعبة.');update();}};
window.gameStatus=()=>({active:['playing','helping','falling','waiting'].includes(state),state});
function reflectState(){if(reflectedState===state)return;reflectedState=state;document.body?.classList.toggle('is-playing',['playing','helping','falling'].includes(state));window.dispatchEvent?.(new Event('game-statechange'));}
function path(points,color,width){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke()}
function render(dt){clock+=dt;sampleAudio();tickFlight(dt);if(state==='waiting'&&speechReady&&clock-listenSince>8){$('description').textContent='المايك بدأ، لكن لم تصل عبارة مقبولة من خدمة التعرّف بعد. الجولة لم تبدأ ولن تسقط أثناء هذا الانتظار. جرّب إعادة الاستماع.';}if(state==='playing'&&(demo||speechReady)){elapsed+=dt;const danger=balance<.34;if(danger){stepLeft=0;dangerTime+=dt;balance=Math.max(0,.33*(1-dangerTime/DANGER_SECONDS));progress=Math.min(1,progress+dt*SILENT_SPEED*.4/PATH_LENGTH);if(dangerTime>=DANGER_SECONDS)finish(false);}else{const commanded=stepLeft>0,duration=commanded?Math.min(dt,stepLeft):0;progress=Math.min(1,progress+(duration*speed+(dt-duration)*SILENT_SPEED)/PATH_LENGTH);balance=Math.max(0,balance-duration*.14-(dt-duration)*.22);walkPhase+=duration*(speed>.055?17:7)+(dt-duration)*2.5;stepLeft=Math.max(0,stepLeft-dt);}if(progress>=1&&state==='playing')finish(true);update()}if(state==='falling'){fallTime+=dt;if(fallTime>1.1){state='lost';buttons();show('سقطت الشخصية… محاولة جديدة؟',demo?'اضغط عبارة هادئة أو سريعة لتبدأ من جديد.':'قل أي عبارة مقبولة مرة جديدة لتبدأ، أو اضغط إعادة.','ابدأ بالصوت من جديد')}}if(state==='waiting'&&speechReady)$('cue').textContent=clock-listenSince>8?'أنت داخل اللعبة · بانتظار العبارة. ↻ لإعادة الاستماع':'أستمع… قل الله أكبر أو يا علي أو يا الله أو يا رسول الله';else if(clock>cueUntil)$('cue').textContent=state==='playing'&&balance<.34?(exclusiveRecognition?'مائلة لليمين! كرّر العبارة بسرعة':'مائلة لليمين! كرّر بسرعة وبصوت أعلى شوي'):'';
 reflectState();
 const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,2);if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const sky=ctx.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#111b31');sky.addColorStop(.65,'#303348');sky.addColorStop(1,'#633d3d');ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
 ctx.fillStyle='#f4dbad';ctx.shadowColor='#e1c28c';ctx.shadowBlur=35;ctx.beginPath();ctx.arc(w*.77,h*.24,26,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
 for(let layer=0;layer<3;layer++){ctx.fillStyle=['#202a40','#20283a','#1b2331'][layer];ctx.beginPath();ctx.moveTo(0,h);for(let i=0;i<=14;i++){const x=i*w/14,y=h*(.44+layer*.12)-Math.sin(i*2.7+layer)*h*.12;ctx.lineTo(x,y)}ctx.lineTo(w,h);ctx.fill()}
 // Orange fissures and layered flames on both banks of the narrow rope.
 const glow=ctx.createRadialGradient(w*.5,h,5,w*.5,h,w*.65);glow.addColorStop(0,'#f65e193f');glow.addColorStop(1,'#ef601000');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
 for(let i=0;i<48;i++){const x=i*w/47,base=h*.95+Math.sin(i*6)*12,flame=24+(Math.sin(clock*3+i*4)*.5+.5)*39;ctx.fillStyle=i%2?'#ff662b77':'#ef44266a';ctx.beginPath();ctx.moveTo(x-13,base);ctx.quadraticCurveTo(x-19,base-flame*.5,x+Math.sin(clock*3+i)*10,base-flame);ctx.quadraticCurveTo(x+7,base-flame*.35,x+15,base);ctx.fill();ctx.fillStyle='#ffb44e99';ctx.beginPath();ctx.ellipse(x,base-9,5,12,0,0,7);ctx.fill()}
 for(let i=0;i<24;i++){let x=(i*83+Math.sin(clock+i)*20)%w,y=h-((clock*22+i*37)%(h*.48));ctx.globalAlpha=(h-y)/(h*.5);ctx.fillStyle='#ffaa57';ctx.fillRect(x,y,2,3)}ctx.globalAlpha=1;
 const x1=w*.045,x2=w*.955,y1=h*.64,y2=h*.55,sag=h*.055;
 const ropeY=t=>y1+(y2-y1)*t+Math.sin(t*Math.PI)*sag;
 // Rock ledges and anchoring posts.
 for(const [x,y,dir] of [[x1,y1,-1],[x2,y2,1]]){ctx.fillStyle='#404451';ctx.beginPath();ctx.moveTo(x+dir*100,y-4);ctx.lineTo(x-dir*13,y+4);ctx.lineTo(x+dir*12,h);ctx.lineTo(x+dir*130,h);ctx.fill();path([[x,y+10],[x,y-39]],'#786b60',8);path([[x-10,y-24],[x+10,y-24]],'#a5977f',3)}
 ctx.beginPath();ctx.moveTo(x1,y1);for(let i=1;i<=80;i++)ctx.lineTo(x1+(x2-x1)*i/80,ropeY(i/80));ctx.strokeStyle='#473d36';ctx.lineWidth=7;ctx.stroke();ctx.strokeStyle='#c4ad86';ctx.lineWidth=3;ctx.stroke();
 const p=.05+progress*.9,x=x1+(x2-x1)*p,y=ropeY(p),body=pose(),walk=body.moving?Math.sin(walkPhase):0,tilt=body.tilt+(state==='falling'||state==='lost'?fallTime*2:0);
 const sceneScale=Math.min(w<600?.8:1,h/420),flying=flightPose(),flyY=y-flying.lift*sceneScale;
 if(flight){for(const side of [-1,1]){const bx=x+side*(38*sceneScale+(1-flying.arrival)*w*.5+flying.exit*w*.5),by=flyY-107*sceneScale-Math.sin(clock*3+side)*3*sceneScale-flying.exit*75*sceneScale;ctx.save();ctx.translate(bx,by);ctx.scale(sceneScale,sceneScale);ctx.globalAlpha=1-flying.exit;ctx.shadowColor='#f8e4b4';ctx.shadowBlur=18;ctx.fillStyle='#fff0c9';const flap=Math.sin(clock*12)*14;for(const wing of [-1,1]){ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(wing*18,-29-flap,wing*38,-12-flap);ctx.quadraticCurveTo(wing*25,8,0,3);ctx.fill();}ctx.shadowBlur=0;ctx.fillStyle='#faf0db';ctx.beginPath();ctx.moveTo(-6,-6);ctx.quadraticCurveTo(-10,6,-13,19);ctx.quadraticCurveTo(0,25,13,19);ctx.quadraticCurveTo(9,7,6,-6);ctx.fill();ctx.fillStyle='#eac69e';ctx.beginPath();ctx.arc(0,-14,8,0,7);ctx.fill();ctx.fillStyle='#d8b273';ctx.beginPath();ctx.arc(0,-17,8,Math.PI,Math.PI*2);ctx.fill();path([[-5,-3],[-10,5],[-side*16,13]],'#efdfc6',4);path([[5,-3],[10,5],[-side*7,14]],'#efdfc6',4);ctx.fillStyle='#a07853';ctx.fillRect(-3,-14,1.5,1.5);ctx.fillRect(3,-14,1.5,1.5);if(flying.arrival>.9&&flying.exit<.1)path([[0,7],[-side*14,32],[-side*30,45]],'#ffe7b688',2);ctx.restore();}}
 const scale=sceneScale;ctx.save();ctx.translate(x,flyY+(state==='falling'||state==='lost'?fallTime*fallTime*210:0));ctx.rotate(tilt);ctx.scale(scale,scale);
 ctx.shadowColor='#0005';ctx.shadowBlur=7;if(body.danger){path([[0,0],[-4,-23],[0,-44]],'#c9d2d8',6);path([[0,-44],[20,-28],[9,-16]],'#c9d2d8',6);}else path([[-7,-3],[walk*6-9,-24],[0,-44],[11,-24],[7+walk*5,0]],'#c9d2d8',6);ctx.shadowBlur=0;
 // Teal jacket, warm scarf, outstretched balancing arms.
 path([[0,-44],[-1,-69]],'#65c1b8',15);path([[-1,-63],[-19,-57+walk*2],[-34,-62]],'#67c7bf',6);path([[3,-63],[23,-64-walk*2],[37,-70]],'#67c7bf',6);path([[-34,-62],[-40,-64]],'#e9bd93',5);path([[37,-70],[42,-71]],'#e9bd93',5);
 ctx.fillStyle='#e9bd93';ctx.beginPath();ctx.arc(0,-83,10,0,7);ctx.fill();ctx.fillStyle='#26303c';ctx.beginPath();ctx.arc(0,-87,10,Math.PI,Math.PI*2);ctx.fill();path([[-7,-72],[8,-72],[17+Math.sin(clock*4)*3,-66]],'#edb779',5);if(body.danger){path([[-4,1],[5,1]],'#162330',5);path([[6,-15],[14,-15]],'#162330',5);}else{path([[-12,-2],[-3,-2]],'#162330',5);path([[5,1],[14,1]],'#162330',5);}ctx.restore();
 if(state==='playing'&&elapsed-lastBoost<.65){ctx.strokeStyle='#9ce7cb';ctx.globalAlpha=1-(elapsed-lastBoost)/.65;ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y-40,35+(elapsed-lastBoost)*60,0,7);ctx.stroke();ctx.globalAlpha=1}
}
let animationFrame=null;
function sceneVisible(){return !document.hidden&&!$('gameView').hidden;}
function scheduleFrame(){if(animationFrame===null&&sceneVisible())animationFrame=requestAnimationFrame(frame);}
function syncSceneAnimation(){if(!sceneVisible()){if(animationFrame!==null&&typeof cancelAnimationFrame==='function')cancelAnimationFrame(animationFrame);animationFrame=null;last=0;return}scheduleFrame();}
function frame(ts){animationFrame=null;if(!sceneVisible()){last=0;return}const dt=Math.min((ts-last)/1000||0,.05);last=ts;render(dt);scheduleFrame();}
document.addEventListener('visibilitychange',syncSceneAnimation);
window.addEventListener?.('game-statechange',syncSceneAnimation);
$('build').textContent=BUILD;
if(!Speech)mic('التعرّف الصوتي غير مدعوم بهذا المتصفح');scheduleFrame();
