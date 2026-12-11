/**
 * GT Tires CRM — crm-xss-test.js (етап 4 аудиту, 11.12.2026)
 * Дані CRM можуть прийти з імпорту файлу чи бути зіпсовані. Тест кладе шкідливі
 * поля в замовлення, клієнтів, шини, склад і б/у шини, малює списки й перевіряє,
 * що розмітка не вбудовується, а id в onclick лишаються безпечними.
 * ЗАПУСК: node crm-xss-test.js
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const DIR = path.join(__dirname, '..');

let failed = 0;
const ok   = (m) => console.log('  ✅ ' + m);
const fail = (m) => { failed++; console.log('  ❌ ' + m); };
const t    = (m, c) => (c ? ok(m) : fail(m));

const X = (n) => '<img src=x onerror="window.__xss=' + n + '"><b class="inj">x</b>';
const BAD_ID = "z');window.__xss=99;('";

async function main(){
  console.log('GT Tires — XSS у списках CRM\n' + '='.repeat(40));
  const html = fs.readFileSync(path.join(DIR, 'gt-tires-v4-supabase-ready.html'), 'utf-8')
    .replace(/<link[^>]*fonts\.googleapis[^>]*>/g, '')
    .replace(/<link[^>]*styles\.css[^>]*>/g, '')
    .replace(/<script[^>]+src=["'][^"']+["'][^>]*><\/script>/g, '');

  const dom = new JSDOM(html, {
    url: 'https://tangar19901990.github.io/gt-tires-app/',
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
  });
  const w = dom.window;
  w.localStorage.clear();
  const P = 'gt_tires_v4_';
  const put = (k, v) => w.localStorage.setItem(P + k, JSON.stringify(v));
  put('orders', [{ id: BAD_ID, orderNumber: X(1), date: new Date().toISOString(), car: X(2), plate: X(3),
    clientName: X(4), phone: X(5), total: 100, status: 'new', paymentType: 'cash', payments: [], services: [] }]);
  put('clients', [{ id: BAD_ID, name: X(6), phone: X(7), car: X(8) }]);
  put('tires', [{ id: BAD_ID, size: X(9), brand: X(10), season: 'winter', qty: 1, price: 1 }]);
  put('warehouse', [{ id: BAD_ID, name: X(11), qty: 1, unit: X(12), price: 1 }]);
  put('tireMarketPrices', [{ id: BAD_ID, brand: X(16), model: 'M', size: '205/55 R16', price: 1000, sellerName: X(17), city: X(18),
    availability: X(19), year: X(20), sellerPhone: '1\'");window.__xss=21;//', productUrl: 'javascript:window.__xss=22', lastChecked: X(23),
    tireKey: '' }]);
  put('marketPrices', [{ id: BAD_ID, brand: X(25), model: 'M', size: 'S', minPrice: 1, avgPrice: 1, recPrice: 1, checkedAt: X(26), sources: 'src' }]);
  put('cash', [{ id: 'c1', orderId: BAD_ID, amount: 100, type: 'income', date: new Date().toISOString() }]);
  put('usedTires', [{ id: BAD_ID, brand: X(13), model: X(14), size: X(15), dealType: 'куплено', status: 'в наявності' }]);

  w.fetch = async () => ({ ok:false, json: async () => ({}) });
  w.alert = () => {}; w.confirm = () => true; w.navigator.vibrate = () => {};
  w.supabase = { createClient: () => ({ from: () => ({ select:()=>({data:[],error:null}), upsert:()=>({data:[],error:null}) }) }) };

  const s = w.document.createElement('script');
  s.textContent = fs.readFileSync(path.join(DIR, 'app.js'), 'utf-8');
  w.document.body.appendChild(s);
  await new Promise(r => setTimeout(r, 300));

  const host = w.document.createElement('div'); host.id = 'xssHost'; w.document.body.appendChild(host);
  const draw = (fn, id) => {
    let el = w.document.getElementById(id);
    if (!el) { el = w.document.createElement('div'); el.id = id; host.appendChild(el); }
    try { w[fn](); } catch (e) { fail(fn + ' впав: ' + e.message); }
    return el;
  };

  console.log('\n1. id з даних очищені при завантаженні');
  t('id замовлення безпечний', /^[A-Za-z0-9_-]+$/.test(w.eval('orders[0].id')));
  t('id клієнта безпечний', /^[A-Za-z0-9_-]+$/.test(w.eval('clients[0].id')));

  try { w.eval("tireMarketPrices.forEach(function(r){ r.tireKey = getMarketPriceForTire(r.brand, r.model, r.size).tireKey; }); save('tireMarketPrices', tireMarketPrices)"); } catch (e) { fail('ключ шини: ' + e.message); }

  t('посилання каси на замовлення збігається з очищеним id', w.eval('cashbook[0].orderId === orders[0].id'));
  t('очищений id той самий після повторного завантаження', w.eval("typeof gtSafeIdStr === 'function' && gtSafeIdStr(" + JSON.stringify(BAD_ID) + ") === orders[0].id"));
  t('різні небезпечні id не зливаються в один', w.eval("typeof gtSafeIdStr === 'function' && gtSafeIdStr('a<b') !== gtSafeIdStr('ab') && gtSafeIdStr('a<b') !== gtSafeIdStr('a>b')"));

  console.log('\n2. Списки не вбудовують розмітку з даних');
  const lists = [
    ['renderTireMarketPanel', 'tireMarketBody'], // першим: інші списки перебудовують базу цін
    ['renderOrders', 'ordersList'], ['renderClients', 'clientsList'], ['renderTires', 'tiresList'],
    ['renderWarehouse', 'warehouseList'], ['renderDebtors', 'debtorsList'], ['renderTaiStock', 'taiStockList'],
    ['renderTaiMarket', 'taiBody'],
  ];
  let marketHtml = '', taiMarketHtml = '';
  for (const [fn, id] of lists) {
    if (typeof w[fn] !== 'function') { fail(fn + ' не знайдено'); continue; }
    const el = draw(fn, id);
    if (fn === 'renderTireMarketPanel') marketHtml = el.innerHTML;
    if (fn === 'renderTaiMarket') taiMarketHtml = el.innerHTML;
  }
  const opts = w.taiClientOptions ? w.taiClientOptions('') : '';
  host.insertAdjacentHTML('beforeend', '<select id="xssSel">' + opts + '</select>');
  await new Promise(r => setTimeout(r, 100));

  const doc = w.document;
  t('обробники з даних не спрацювали', typeof w.__xss === 'undefined');
  t('у сторінці немає вставлених <img onerror>', !doc.querySelector('img[onerror]'));
  t('розмітка з полів не вбудувалась', !doc.querySelector('b.inj'));
  t('текст показано буквально', doc.body.textContent.includes('<img src=x'));

  console.log('\n3. onclick не містить шкідливого id');
  const bad = Array.from(doc.querySelectorAll('[onclick]')).filter(e => /__xss\s*=/.test(e.getAttribute('onclick').replace(/'[^'\\]*'/g, "''")));
  t('жоден onclick не несе код із даних (поза рядком у лапках)', bad.length === 0);

  let opened = 0; w.open = () => { opened++; };
  w.gtMarketOpenUrl('javascript:window.__xss=24');
  t('посилання javascript: не відкривається', opened === 0 && typeof w.__xss === 'undefined');
  t('збережені ринкові ціни намальовано', taiMarketHtml.includes('taiDelMarket('));
  t('ринок цін намальовано з кнопками продавця', /onclick="gtMarketCall\(/.test(marketHtml));
  t('телефон продавця не виходить за межі рядка', !/__xss=21/.test(marketHtml.replace(/&quot;/g, '"').replace(/gtMarketCall\('[^']*'\)/g, '')));

  console.log('\n4. Імпорт файлу очищає id');
  // справжній виклик importData з підставним FileReader
  w.FileReader = function(){ this.readAsText = () => this.onload({ target: { result: JSON.stringify({
    orders: [{ id: BAD_ID, total: 1, services: [] }], clients: [{ id: "q'x", name: 'n' }],
    cashbook: [{ id: 'k1', orderId: BAD_ID, amount: 1 }] }) } }); };
  try { w.importData({ target: { files: [{}] } }); } catch (e) { fail('importData впав: ' + e.message); }
  const imp = JSON.parse(w.localStorage.getItem(P + 'orders') || '[]');
  const impC = JSON.parse(w.localStorage.getItem(P + 'clients') || '[]');
  const impK = JSON.parse(w.localStorage.getItem(P + 'cash') || '[]');
  t('імпортований id замовлення безпечний', imp[0] && /^[A-Za-z0-9_-]+$/.test(imp[0].id));
  t('імпортований id клієнта безпечний', impC[0] && /^[A-Za-z0-9_-]+$/.test(impC[0].id));
  t('імпортована каса посилається на очищений id', impK[0] && imp[0] && impK[0].orderId === imp[0].id);

  console.log('\n' + '='.repeat(40));
  console.log(failed ? '❌ Знайдено проблем: ' + failed : 'ОК');
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
