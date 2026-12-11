/**
 * Адмінка ліцензій: вхід лише власника через Supabase Auth (етап 3 аудиту, 11.12.2026).
 * Перевіряє:
 *  - licenses.html входить через email + пароль і не зберігає пароль;
 *  - gtdb.js після входу шле токен користувача, а не anon-ключ;
 *  - SQL етапу 3 перевіряє v4_is_owner() у кожній admin_* і забирає доступ в anon.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let failed = 0;
const ok   = (m) => console.log('  ✅ ' + m);
const fail = (m) => { failed++; console.log('  ❌ ' + m); };
const check = (cond, m) => (cond ? ok(m) : fail(m));

console.log('GT Tires — адмінка ліцензій: вхід власника\n' + '='.repeat(40));

const lic = fs.readFileSync(path.join(ROOT, 'licenses.html'), 'utf-8');
check(/id="lgEmail"/.test(lic) && /GTDB\.signIn\(/.test(lic), 'licenses.html: вхід email + пароль');
check(!/setItem\(\s*['"]gt_admin_pw/.test(lic), 'licenses.html: пароль не зберігається');
// пароль (змінна pw чи поле #pw) не потрапляє в жоден setItem, під будь-яким ключем
check(!(lic.match(/setItem\([^;]*\)/g) || []).some(c => /\bpw\b|getElementById\(['"]pw['"]\)|password/i.test(c)),
  'licenses.html: пароль не пишеться в сховище під жодним ключем');
check(/function denied\(/.test(lic) && /if \(denied\(e\)\) \{ logout\(\); return; \}/.test(lic),
  'licenses.html: прострочений вхід у формі продовження повертає до входу');
check(/openApp\(saved\)\.catch\(function\(e\)\{[\s\S]{0,200}if \(denied\(e\)\)/.test(lic),
  'licenses.html: збій мережі при відкритті не стирає збережений вхід');
check(/catch\(function\(e\)\{\s*GTDB\.setToken\(null\)/.test(lic),
  'licenses.html: відхилений токен прибирається з GTDB');
check(!/p_token:\s*(pw|TOKEN)\b/.test(lic), 'licenses.html: пароль не йде в p_token');

// gtdb.js: після входу запити йдуть з токеном користувача
const src = fs.readFileSync(path.join(ROOT, 'gtdb.js'), 'utf-8');
const sent = [];
const win = {};
const fakeFetch = (url, opt) => {
  sent.push({ url, auth: (opt.headers || {}).Authorization || '' });
  if (/\/auth\/v1\/token/.test(url)) {
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ access_token: 'USER_JWT' }) });
  }
  return Promise.resolve({ ok: true, text: () => Promise.resolve('[]') });
};
new Function('window', 'fetch', src)(win, fakeFetch);
const G = win.GTDB;
Promise.resolve()
  .then(() => G.rpc('admin_licenses', { p_token: '' }))
  .then(() => {
    check(!/USER_JWT/.test(sent[0].auth), 'до входу rpc іде з anon-ключем');
    return G.signIn('a@b.c', 'x');
  })
  .then(() => G.rpc('admin_licenses', { p_token: '' }))
  .then(() => {
    check(sent[sent.length - 1].auth === 'Bearer USER_JWT', 'після входу rpc іде з токеном користувача');
    G.setToken(null);
    return G.rpc('admin_licenses', { p_token: '' });
  })
  .then(() => {
    check(!/USER_JWT/.test(sent[sent.length - 1].auth), 'після виходу токен не шлеться');
  })
  .catch((e) => fail('помилка: ' + e.message))
  .then(() => {
    // SQL етапу 3
    const sqlPath = path.join(ROOT, 'sql', '2026-12-11_admin_owner_auth.sql');
    const sql = fs.existsSync(sqlPath) ? fs.readFileSync(sqlPath, 'utf-8') : '';
    check(!!sql, 'SQL етапу 3 лежить у sql/');
    const fns = ['admin_licenses', 'admin_leads', 'admin_toggle', 'admin_lead_status', 'admin_grant'];
    for (const f of fns) {
      const m = sql.match(new RegExp('create or replace function public\\.' + f + '\\([\\s\\S]*?end; \\$function\\$;', 'i'));
      check(!!m && /v4_is_owner\(\)/.test(m[0]) && !/admin_check\(/.test(m[0]), f + ': пускає лише власника');
      if (f === 'admin_grant') check(!!m && /from licenses where client_slug = v_slug for update/.test(m[0]), 'admin_grant: рядок ліцензії блокується на час продовження');
      check(new RegExp('revoke execute on function public\\.' + f + '\\([^)]*\\) from public, anon', 'i').test(sql), f + ': anon не може викликати');
    }
    console.log('\n' + '='.repeat(40));
    if (failed === 0) { console.log('✅ ЧИСТО\n'); process.exit(0); }
    console.log('❌ ЗНАЙДЕНО ПРОБЛЕМ: ' + failed + '\n'); process.exit(1);
  });
