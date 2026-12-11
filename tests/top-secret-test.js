const {JSDOM}=require('jsdom'), fs=require('fs'), path=require('path');
const P=path.join(__dirname,'..')+'/';
const dom=new JSDOM('<!doctype html><html><body></body></html>',{runScripts:'outside-only',url:'https://x.test/'});
const w=dom.window;
['sessionStorage','localStorage'].forEach(k=>{const m={};w[k]={getItem:x=>m[x]??null,setItem:(x,v)=>m[x]=String(v),removeItem:x=>delete m[x],key:i=>Object.keys(m)[i]??null,get length(){return Object.keys(m).length}};});
w.eval(fs.readFileSync(P+'top-secret-panel.js','utf8'));
w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
const d=w.document, ok=[];
function t(n,c){ok.push((c?'✓':'✗')+' '+n); if(!c)process.exitCode=1;}

t('кнопка top_secret створена', !!d.getElementById('tsToggle'));
t('панель створена',            !!d.getElementById('tsPanel'));
t('бекдроп створений',          !!d.getElementById('tsBackdrop'));
t('замок видно одразу',         d.getElementById('tsGate').hidden===false);
t('меню сховане до піну',       d.getElementById('tsBody').hidden===true);

w.toggleTopSecret(true);
t('панель відкрилась',          d.body.classList.contains('ts-open'));

t('PIN прибрано з коду',        !/2606|TS_PIN/.test(fs.readFileSync(P+'top-secret-panel.js','utf8')));
d.getElementById('tsPinGo').click();
t('без входу в CRM не пускає',  d.getElementById('tsBody').hidden===true);
t('показано помилку',           d.getElementById('tsErr').textContent==='Спершу увійдіть у CRM');

w.eval('var _session={user:{id:"u1"}}');
d.getElementById('tsPinGo').click();
t('після входу пускає',         d.getElementById('tsBody').hidden===false);
t('замок сховано',              d.getElementById('tsGate').hidden===true);

// Кількість не прибиваємо цвяхами — меню редагується у TS_MENU.
// Звіряємо DOM із самим конфігом, щоб тест не падав від кожної правки.
const src=fs.readFileSync(P+'top-secret-panel.js','utf8');
const mStart=src.indexOf('var TS_MENU');
const menu=src.slice(mStart, src.indexOf('/* ====', mStart));
const wantGroups=(menu.match(/\{\s*group:/g)||[]).length;
const wantSoon  =(menu.match(/soon:\s*true/g)||[]).length;
const wantItems =(menu.match(/title:/g)||[]).length;

const items=d.querySelectorAll('#tsBody .ts-item');
const groups=d.querySelectorAll('#tsBody .ts-group');
const soon=d.querySelectorAll('#tsBody .ts-soon');

t(`пунктів меню: ${items.length} (у конфігу ${wantItems})`, items.length===wantItems);
t(`розділів: ${groups.length} (у конфігу ${wantGroups})`,   groups.length===wantGroups);
t(`пунктів "скоро": ${soon.length} (у конфігу ${wantSoon})`, soon.length===wantSoon);
t('усі активні пункти ведуть кудись',
  [...items].filter(x=>!x.classList.contains('ts-soon'))
            .every(x=>x.tagName==='A'?!!x.getAttribute('href'):typeof x.onclick==='function'));

d.getElementById('tsLock').click();
t('замкнення повертає гейт',    d.getElementById('tsGate').hidden===false);
t('панель закрилась',           !d.body.classList.contains('ts-open'));

console.log(ok.join('\n'));
console.log(process.exitCode?'\nПРОВАЛЕНО':'\nВСІ ТЕСТИ ПРОЙДЕНІ');
