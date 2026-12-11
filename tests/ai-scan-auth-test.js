/**
 * GT Tires — ai-scan-auth-test.js
 * -----------------------------------------------------------
 * AI-сканер шин (Edge Function ai-scan-tire) не має працювати
 * за спільним ключем, який лежить у публічному app.js.
 *
 * Перевіряє:
 *  - у app.js немає ключа gt_… і заголовка x-app-key;
 *  - ai-scan-tire.ts перевіряє вхід (JWT), CORS не «*», ліміти є;
 *  - без входу сканер не шле запит.
 *
 * ЗАПУСК:  node ai-scan-auth-test.js   (або npm test)
 * -----------------------------------------------------------
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let failed = 0;
const ok   = (m) => console.log('  ✅ ' + m);
const fail = (m) => { failed++; console.log('  ❌ ' + m); };
const check = (cond, m) => (cond ? ok(m) : fail(m));

console.log('GT Tires — AI-сканер: доступ лише після входу\n' + '='.repeat(40));

const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf-8');
check(!/gt_[0-9a-f]{32}/.test(app), 'у app.js немає спільного ключа gt_…');
check(!/['"`]x-app-key['"`]/i.test(app), 'app.js не шле заголовок x-app-key (у будь-якому записі)');

const fnPath = path.join(ROOT, 'ai-scan-tire.ts');
check(fs.existsSync(fnPath), 'код функції ai-scan-tire.ts лежить у репо');
const fn = fs.existsSync(fnPath) ? fs.readFileSync(fnPath, 'utf-8') : '';
check(/authUser\(req\)/.test(fn) && /\/auth\/v1\/user/.test(fn), 'функція перевіряє JWT користувача');
check(!/Allow-Origin['"`]?\s*[:,]\s*['"`]\*['"`]/i.test(fn), 'CORS не відкритий для всіх');
check(!/headers\.get\(\s*['"`]x-app-key/i.test(fn) && !/APP_KEY/.test(fn), 'немає перевірки за спільним ключем');
check(/RATE_LIMIT/.test(fn) && /MAX_IMAGES/.test(fn) && /MAX_IMAGE_CHARS/.test(fn), 'є ліміти запитів, кількості й розміру фото');
check(!/detail:\s*\(await r\.text\(\)\)/.test(fn), 'текст помилки OpenAI не віддається клієнту');

check(!/content[^\n]*\|\|\s*['"`]\{\}['"`]/.test(fn) && /AI не дав відповіді/.test(fn), 'порожня відповідь AI — помилка, а не пусті поля');

// Результат сканера показується без HTML із відповіді AI
const esc = app.match(/function escH\(v\)\{[^\n]*\}/);
const rend = app.match(/function aiToolsScanRender\(d\)\{[\s\S]*?\n\}/);
if (!esc || !rend) {
  fail('escH або aiToolsScanRender не знайдено');
} else {
  const el = { innerHTML: '' };
  const bad = '<img src=x onerror=alert(1)>';
  new Function('document', esc[0] + '\n' + rend[0] + '\nreturn aiToolsScanRender;')({ getElementById: () => el })(
    { brand: bad, size: bad, dot: bad, type: bad, repairs: bad, damage: bad, condition: bad, decision: bad, score: bad, comment: bad, tread_mm: bad });
  check(!/<img/i.test(el.innerHTML), 'HTML з відповіді AI екранується в результаті скану');
}

// Без входу сканер не шле запит
const m = app.match(/async function aiToolsScanRun\(\)\{[\s\S]*?\n\}/);
if (!m) {
  fail('функцію aiToolsScanRun не знайдено');
} else {
  let fetched = 0;
  const st = { textContent: '' };
  const sandbox = {
    window: { _aiScanImgs: { a: 'data:image/jpeg;base64,AAAA' } },
    document: { getElementById: () => st },
    alert: () => {},
    fetch: () => { fetched++; return Promise.reject(new Error('no')); },
    _session: null,
  };
  const run = new Function(...Object.keys(sandbox), m[0] + '\nreturn aiToolsScanRun();');
  Promise.resolve(run(...Object.values(sandbox))).then(() => {
    check(fetched === 0, 'без входу запит не відправляється');
    check(/Увійдіть/.test(st.textContent), 'користувач бачить, що треба увійти');
    finish();
  }, (e) => { fail('помилка виконання: ' + e.message); finish(); });
}

function finish() {
  console.log('\n' + '='.repeat(40));
  if (failed === 0) { console.log('✅ ЧИСТО\n'); process.exit(0); }
  console.log('❌ ЗНАЙДЕНО ПРОБЛЕМ: ' + failed + '\n'); process.exit(1);
}
