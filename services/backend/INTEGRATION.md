# Якорь интеграции: mentor-llm

## Назначение и статус

- Требование или задача: подключить наставника (LLM, **DeepSeek**) в `.mentor-body`; ИИ направляет, человек делает; не создаёт готовые артефакты и не меняет поля проекта. Связано с C01–C11, `rules/product.md`, `openspec/specs/mentor/spec.md`.
- Что делает часть: минимальный Node.js 24 + `node:http` backend; `POST /api/mentor`; системный промпт; валидация входа/выхода; провайдер DeepSeek + **явный мок-провайдер**; `GET /health`, `GET /api/mentor/models`, CLI `list-models.mjs`.
- Статус: **подготовлено к подключению** (реализовано и покрыто тестами с мок-провайдером; **живой вызов DeepSeek не проверен** — нет серверного ключа и проверки `/models`; в этой среде Node отсутствовал, тесты нужно прогнать локально).
- Ограничения: мок только при `LLM_MOCK=1`, явно `mode:"mock"`, не живая модель. Live требует `LLM_API_KEY` + `LLM_MODEL` (id из `/models`). Фронтенд — статический; ключ **только** на сервере. Остальной backend (хранение/доступ/версии/интервью/…) и объединение интерфейсов вне объёма.
- Моки: `services/backend/provider-mock.mjs` (`LLM_MOCK=1`); фронтенд-тесты инжектируют `fetch`. Реальный вызов — отдельно, см. «Проверка».

## Точка входа

- Реальный путь: `services/backend/server.mjs`.
- Экспорты: `createServer`, `startServer`, `handleMentor`, `selectProvider`.
- Маркер в коде: `INTEGRATION: mentor-llm` (в `server.mjs`).
- Запуск: `node services/backend/server.mjs` (Node.js 24+, без зависимостей). Порт `PORT` (по умолч. `4177`), `HOST` (`127.0.0.1`).
- Фронтенд-клиент: `services/frontend/mentor-api.mjs` → `askMentor(payload)`. Диалог встроен в `.mentor-body` в `services/frontend/screens.mjs`. Адрес backend: `window.POINT_MENTOR_API` или `POINT_MENTOR_API` (по умолч. `http://127.0.0.1:4177`). Ключ с клиента **не** отправляется.

## Контракт

Полный контракт: [CONTRACT.md](CONTRACT.md).

- Вход `POST /api/mentor`: `{ stage, message, question?, projectContext? }`. `stage`: `idea|research|planning|development|retro|other`. `message` непустая ≤6000. `projectContext` JSON-объект ≤64КБ, **данные**, не мутируется.
- Выход `200`: `{ mode, provider, message, questions[], feedback[], limits[], suggestedNextStep, generatedAt }`. **Только** эти поля; ничего, меняющего проект; готовые артефакты не создаются; ответ не сохраняется автоматически.
- Ошибки: `400`, `413`, `405`, `404`, `503 LLM_NOT_CONFIGURED`, `502 LLM_PROVIDER_ERROR`, `502 LLM_INVALID_OUTPUT`, `500`. Без секретов/внутренностей. Данные проекта и введённый текст не теряются.
- `GET /health`, `GET /api/mentor/models`.
- Минимальный пример — в `CONTRACT.md`.

## Как подключить

1. Установить **Node.js 24+**, без npm-зависимостей.
2. Положить секрет в окружение (**не** в Git/`.env.example`, **не** на клиенте): `LLM_API_KEY`. `.env` gitignored; `.env.example` — пустой шаблон.
3. `LLM_API_BASE_URL=https://api.deepseek.com`, `LLM_MODEL=<id из GET /models>`.
4. Проверить доступный id: `node services/backend/list-models.mjs` (или `GET /api/mentor/models`). **Не** выбирать по памяти.
5. Поднять backend: `node services/backend/server.mjs`. Указать фронтенду адрес backend (`window.POINT_MENTOR_API=...`). Фронтенд отдавать статически (`python -m http.server 4176 --directory services/frontend`); CORS на backend (`CORS_ORIGIN`).
6. Для проверки без ключа/сети: `LLM_MOCK=1` (явно обозначенный мок). Реальный вызов DeepSeek проверять отдельно с локальным ключом; **без него не утверждать, что живая интеграция проверена**.
7. Ранее раскрытый в чате ключ **отозвать**; новый задавать локально через окружение; в чате запрашивать не нужно.

## Зависимости и потребители

- ID частей, от которых зависит модуль: фронтенд `project-design-screens` / `workspace-navigation` (`.mentor-body`), `workspace-theme`. **Не** требует остального backend.
- Переменные окружения (без секретов): `LLM_API_BASE_URL` (`https://api.deepseek.com`), `LLM_MODEL` (id из `/models`, по умолч. пусто → live 503), `LLM_API_KEY` (**секрет**, по умолч. пусто, не коммитится, не выводится), `LLM_MOCK`/`MENTOR_MOCK` (`1`/`true`, мок), `LLM_MAX_TOKENS` (`1024`), `PORT` (`4177`), `HOST` (`127.0.0.1`), `CORS_ORIGIN` (`*`). `.env.example` содержит пустые значения.
- Миграции: не применимо (хранилище не задействовано).
- Известные потребители: фронтенд `.mentor-body` (`screens.mjs`), `mentor-api.mjs`. Формат проекта `point.project.v1` **не** меняется.

## Проверка и передача

Команды (Node.js 24+; **в моей среде Node отсутствовал — прогнать локально**, не помечать непройденными как пройденные):

```bash
# backend-тесты с мок-провайдером (без ключа/сети)
node --test services/backend/server.test.mjs
# фронтенд-клиент
node --test services/frontend/mentor-api.test.mjs
# проверка каркаса репозитория
node scripts/check-repository.mjs
# (опционально) архивная SQLite-схема
node --test reference/legacy-prototype/test/schema.test.cjs
```

- **Ожидается:** все тесты `node:test` зелёные; мок `mode:"mock"`; нет утечки ключа/данных; проект не мутируется; ошибки → 502/503 без потери данных; `check-repository` OK.
- **Мок-провайдер:** `LLM_MOCK=1 node services/backend/server.mjs`, затем smoke фронтенда `services/frontend/smoke.playwright.js` + `navigation.smoke.playwright.js` + `motion/theme` (порт 4176 + backend 4177), как в `INTEGRATION.md` фронтенда (Playwright CLI только для QA).
- **Живой вызов DeepSeek (отдельно):** `LLM_API_KEY=... LLM_MODEL=<id из list-models> node services/backend/server.mjs`, `node services/backend/list-models.mjs`, `POST /api/mentor`, проверить `mode:"live"`. **Без ключа/сети этот пункт не считается пройденным.**
- Вручную собрано/проверено автором: см. PR. **Не заявляется**, что живая интеграция с DeepSeek проверена, пока не пройдено «Живой вызов».
- Связанные проверки не ломают `point.project.v1`, темы (`workspace-theme`), навигацию (`workspace-navigation`), ручное редактирование.

## Блокеры и следующий шаг

Живой вызов DeepSeek требует **локально**: Node 24 + `LLM_API_KEY` + `LLM_MODEL` (подтверждённый `/models`) + сеть; ключ задать окружением, **ранее раскрытый ключ отозвать**. В моей среде Node отсутствовал. Следующий шаг: прогнать тесты локально, затем отдельно проверить live.
