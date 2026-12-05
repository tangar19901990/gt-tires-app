/**
 * GT Tires — miniapp-admin-test.js
 * Mini App: запис у app_prices / gt_queue дозволений лише адміну з токеном
 * Supabase Auth. Перевіряє: немає PIN у коді, без входу нічого не пишеться,
 * із входом запит іде з токеном, відмова RLS не маскується під успіх,
 * id у onclick очищується.
 * ЗАПУСК: node miniapp-admin-test.js
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const DIR = path.join(__dirname, '..');

let failed = 0;
const ok = (m) => console.log('  ✅ ' + m);
const t  = (m, c) => { if (c) ok(m); else { failed++; console.log('  ❌ ' + m); } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function main(){
  console.log('GT Tires — адмінка Mini App\n' + '='.repeat(40));
  const raw = fs.readFileSync(path.join(DIR, 'gt-tires-miniapp.html'), 'utf-8');
  const html = raw.replace(/<script[^>]+src=["'][^"']+["'][^>]*><\/script>/g, '');

  const calls = []; const alerts = [];
  let responder = () => ({ status: 200, body: [] });
  const dom = new JSDOM(html, {
    url: 'https://tangar19901990.github.io/gt-tires-app/gt-tires-miniapp.html',
    runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w){
      w.fetch = async (url, opts = {}) => {
        const c = { url: String(url), method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body };
        calls.push(c);
        const r = responder(c);
        return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
      };
      w.alert = (m) => alerts.push(String(m)); w.confirm = () => true; w.navigator.vibrate = () => {};
    },
  });
  const w = dom.window;
  await sleep(150);
  const ev = (code) => w.eval(code);
  const writes = (re) => calls.filter(c => c.method !== 'GET' && re.test(c.url));

  console.log('\n1. Код');
  t('PIN адміна прибрано з коду', !/ADMIN_PIN|ADMIN_ID/.test(raw));

  console.log('\n2. Без входу нічого не пишеться');
  const before = ev('isFree');
  await w.toggleBusy();
  t('перемикач «вільно/зайнято» не шле запит', writes(/gt_queue/).length === 0);
  t('і не міняє стан', ev('isFree') === before);
  w.document.getElementById('fName').value = 'Тест'; w.document.getElementById('fPrice').value = '100';
  await w.saveEdit();
  t('збереження послуги не шле запит', writes(/app_prices/).length === 0);

  console.log('\n3. Вхід');
  w.document.getElementById('lgEmail').value = 'a@b.c'; w.document.getElementById('lgPass').value = 'bad';
  responder = (c) => /auth\/v1\/token/.test(c.url) ? { status: 400, body: { error: 'invalid' } } : { status: 200, body: [] };
  await w.doLogin();
  t('неправильний пароль — токена немає', ev('adminToken') === null);
  responder = (c) => /auth\/v1\/token/.test(c.url) ? { status: 200, body: { access_token: 'TOK123' } } : { status: 200, body: [] };
  w.document.getElementById('lgPass').value = 'good';
  await w.doLogin();
  t('правильний пароль — токен збережено', ev('adminToken') === 'TOK123');
  t('поле пароля очищено', w.document.getElementById('lgPass').value === '');

  console.log('\n4. Із входом запис іде з токеном');
  responder = () => ({ status: 200, body: [{ id: 1 }] });
  calls.length = 0;
  await w.toggleBusy();
  const p = writes(/gt_queue/)[0];
  t('PATCH gt_queue відправлено', !!p && p.method === 'PATCH');
  t('Authorization = токен адміна, не anon-ключ', !!p && p.headers.Authorization === 'Bearer TOK123');

  console.log('\n5. Відмова RLS не маскується під успіх');
  const s0 = ev('isFree'); alerts.length = 0;
  responder = () => ({ status: 200, body: [] });
  await w.toggleBusy();
  t('стан відкотився', ev('isFree') === s0);
  t('користувач бачить повідомлення', alerts.length > 0);

  console.log('\n6. Токен прострочено (401)');
  responder = () => ({ status: 401, body: { message: 'JWT expired' } });
  await w.toggleBusy();
  t('сесію скинуто', ev('adminToken') === null);
  t('показано форму входу', w.document.getElementById('loginModal').classList.contains('open'));

  console.log('\n7. id рядка прайсу не виконується');
  responder = (c) => /app_prices/.test(c.url)
    ? { status: 200, body: [{ id: "x');window.__xss=1;('", category: 'Легкові', name: '<b>n</b>', price: '1', sort: 1 }] }
    : { status: 200, body: [] };
  await w.fetchPrices();
  ev('isAdmin=true; editMode=true'); w.renderPrices();
  const rows = Array.from(w.document.querySelectorAll('#catList .row.editable'));
  t('рядок відрендерився', rows.length === 1);
  t('onclick містить лише безпечний id', rows.every(r => /^openEdit\('[A-Za-z0-9_-]*'\)$/.test(r.getAttribute('onclick') || '')));
  t('розмітка з назви не вбудувалась', !w.document.querySelector('#catList b'));

  console.log('\n' + '='.repeat(40));
  console.log(failed ? '❌ Знайдено проблем: ' + failed : 'ОК');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
