# PROJECT STRUCTURE

Карта проєкту GT Tires CRM. Номери рядків — усередині `app.js` (4428 рядків; актуально на момент оновлення, шукай за банер-коментарями `// ====`).

---

## Дерево файлів

Дивись актуальний перелік у `README.md` (розділ «Структура файлів»): усі файли лежать у корені.

---

## Порядок завантаження (важливо)

```
1. <meta charset="UTF-8">  +  Google Fonts
2. Supabase CDN  (рядок 12 HTML)
3. розмітка <body>
4. styles.css  → через <link> у <head>
5. app.js, print.js, top-secret-panel.js → перед </body>
       └─ init-IIFE наприкінці app.js спрацьовує, коли DOM уже готовий
```

`app.js` — НЕ модуль. Усі функції глобальні (їх викликають `onclick`/`onchange` у розмітці).

---

## Модель даних

- Сховище: `localStorage`, префікс `gt_tires_v4_`.
- Хелпери (секція `DATA`): `load`, `save`, `loadVal`, `saveVal`, `uid`, `fmtDate`, `fmtMoney`, `today`.
- Основний стан: `orders`, `clients`, `tires`, `warehouse`, `cashbook`,
  `usedTires`, `marketPrices`, `aiLogs`, `customServices`, `quickServices`.
- Синхронізація: `gtAutoSync` кожні 30 с (offline-first, секція `SUPABASE SYNC`).

---

## Карта модулів усередині `app.js`

| Рядок | Модуль | Захист |
|------:|--------|:------:|
| 2 | DATA | |
| 15 | Шини AI (Етап 1): окремий стан, існуючі дані не чіпаються | |
| 31 | PRICE LIST (14 categories, 199 items) | |
| 208 | NAV | |
| 222 | MODAL | |
| 226 | PRICE TABLE | |
| 526 | ORDERS | |
| 1437 | CLIENTS | |
| 1466 | TIRES | |
| 1524 | WAREHOUSE | |
| 1546 | CASH | |
| 1561 | ЗАЯВКИ З MINI APP | |
| 1562 | БАНЕР НОВИХ ЗАЯВОК (зверху екрана) | |
| 1713 | SALARY | |
| 1745 | REPORTS | |
| 1821 | TOP SECRET | ⚠️ |
| 1832 | EXPORT / IMPORT | |
| 1859 | INIT | |
| 1860 | ШИНИ AI — ЕТАП 1 (локально, без OpenAI/бекенду) | |
| 2350 | ШИНИ AI — РИНКОВА ЦІНА НОВОЇ ШИНИ (ручний GPT-режим, без API) | |
| 2537 | РЕДАГУВАННЯ ЗАКАЗУ + НОВА ПОСЛУГА В ЗАКАЗІ | |
| 2654 | ШИНИ AI — AI ОЦІНКА ШИНИ (по тексту, через бекенд) | |
| 2781 | 🧠 AI TOOLS — окремий модуль (Етап 1: каркас) | ⚠️ |
| 2867 | 🧠 AI TOOLS — ЕТАП 2: Оцінка Б/У шини (локально, без API) | ⚠️ |
| 2965 | 🧠 AI TOOLS — ЕТАП 3: Помічник торгу (локально) | ⚠️ |
| 3031 | 🧠 AI TOOLS — ЕТАП 4: Аналітика / Пошук / Голос (локально) | ⚠️ |
| 3200 | 🧠 AI TOOLS — 📷 Сканер шини (Vision, через бекенд) | ⚠️ |
| 3288 | 🤖 OpenRouter — пряма AI-оцінка в CRM | ⚠️ |
| 3448 | 🧩 Спрощене введення шин (спільні компоненти) | |
| 3513 | 🛞 GT TIRES MARKET AGENT (додатковий модуль) | ⚠️ |
| 3544 | ОБОВ'ЯЗКОВІ ФУНКЦІЇ | |
| 3761 | MOCK / DEMO ІМПОРТ | |
| 3780 | JSON / CSV ІМПОРТ | |
| 3821 | ДІЇ КНОПОК ТАБЛИЦІ ПРОДАВЦІВ | |
| 3867 | UI: вкладки | |
| 4011 | MODERN UI: menu / theme / background | |
| 4032 | SUPABASE SYNC (additive, offline-first) | ⚠️ |

⚠️ — модулі під захистом за правилами `CONTEXT.md`.
