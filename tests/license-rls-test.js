/**
 * GT Tires — license-rls-test.js
 * Етап 6 аудиту:
 *  1) перевірка ліцензії в CRM бере дату сервера (server_date), а не пристрою;
 *     немає рядка ліцензії = блок; помилка мережі = не блокує (як було);
 *  2) SQL етапу 6 не лишає політик «будь-який залогінений = запис».
 * ЗАПУСК: node license-rls-test.js
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const DIR = path.join(__dirname, '..');

let failed = 0;
const t = (m, c) => { if (c) console.log('  ✅ ' + m); else { failed++; console.log('  ❌ ' + m); } };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const raw = fs.readFileSync(path.join(DIR, 'gt-tires-v4-supabase-ready.html'), 'utf-8');
// лише блок перевірки ліцензії (перший inline-скрипт)
const lic = raw.match(/<script>\s*\(function\(\)\{\s*var LICENSE_URL[\s\S]*?<\/script>/);

async function run(rpcResult){
  const html = '<!doctype html><html><head>' + lic[0] + '</head><body></body></html>';
  const dom = new JSDOM(html, { runScripts: 'dangerously', beforeParse(w){
    w.supabase = { createClient: () => ({ rpc: () => Promise.resolve(rpcResult) }) };
  }});
  await sleep(30);
  return dom.window.document.body.textContent.includes('Доступ призупинено');
}

async function main(){
  console.log('GT Tires — ліцензія і RLS (етап 6)\n' + '='.repeat(40));
  t('знайдено блок перевірки ліцензії', !!lic);
  if (!lic) { process.exit(1); }

  // дата пристрою відрізняється від серверної — вирішує сервер
  const far = '2999-12-31', past = '2000-01-01';
  t('сервер каже «прострочено», пристрій «ні» → блок',
    await run({ data: [{ is_active: true, paid_until: '2999-01-01', server_date: far }] }));
  t('сервер каже «оплачено», пристрій «ні» → без блоку',
    !(await run({ data: [{ is_active: true, paid_until: '2000-06-01', server_date: past }] })));
  t('вимкнена ліцензія → блок',
    await run({ data: [{ is_active: false, paid_until: '2099-12-31', server_date: '2026-06-01' }] }));
  t('ліцензії для slug немає → блок', await run({ data: [] }));
  t('помилка мережі → не блокує', !(await run({ error: { message: 'offline' }, data: null })));
  t('стара база без server_date → як раніше, дата пристрою',
    !(await run({ data: [{ is_active: true, paid_until: '2099-12-31' }] })));
  t('код порівнює з server_date', /row\.server_date/.test(lic[0]));

  const sql = fs.readFileSync(path.join(DIR, 'sql', '2026-12-11_stage6_roles_license.sql'), 'utf-8')
    .split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
  const pol = sql.match(/create policy[\s\S]*?;/gi) || [];
  const openWrite = pol.filter(p => /for (all|insert|update|delete)/i.test(p) && /using \(true\)|with check \(true\)/i.test(p));
  t('немає політик запису з using/with check (true)', openWrite.length === 0);
  t('усі політики запису перевіряють v4_role()',
    pol.filter(p => /for (all|update)/i.test(p)).every(p => /v4_role\(\)/.test(p)));
  const openRead = pol.filter(p => /for select/i.test(p) && /using \(true\)/i.test(p));
  t('відкрите читання лише для прайсу/категорій/послуг',
    openRead.every(p => /app_(prices|categories|services)_auth_read/.test(p)));
  t('заявки Mini App читають лише owner/master',
    /mini_app_bookings_staff_read[\s\S]*?v4_role\(\)/.test(sql));
  t('check_license віддає server_date', /server_date date/.test(sql) && /current_date/.test(sql));
  t('у SQL є знімок політик для відкату', /_policy_backup_20261211_stage6/.test(sql));

  console.log('\n' + (failed ? '❌ Провалено: ' + failed : '✅ Усе гаразд'));
  process.exit(failed ? 1 : 0);
}
main();
