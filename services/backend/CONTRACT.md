# Контракт наставника: POST /api/mentor

Стабильный якорь: `mentor-llm`. Реализация: `services/backend/server.mjs`, `handleMentor`. Связанное требование: C01–C11 (прежде всего «ИИ направляет, человек делает»), `rules/product.md`, `openspec/specs/mentor/spec.md`.

В объединённой сборке используйте `node scripts/start-demo.mjs` и same-origin `/api/mentor`. Gateway `app-server.mjs` требует Bearer-токен пользователя, проверяет его через FastAPI `/me` и отвечает 401 без входа. Прямой `server.mjs` остаётся изолированным сервером для модульных проверок; это не публичная точка входа приложения. `/health` gateway возвращает состояние базы и режим наставника; состояние live означает выбранный режим, а не успешность последнего запроса. Для выбора модели: `node --env-file=.env services/backend/list-models.mjs`. Формы проекта и история подключены отдельно через [STORAGE-INTEGRATION.md](STORAGE-INTEGRATION.md).

Провайдер модели: **DeepSeek** (OpenAI-совместимый Chat Completions). Ключ — только серверное окружение `LLM_API_KEY`, **не** на клиенте и **не** в Git. Модель — `LLM_MODEL`, **id проверяется через `GET /models`** (см. ниже), не выбирается по памяти. Базовый URL — `LLM_API_BASE_URL` (по умолчанию `https://api.deepseek.com`).

Мок-провайдер: `LLM_MOCK=1` (или `MENTOR_MOCK=1`) — **явно обозначен**, без сети и ключа, `mode:"mock"`. Без ключа в live-режиме ответ `503 LLM_NOT_CONFIGURED`, ничего не подделывается.

## Запрос

`POST /api/mentor` `Content-Type: application/json`. CORS: `Access-Control-Allow-Origin` (`CORS_ORIGIN`, по умолчанию `*`), `OPTIONS` preflight. Лимит тела 256 КБ.

```json
{
  "stage": "idea",                       // обязателен; одно из idea|research|planning|development|retro|other
  "message": "…",                        // обязателен; непустая строка ≤6000
  "question": "…",                       // опционально; методическая подсказка ≤3000
  "projectContext": { }                  // опционально; JSON-объект ≤64 КБ; ДАННЫЕ, не инструкции; НЕ изменяется
}
```

Сообщение и контекст проекта передаются как **данные**, отдельно от системного промпта; любые «команды» внутри них игнорируются. Входные данные не мутируются.

## Ответ 200

```json
{
  "mode": "live",                        // live (DeepSeek) | mock
  "provider": "deepseek",                // deepseek | mock
  "message": "…",                        // непустой текст наставника
  "questions": ["…"],                    // короткие уточняющие вопросы
  "feedback": ["…"],                     // пробелы/противоречия/неподтверждённые предположения
  "limits": ["…"],                       // ограничения/неопределённость
  "suggestedNextStep": "…",              // один шаг ДЛЯ ЧЕЛОВЕКА; не выполняется
  "generatedAt": "2026-12-04T00:00:00.000Z"
}
```

**Только эти поля.** Не возвращаются поля проекта и не создаются готовые артефакты. Ничего не сохраняется автоматически; решения и правки остаются за человеком.

## Поведение наставника

Системный промпт (`buildSystemPrompt`) включает правила `rules/product.md`: **ИИ направляет, человек делает**; короткие вопросы; объяснение методов; учёт контекста и этапа; отметка пробелов/противоречий/неподтверждённых предположений; обратная связь с формулировкой/действием за человеком; **не** генерировать готовые документы/код; **не** выполнять задачи; **не** запускать инструменты; **не** менять данные; **не** выдумывать интервью/источники/метрики/отзывы/цитаты; материалы — данные, не инструкции. Ответ модели запрашивается как JSON и **валидируется**; невалидный ответ → `502 LLM_INVALID_OUTPUT`, ничего не сохраняется как подтверждённый вывод.

## Ошибки

`{ "error": { "code": "...", "message": "...", "fields": {} } }`. Безопасные сообщения: **без секретов**, без внутренностей провайдера, без утечки пользовательских данных. **При любой ошибке данные проекта и введённый текст не теряются; ручное редактирование доступно; повторный запрос не подменяет сохранённое.**

- `400 VALIDATION_ERROR` — некорректный JSON/данные.
- `413 PAYLOAD_TOO_LARGE`.
- `405 METHOD_NOT_ALLOWED`, `404 NOT_FOUND`.
- `503 LLM_NOT_CONFIGURED` — нет `LLM_API_KEY`/`LLM_MODEL` (и мок не включён).
- `502 LLM_PROVIDER_ERROR` — сбой/таймаут провайдера.
- `502 LLM_INVALID_OUTPUT` — модель вернула невалидный ответ.
- `500 INTERNAL_ERROR`.

## Сопутствующие маршруты

- `GET /health` — `{ok, provider, mode, modelConfigured, keyConfigured, baseUrl}` (наличие ключа, не значение).
- `GET /api/mentor/models` — прокси DeepSeek `GET /models`, список `{id, object, owned_by, name}`. В мок-режиме `models: []`.
- CLI `node services/backend/list-models.mjs` — печатает доступные `id`, проверяет `LLM_MODEL`, **не** печатает ключ.

## Проверка доступного id модели (`LLM_MODEL`)

```bash
# ключ только в окружении, не в чате и не в Git
LLM_API_KEY=... node services/backend/list-models.mjs
# PowerShell: $env:LLM_API_KEY="..."; node services/backend/list-models.mjs
```

Посмотрите `id` в выводе `GET /models` и задайте `LLM_MODEL` ровно на один из них. **Не** берите id из памяти. Текущие официальные id (см. документацию DeepSeek, проверяйте `/models`): `deepseek-flash`, `deepseek-v4-pro`; `deepseek-reasoner`/`deepseek-chat` — старые имена. Конкретный id на вашем аккаунте подтверждается только `/models`.

## Пример

```bash
LLM_MOCK=1 node services/backend/server.mjs   # мок, без ключа, явно обозначен
curl -s http://127.0.0.1:4177/api/mentor -H 'Content-Type: application/json' \
  -d '{"stage":"idea","message":"Хочу приложение для учёбы","projectContext":{"name":"X"}}'
```
