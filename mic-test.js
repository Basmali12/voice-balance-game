'use strict';
(()=>{
 const by=id=>document.getElementById(id),dialog=by('micDialog'),status=by('micTestStatus'),meter=by('micTestLevel');
 let stream=null,context=null,frame=null,run=0,pendingTimer=null;
 function release(){run++;clearTimeout(pendingTimer);cancelAnimationFrame(frame);stream?.getTracks().forEach(t=>t.stop());stream=null;context?.close().catch(()=>{});context=null;meter.value=0;by('micTestRetry').disabled=false;}
 async function test(){
  release();window.stopDevotionVoice?.('توقف الاستماع لتجربة المايك؛ تقدمك محفوظ. أعد تشغيله باختيارك بعد الاختبار.');window.pauseGame?.();
  const token=run;status.textContent='نطلب إذن المايك لهذا الموقع. إذا ظهر طلب السماح اختره لبدء الاختبار.';by('micTestRetry').disabled=true;
  if(!navigator.mediaDevices?.getUserMedia){status.textContent='التقاط المايك غير متاح هنا. افتح رابط HTTPS في Chrome أو Safari مدعوم.';by('micTestRetry').disabled=false;return}
  pendingTimer=setTimeout(()=>{if(token===run)status.textContent='ما زلنا بانتظار قرار الإذن أو تشغيل المايك. لم نعتبر الطلب مرفوضًا؛ راجع نافذة المتصفح.'},9000);
  try{
   const input=await navigator.mediaDevices.getUserMedia({audio:true});
   if(token!==run){input.getTracks().forEach(t=>t.stop());return}
   stream=input;clearTimeout(pendingTimer);const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Object.assign(Error(),{name:'AnalyzerUnavailable'});
   context=new Audio();await context.resume();if(token!==run)return;
   const analyser=context.createAnalyser();analyser.fftSize=1024;context.createMediaStreamSource(stream).connect(analyser);const data=new Float32Array(analyser.fftSize);let heard=false;const started=performance.now();
   status.textContent='الإذن متاح والمايك مفتوح. قل عبارة قصيرة وشاهد المؤشر؛ لا يُسجّل الصوت.';
   function sample(){if(token!==run||!dialog.open)return;analyser.getFloatTimeDomainData(data);const rms=Math.sqrt(data.reduce((n,v)=>n+v*v,0)/data.length);meter.value=Math.min(1,rms*12);if(rms>.012){heard=true;status.textContent='وصلت إشارة صوت من المايك ✓ هذا لا يثبت عمل خدمة التعرّف على الكلمات.'}else if(!heard&&performance.now()-started>5000)status.textContent='الإذن متاح، لكن لم نرصد إشارة واضحة بعد. قرّب المايك أو تحقق من مصدر الإدخال؛ هذا ليس رفض إذن.';frame=requestAnimationFrame(sample)}sample();
  }catch(error){if(token!==run)return;release();const messages={NotAllowedError:'لم يُسمح باستخدام المايك. في Chrome أندرويد: رمز إعدادات الموقع بجانب العنوان ← الأذونات ← الميكروفون ← سماح. وإذا رفض Android: إعدادات الجهاز ← التطبيقات ← Chrome ← الأذونات ← الميكروفون. ثم أعد التجربة.',NotFoundError:'لم يجد المتصفح جهاز ميكروفون متاحًا.',NotReadableError:'تعذّر فتح المايك؛ قد يكون مشغولًا بتطبيق آخر أو تعذّر الوصول إليه.',SecurityError:'المتصفح منع استخدام المايك في هذا السياق.',AnalyzerUnavailable:'فُتح المايك لكن قياس مستوى الصوت غير مدعوم هنا.'};status.textContent=messages[error.name]||'تعذّر تشغيل اختبار المايك. جرّب من جديد أو افتح الرابط في متصفح مدعوم.';}
 }
 for(const id of ['micTestOpen','micTestWelcome'])by(id).addEventListener('click',()=>{if(!dialog.open)dialog.showModal();test()});
 by('micTestRetry').addEventListener('click',test);by('micTestClose').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',release);dialog.addEventListener('cancel',release);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){release();if(dialog.open)status.textContent='توقف الاختبار عند مغادرة الصفحة وتحرّر المايك. اضغط إعادة التجربة للمتابعة.'}});
})();
