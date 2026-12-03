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
  function renderInstall() {
    install.textContent = openedAsApp() ? 'مفتوح كتطبيق' : installedThisPage ? 'التثبيت اكتمل' : 'ثبّت اللعبة على هاتفك';
    install.disabled = openedAsApp() || installedThisPage;
    if (openedAsApp()) help.textContent = 'التطبيق يحتاج إنترنت. نفحص التحديث عند الفتح والرجوع إليه.';
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); promptEvent = event;
    if (!openedAsApp()) help.textContent = 'جاهز للتثبيت. افتح اللعبة كتطبيق مستقل، مع اتصال بالإنترنت.';
    renderInstall();
  });
  window.addEventListener('appinstalled', () => {
    installedThisPage = true; promptEvent = null;
    help.textContent = 'أبلغ المتصفح باكتمال التثبيت. تقدر تفتح اللعبة من أيقونتها.';
    renderInstall();
  });
  standalone.addEventListener?.('change', renderInstall);
  install.addEventListener('click', async () => {
    if (openedAsApp() || installedThisPage) return;
    if (promptEvent) {
      const event = promptEvent; promptEvent = null;
      try {
        await event.prompt(); const choice = await event.userChoice;
        help.textContent = choice.outcome === 'accepted' ? 'اخترت التثبيت؛ أكمل خطوة المتصفح إذا ظهرت. ننتظر تأكيده.' : 'أُغلقت نافذة التثبيت. تقدر تثبّتها لاحقًا من قائمة المتصفح.';
      } catch { help.textContent = 'تعذّر فتح نافذة التثبيت. استخدم قائمة المتصفح ثم «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'; }
    } else {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      help.textContent = ios ? 'على iPhone أو iPad: افتح الرابط في Safari، ثم مشاركة ← إضافة إلى الشاشة الرئيسية. ظهور الخيار يعتمد على المتصفح.' : 'إذا ما ظهرت نافذة تثبيت: افتح قائمة المتصفح ⋮ واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية». إذا مثبتة عندك، افتحها من الأيقونة. المتصفح قد لا يوفّر التثبيت هنا.';
    }
    help.hidden = false;
  });
  function renderUpdate() {
    if (!latest) return;
    notice.hidden = false;
    document.getElementById('updateText').textContent = active() ? 'تحديث جديد جاهز؛ تقدر تطبّقه بعد الجولة.' : 'نسخة أحدث جاهزة: ' + latest.label;
    action.disabled = active();
  }
  window.addEventListener('game-statechange', renderUpdate);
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
  renderOrientation(); renderInstall(); checkVersion();
})();
