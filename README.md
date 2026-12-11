# GT Tires CRM

Однофайлова веб-CRM для шиномонтажу **GT Tires** (Велика Димерка, вул. Соборна 106).
Vanilla JS + Supabase, без збірки та фреймворків. Деплой — GitHub Pages.

- Репозиторій: `tangar19901990/gt-tires-app`
- Прод: https://tangar19901990.github.io/gt-tires-app
- Дані: `localStorage` (offline-first) + синхронізація з Supabase

---

## Структура файлів

Усі файли лежать у корені (окремих папок `css/` чи `js/` немає).

```
gt-tires-v4-supabase-ready.html   CRM: розмітка, підключає styles.css і скрипти
app.js                            уся логіка CRM (класичний глобальний скрипт)
print.js                          друк заказ-наряду
top-secret-panel.js               панель адміністратора (після входу в CRM)
styles.css                        стилі CRM
service-worker.js, manifest.json  PWA
index.html                        хаб-сторінка зі входами в модулі
gt-tires-miniapp.html             Telegram Mini App для клієнтів
pricing.html, pricing-config.js   сторінка тарифів (ціни правляться в pricing-config.js)
licenses.html, top-secret.html    адмінка ліцензій і тарифів
gtdb.js                           спільний доступ до Supabase для цих сторінок
ai-evaluate-tire.ts               Supabase Edge Function (оцінка Б/У шин, OpenAI)
gt_tires_bot.py                   Telegram-бот (токен у змінних оточення, див. .env.example)
sql/                              міграції та їх опис (sql/README.md)
tests/                            автотести (jsdom)
tools/new-client.js               підключення нового клієнта
PROJECT_STRUCTURE.md              карта модулів усередині app.js
CONTEXT.md                        правила проєкту (для себе / для AI)
```

---

## Запуск локально

`app.js` звертається до Supabase і шрифтів через мережу, тому відкривати
через `file://` ненадійно. Піднімай простий статичний сервер з папки проєкту:

```bash
python3 -m http.server 8000
# відкрити: http://localhost:8000/gt-tires-v4-supabase-ready.html
```

---

## Тести

```bash
cd tests
npm install      # один раз (потрібен jsdom)
npm test
```

Те саме автоматично запускається в GitHub Actions на кожен push і pull request
(`.github/workflows/test.yml`). Детально — `tests/README.md`.

Швидка перевірка синтаксису:

```bash
node --check app.js
```

---

## Деплой на GitHub Pages

1. Settings → Pages → гілка `main`, корінь `/`.
2. Злий зміни в `main`, через ~1 хв вони доступні за прод-адресою.
3. Змінив скрипт або стиль — підніми `?v=NN` у підключенні в HTML,
   щоб браузери не тримали старий кеш.

---

## Відкат і резервні копії

Окремої папки `backup/` немає: відкат робиться через git
(`git revert <коміт>` або повернення до тегу).
Перед великою зміною став тег: `git tag pre-<опис>-РРРР-ММ-ДД && git push --tags`.

Дані клієнта захищає не git, а автоматичні копії в Supabase (`v4_backups`),
див. `sql/README.md`.

---

Правила розробки — `CONTEXT.md`. Підключення нового клієнта — `ONBOARDING.md` і `tools/README.md`.
