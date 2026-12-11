/**
 * Черга синхронізації (етап 5 аудиту, 11.12.2026).
 * Раніше черга обрізалась до 5000 і найстаріші несинхронізовані записи зникали мовчки,
 * а flushQueue стирав усю чергу, разом із тим, що додалось під час відправки.
 */
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf-8');
let failed = 0;
const t = (n, c) => { console.log((c ? '  ✅ ' : '  ❌ ') + n); if (!c) failed++; };

const grab = (re, name) => { const m = src.match(re); if (!m) { t(name + ' знайдено', false); return ''; } return m[0]; };
const code = [
  grab(/const SYNC_Q_KEY=[^\n]*/, 'SYNC_Q_KEY'),
  grab(/function _q\(\)\{[^\n]*/, '_q'),
  grab(/function _compactQ\([^\n]*/, '_compactQ'),
  grab(/let _qErr[^\n]*/, '_qErr'),
  grab(/let _qMem[^\n]*/, '_qMem'),
  grab(/let _qSeq[^\n]*/, '_qSeq'),
  grab(/function _setQ\([^\n]*/, '_setQ'),
  grab(/function enqueue\([^\n]*/, 'enqueue'),
  grab(/async function flushQueue\(\)\{[^\n]*/, 'flushQueue'),
].join('\n');

function sandbox(opts) {
  const store = {};
  const localStorage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { if (opts && opts.quota && v.length > opts.quota) throw new Error('QuotaExceededError'); store[k] = String(v); },
  };
  const env = { localStorage, navigator: { onLine: true }, _session: { access_token: 'x' }, updateSyncStatus: () => {}, console: { warn: () => {} },
    getSupa: () => (opts && opts.supa) || null };
  if (opts && opts.seed) store['gt_tires_v4_syncQueue'] = JSON.stringify(opts.seed);
  const keys = Object.keys(env);
  const api = new Function(...keys, code + '\nreturn { _q, _setQ, enqueue, flushQueue, err: () => (typeof _qErr !== \'undefined\' ? _qErr : null) };')(...keys.map(k => env[k]));
  return api;
}

(async () => {
  console.log('GT Tires — черга синхронізації\n' + '='.repeat(40));

  let q = sandbox();
  for (let i = 0; i < 6000; i++) q.enqueue('v4_orders', { id: 'o' + i, total: i });
  t('6000 різних записів лишаються в черзі (раніше обрізало до 5000)', q._q().length === 6000);
  t('найстаріший запис не зник', q._q()[0].row.id === 'o0');

  q = sandbox();
  for (let i = 0; i < 10; i++) q.enqueue('v4_clients', { id: 'c1', name: 'v' + i });
  q.enqueue('v4_orders', { id: 'c1', total: 1 });
  const cl = q._q().filter(x => x.table === 'v4_clients');
  t('повтори одного запису стискаються до одного', cl.length === 1);
  t('лишається остання версія', cl[0].row.name === 'v9');
  t('однаковий id у різних таблицях не плутається', q._q().length === 2);

  // Під час відправки додається новий запис — він не має зникнути
  let api;
  const sent = [];
  const supa = { from: (tb) => ({ upsert: async (rows) => {
    sent.push(...rows.map(r => r.id));
    api.enqueue('v4_orders', { id: 'new_during_flush', total: 5 });
    return { error: null };
  } }) };
  api = sandbox({ supa });
  api.enqueue('v4_orders', [{ id: 'a', total: 1 }, { id: 'b', total: 2 }]);
  await api.flushQueue();
  const left = api._q().map(x => x.row.id);
  t('відправлене прибрано з черги', !left.includes('a') && !left.includes('b'));
  t('запис, доданий під час відправки, лишився', left.includes('new_during_flush'));
  t('у пакеті немає повторів id (Postgres відкинув би весь пакет)', new Set(sent).size === sent.length);

  // Помилка сервера: черга не чіпається
  api = sandbox({ supa: { from: () => ({ upsert: async () => ({ error: { message: 'boom' } }) }) } });
  api.enqueue('v4_orders', { id: 'x', total: 1 });
  await api.flushQueue();
  t('при помилці сервера черга ціла', api._q().length === 1);

  // Переповнення localStorage: помилка видима
  api = sandbox({ quota: 200 });
  for (let i = 0; i < 20; i++) api.enqueue('v4_orders', { id: 'q' + i, total: i });
  t('переповнення пам\'яті показується як помилка', !!api.err() && /не вміщається/.test(api.err()));
  const before = api._q().length;
  api.enqueue('v4_orders', { id: 'newest', total: 99 });
  t('при переповненні найновіша зміна не губиться (тримається в пам\'яті)', api._q().length === before + 1 && api._q().some(x => x.row.id === 'newest'));
  t('статус синхронізації показує помилку черги', /if \(_qErr\) txt \+=/.test(src));

  // Стара черга без змін під час відправки: після успіху черга порожня
  const api3 = sandbox({ supa: { from: () => ({ upsert: async () => ({ error: null }) }) }, seed: [
    { table: 'v4_orders', row: { id: 'r1', total: 1 } },
    { table: 'v4_orders', row: { id: 'r1', total: 2 } },
  ] });
  await api3.flushQueue();
  t('після відправки старої черги не лишається застарілої версії', api3._q().length === 0);

  // Стара черга (до стиснення) з двома версіями рядка: після відправки стара версія не лишається
  let api2;
  const sup2 = { from: () => ({ upsert: async (rows) => {
    api2.enqueue('v4_orders', { id: 'r1', total: 3 });   // нова зміна того ж рядка під час відправки
    return { error: null };
  } }) };
  api2 = sandbox({ supa: sup2, seed: [
    { table: 'v4_orders', row: { id: 'r1', total: 1 } },
    { table: 'v4_orders', row: { id: 'r1', total: 2 } },
    { table: 'v4_orders', row: { id: 'r2', total: 7 } },
  ] });
  await api2.flushQueue();
  const rest = api2._q();
  t('стара версія рядка не лишається після відправки', !rest.some(x => x.row.total === 1 || x.row.total === 2));
  t('нова версія того ж рядка, додана під час відправки, лишається', rest.length === 1 && rest[0].row.total === 3);

  console.log('\n' + '='.repeat(40));
  if (failed) { console.log('❌ ЗНАЙДЕНО ПРОБЛЕМ: ' + failed); process.exit(1); }
  console.log('✅ ЧИСТО'); process.exit(0);
})();
