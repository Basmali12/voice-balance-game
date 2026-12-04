'use strict';
(() => {
  const release = document.documentElement.dataset.release;
  const root = new URL('./', location.href);
  const install = document.getElementById('install');
  const help = document.getElementById('installHelp');
  const status = document.getElementById('releaseStatus');
  const notice = document.getElementById('updateNotice');
  const action = document.getElementById('applyUpdate');
  const standalone = matchMedia('(display-mode: standalone)');
  let promptEvent = null, installedThisPage = false, latest = null, checking = false, lastCheck = -Infinity;
  const active = () => window.gameStatus?.().active === true || window.devotionIsActive?.() === true;
  let hintTimer;
  function hint(text) {
    const node = document.getElementById('orientationHint'); node.textContent = text; node.hidden = false;
    clearTimeout(hintTimer); hintTimer = setTimeout(() => { node.hidden = true; }, 6500);
  }
  function renderOrientation() {
    const landscape = matchMedia('(orientation: landscape)').matches;
    document.getElementById('portrait').setAttribute('aria-pressed', String(!landscape));
    document.getElementById('landscape').setAttribute('aria-pressed', String(landscape));
  }
  for (const direction of ['portrait', 'landscape']) document.getElementById(direction).addEventListener('click', async () => {
    try {
      if (!screen.orientation?.lock) throw Error('unsupported');
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      await screen.orientation.lock(direction);
      hint(direction === 'portrait' ? 'تم اختيار العرض العمودي.' : 'تم اختيار العرض الأفقي.');
    } catch { hint(direction === 'portrait' ? 'دوّر هاتفك للوضع العمودي؛ هذا المتصفح ما يدعم قفل الاتجاه هنا.' : 'دوّر هاتفك للوضع الأفقي؛ هذا المتصفح ما يدعم قفل الاتجاه هنا.'); }
    renderOrientation();
  });
  window.addEventListener('resize', renderOrientation);
  document.getElementById('helpOpen').addEventListener('click', () => {
    const panel = document.getElementById('instructions'); panel.hidden = !panel.hidden;
    document.getElementById('helpOpen').setAttribute('aria-expanded', String(!panel.hidden));
  });
  document.getElementById('sceneRetry').addEventListener('click', () => document.getElementById('retry').click());
  const openedAsApp = () => standalone.matches || navigator.standalone === true;
  const dialog = document.getElementById('installDialog');
  const installMessage = document.getElementById('installMessage');
  const steps = document.getElementById('installSteps');
  const retryInstall = document.getElementById('installRetry');
  const installLink = document.getElementById('installLink');
  const triggers = [install, document.getElementById('installAgain')].filter(Boolean);
  let installing = false, actionConfirmed = false, promptTimer = null;
  const currentAppURL = () => { const url = new URL(root); url.searchParams.set('release', release); return url.href; };
  function showInstall(message, showSteps = true, openOnDemand = true) {
    installMessage.textContent = message; help.textContent = message;
    steps.hidden = !showSteps; retryInstall.hidden = !promptEvent || installing;
    installLink.value = currentAppURL();
    if (!dialog.open) {
      // Completion can arrive after the user has closed this dialog and started playing.
      // Keep asynchronous feedback visible without taking focus or blocking another activity.
      if (openOnDemand && !active() && !document.getElementById('micDialog')?.open) dialog.showModal();
      else hint(message);
    }
  }
  function fillInstallSteps() {
    const ua = navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const embedded = /FBAN|FBAV|Instagram|; wv|TikTok|MicroMessenger|GSA\//i.test(ua);
    const lines = ios ? [
      'افتح رابط التطبيق في Safari على iPhone أو iPad.',
      'اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»، ثم «إضافة». إذا ظهر خيار «فتح كتطبيق ويب» فعّله.',
      'إذا الرابط داخل تطبيق آخر، استخدم «فتح في Safari» من قائمته أو انسخ الرابط أدناه وافتحه في Safari.'
    ] : /Android/i.test(ua) ? [
      'افتح الرابط في Chrome على الهاتف.',
      'اضغط قائمة Chrome ⋮ ثم «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»، وأكمل تأكيد المتصفح.',
      'إذا ما ظهر الخيار، فقد لا يوفّر المتصفح التثبيت الآن أو يكون التطبيق مثبتًا. افتحه من أيقونته إن كانت موجودة.'
    ] : [
      'في Chrome أو Edge افتح قائمة المتصفح وابحث عن «تثبيت التطبيق» أو «تثبيت الصفحة كتطبيق». قد يختلف اسم الخيار.',
      'على iPhone افتح الرابط في Safari ثم مشاركة ← إضافة إلى الشاشة الرئيسية.',
      'على أندرويد افتح الرابط في Chrome ثم ⋮ ← تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية.'
    ];
    if (embedded || !ios) lines.push('إذا فتح الرابط داخل تطبيق أو متصفح مدمج، افتحه من قائمة التطبيق في متصفح الهاتف، أو انسخ الرابط أدناه. لا يمكن للموقع إجبار المتصفح على التثبيت.');
    steps.replaceChildren(...lines.map(text => { const li = document.createElement('li'); li.textContent = text; return li; }));
  }
  function renderInstall() {
    install.textContent = openedAsApp() ? 'معلومات تثبيت التطبيق' : installedThisPage ? 'تم التثبيت · التفاصيل' : 'ثبّت اللعبة على هاتفك';
    // Keep the control usable: an already-installed app must explain its state on click.
    for (const button of triggers) { button.disabled = false; button.setAttribute('aria-disabled', String(installing)); }
    if (openedAsApp()) help.textContent = 'أنت فاتح التطبيق بوضع مستقل. يحتاج إنترنت للتشغيل والتحديث.';
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); promptEvent = event;
    if (dialog.open && !installing && !installedThisPage) showInstall('نافذة تثبيت المتصفح أصبحت جاهزة. اضغط «عرض نافذة التثبيت».', true);
    renderInstall();
  });
  window.addEventListener('appinstalled', () => {
    installedThisPage = true; promptEvent = null; installing = false; clearTimeout(promptTimer);
    showInstall('أكّد المتصفح اكتمال التثبيت. افتح التطبيق من أيقونته على جهازك.', false, false);
    renderInstall();
  });
  standalone.addEventListener?.('change', renderInstall);
  function requestInstall(preferCapturedPrompt = false) {
    fillInstallSteps();
    if (openedAsApp()) { showInstall('أنت تستخدم التطبيق بالفعل بوضع مستقل. لا تحتاج تثبيته من جديد.', false); return; }
    if (installedThisPage) { showInstall('أكّد المتصفح اكتمال التثبيت في هذه الزيارة. افتحه من أيقونته.', false); return; }
    if (installing) { showInstall('طلب التثبيت ما زال بانتظار المتصفح. إذا ما ظهرت نافذته، استخدم الخطوات أدناه.', true); return; }
    if (actionConfirmed) { showInstall('أكّد المتصفح إتمام التثبيت أو فتح التطبيق المثبّت. إذا ما لقيت الأيقونة، راجع الخطوات أدناه.', true); return; }
    const useCaptured = !!promptEvent && (preferCapturedPrompt || typeof navigator.install !== 'function');
    if (!useCaptured && typeof navigator.install !== 'function') { showInstall('هذا المتصفح لم يوفّر نافذة تثبيت مباشرة الآن. تقدر تثبّت التطبيق من قائمته بالخطوات التالية.', true); return; }
    installing = true; renderInstall(); showInstall('نطلب نافذة التثبيت من المتصفح… ظهورها وإتمامها يعتمد على دعم جهازك.', false);
    promptTimer = setTimeout(() => { if (installing) showInstall('الطلب بانتظار المتصفح. إذا ما ظهرت نافذة النظام، استخدم خطوات التثبيت أدناه.', true, false); }, 4000);
    let request;
    try {
      // Invoke synchronously inside the click handler, before any awaited work.
      if (useCaptured) {
        const event = promptEvent; promptEvent = null;
        request = Promise.resolve(event.prompt()).then(() => event.userChoice).then(choice => ({ kind: 'prompt', choice }));
      } else request = Promise.resolve(navigator.install()).then(() => ({ kind: 'native' }));
    } catch (error) { request = Promise.reject(error); }
    request.then(result => {
      if (installedThisPage) return;
      if (result.kind === 'native') { actionConfirmed = true; showInstall('أكّد المتصفح إتمام التثبيت أو فتح التطبيق المثبّت. يمكنك متابعة التطبيق من أيقونته.', false, false); }
      else if (result.choice.outcome === 'accepted') showInstall('اخترت التثبيت. ننتظر إشعار المتصفح باكتماله؛ لا تغلق خطوة التأكيد إذا ظهرت.', true, false);
      else showInstall('أُغلقت نافذة التثبيت أو لم يكتمل الطلب. تقدر تعيد المحاولة من قائمة المتصفح.', true, false);
    }).catch(error => {
      const message = error?.name === 'AbortError' ? 'أُلغي التثبيت أو لم يستطع المتصفح إتمامه.' : 'المتصفح لم يسمح ببدء التثبيت المباشر هنا.';
      showInstall(message + ' استخدم الخطوات أدناه، أو جرّب نافذة المتصفح إذا أصبحت متاحة.', true, false);
    }).finally(() => { clearTimeout(promptTimer); installing = false; renderInstall(); retryInstall.hidden = !promptEvent; });
  }
  for (const button of triggers) button.addEventListener('click', () => requestInstall());
  retryInstall.addEventListener('click', () => requestInstall(true));
  document.getElementById('installClose').addEventListener('click', () => dialog.close());
  document.getElementById('copyInstallLink').addEventListener('click', async () => {
    const note = document.getElementById('copyInstallStatus');
    try {
      if (!navigator.clipboard?.writeText) throw Error('clipboard unavailable');
      await navigator.clipboard.writeText(currentAppURL()); note.textContent = 'تم نسخ الرابط. افتحه في Chrome أو Safari على هاتفك.';
    } catch { installLink.focus(); installLink.select(); note.textContent = 'تعذّر النسخ التلقائي. الرابط محدد أمامك؛ انسخه يدويًا وافتحه في متصفح الهاتف.'; }
  });
  function renderUpdate() {
    if (!latest) return;
    notice.hidden = false;
    document.getElementById('updateText').textContent = active() ? 'تحديث جديد جاهز؛ تقدر تطبّقه بعد الجولة.' : 'نسخة أحدث جاهزة: ' + latest.label;
    action.disabled = active();
  }
  const tabButtons = Array.from(document.querySelectorAll('[data-tab]'));
  function syncTabFocus() {
    for (const button of tabButtons) button.setAttribute('tabindex', button.getAttribute('aria-selected') === 'true' ? '0' : '-1');
  }
  for (const button of tabButtons) button.addEventListener('keydown', event => {
    const index = tabButtons.indexOf(button);
    let next;
    // The tab strip is RTL: moving visually left advances through DOM order.
    if (event.key === 'ArrowLeft') next = (index + 1) % tabButtons.length;
    else if (event.key === 'ArrowRight') next = (index - 1 + tabButtons.length) % tabButtons.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabButtons.length - 1;
    else return;
    event.preventDefault();
    tabButtons[next].click();
    tabButtons[next].focus();
  });
  window.addEventListener('game-statechange', () => { syncTabFocus(); renderUpdate(); });
  action.addEventListener('click', () => {
    if (!latest || active()) return;
    const url = new URL(root); url.searchParams.set('release', latest.version); url.searchParams.set('fresh', Date.now());
    if (openedAsApp()) url.searchParams.set('launch', 'installed');
    location.replace(url.href);
  });
  async function checkVersion(force = false) {
    if (document.hidden || checking || (!force && Date.now() - lastCheck < 15000)) return;
    checking = true; lastCheck = Date.now(); status.textContent = 'نفحص آخر تحديث…';
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const url = new URL('version.json', root); url.searchParams.set('check', Date.now());
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw Error('version unavailable');
      const info = await response.json();
      if (!/^\d+$/.test(String(info.version)) || typeof info.label !== 'string') throw Error('invalid version');
      if (Number(info.version) > Number(release)) { latest = info; status.textContent = 'يوجد تحديث جديد'; renderUpdate(); }
      else status.textContent = 'أنت على آخر نسخة · ' + info.label;
    } catch { status.textContent = 'تعذّر فحص التحديث الآن. الاتصال بالإنترنت مطلوب؛ نحاول عند الرجوع للتطبيق.'; }
    finally { clearTimeout(timeout); checking = false; }
  }
  // No service worker is installed. Only known legacy workers belonging to this app are retired.
  async function retireLegacyStorage() {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const registration of registrations) {
        const scope = new URL(registration.scope);
        const script = registration.active?.scriptURL || registration.waiting?.scriptURL || registration.installing?.scriptURL;
        const ownScript = script && ['sw.js', 'service-worker.js'].some(name => new URL(name, root).href === script);
        if (scope.origin === root.origin && scope.pathname === root.pathname && ownScript) await registration.unregister();
      }
    }
    if ('caches' in window) for (const name of await caches.keys()) {
      if (name.startsWith('voice-balance-game-') || name.startsWith('khatwa-thabat-')) await caches.delete(name);
    }
  }
  retireLegacyStorage().catch(() => {});
  window.addEventListener('pageshow', () => checkVersion());
  window.addEventListener('focus', () => checkVersion());
  window.addEventListener('online', () => checkVersion(true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(true); });
  document.getElementById('enterApp').addEventListener('click', () => { document.getElementById('welcome').hidden = true; document.querySelector('main').inert = false; });
  syncTabFocus(); renderOrientation(); renderInstall(); checkVersion();
})();
