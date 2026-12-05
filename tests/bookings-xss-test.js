/**
 * GT Tires CRM — bookings-xss-test.js
 * Заявки з Mini App пише anon (INSERT дозволений), а CRM показує їх
 * авторизованому адміну. Тест підсовує шкідливі поля й перевіряє, що
 * renderBookings() їх не виконує, а показує як звичайний текст.
 * ЗАПУСК: node bookings-xss-test.js
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const DIR = path.join(__dirname, '..');

let failed = 0;
const ok   = (m) => console.log('  ✅ ' + m);
const fail = (m) => { failed++; console.log('  ❌ ' + m); };
const t    = (m, c) => (c ? ok(m) : fail(m));

async function main(){
  console.log('GT Tires — XSS у заявках з Mini App\n' + '='.repeat(40));
  let html = fs.readFileSync(path.join(DIR, 'gt-tires-v4-supabase-ready.html'), 'utf-8')
    .replace(/<link[^>]*fonts\.googleapis[^>]*>/g, '')
    .replace(/<link[^>]*styles\.css[^>]*>/g, '')
    .replace(/<script[^>]+src=["'][^"']+["'][^>]*><\/script>/g, '');

  const dom = new JSDOM(html, {
    url: 'https://tangar19901990.github.io/gt-tires-app/',
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
  });
  const w = dom.window;
  w.localStorage.clear();
  w.fetch = async () => ({ ok:false, json: async () => ({}) });
  w.alert = () => {}; w.confirm = () => true; w.navigator.vibrate = () => {};
  w.supabase = { createClient: () => ({ from: () => ({ select:()=>({data:[],error:null}), upsert:()=>({data:[],error:null}) }) }) };

  const s = w.document.createElement('script');
  s.textContent = fs.readFileSync(path.join(DIR, 'app.js'), 'utf-8');
  w.document.body.appendChild(s);
  await new Promise(r => setTimeout(r, 300));

  const evil = {
    id: "x');window.__xss=4;('",
    name: '<img src=x onerror="window.__xss=1">',
    phone: '<script>window.__xss=2</script>',
    car: '"><svg onload="window.__xss=3">',
    service_wanted: '<b id="injected">жирний</b>',
    preferred_time: '</div><div id="injected2">',
    status: 'new', created_at: new Date().toISOString(),
  };
  // Підміна Supabase: заявки повертає наш «шкідливий» запис
  w.getSupa = () => ({ from: () => ({ select: () => ({
    order: () => Promise.resolve({ data: [evil], error: null }),
    eq:    () => Promise.resolve({ data: [], error: null }),
  }) }) });

  console.log('\n1. Шкідливі поля не виконуються');
  await w.renderBookings();
  await new Promise(r => setTimeout(r, 200));
  const list = w.document.getElementById('bookingsList');
  t('рендер відбувся', !!list && list.innerHTML.length > 0);
  t('скрипти/обробники не спрацювали', typeof w.__xss === 'undefined');
  t('у списку немає чужих <img>/<svg>/<script>', !list.querySelector('img, svg, script'));
  t('розмітка з полів не вбудувалась', !w.document.getElementById('injected') && !w.document.getElementById('injected2'));
  t('текст показано буквально', list.textContent.includes('<img src=x'));

  console.log('\n2. id у кнопках безпечний');
  const handlers = Array.from(list.querySelectorAll('button')).map(b => b.getAttribute('onclick') || '').join(' ');
  t('кнопки є', handlers.length > 0);
  const bad = Array.from(list.querySelectorAll('button')).filter(b => !/^(bookingToOrder|markBookingDone)\('[A-Za-z0-9_-]*'\)$/.test(b.getAttribute('onclick') || ''));
  t('onclick має лише виклик з безпечним id', bad.length === 0);

  console.log('\n' + '='.repeat(40));
  console.log(failed ? '❌ Знайдено проблем: ' + failed : 'ОК');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
