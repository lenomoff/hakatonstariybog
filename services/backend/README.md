# Backend

**Реализовано минимально (якорь `mentor-llm`):** Node.js 24 + встроенный `node:http`, **без зависимостей**. `POST /api/mentor` — диалог наставника с LLM (**DeepSeek**). Наставник возвращает вопросы, объяснения и обратную связь; **автоматического исполнения задач нет, готовые артефакты не создаются, данные проекта не меняются**. Ключи модели остаются **на сервере** (`LLM_API_KEY`, не в Git/на клиенте). 

Остальное **не** реализовано: проекты и участники, контроль доступа, сохранение и версии, материалы исследований, задачи/спринты/встречи, отдельный контекст проекта, персистентность. Эта задача — только `mentor-llm`.

## Запуск

```bash
# Node.js 24+, без npm-зависимостей
node services/backend/server.mjs            # PORT по умолчанию 4177
```

Контракт: [CONTRACT.md](CONTRACT.md). Якорь: [INTEGRATION.md](INTEGRATION.md) (`INTEGRATION: mentor-llm`).

## Окружение (секреты не коммитятся; `.env.example` — пустой шаблон)

- `LLM_API_KEY` — **секрет DeepSeek, только серверное окружение**, не в чат/код/Git; **ранее раскрытый ключ отозвать**.
- `LLM_API_BASE_URL=https://api.deepseek.com`
- `LLM_MODEL` — **id модели; проверить через `GET /models`, не по памяти** (`node services/backend/list-models.mjs`).
- `LLM_MOCK=1` — **явно обозначенный мок-провайдер** (без ключа/сети, `mode:"mock"`); живой вызов проверяется отдельно.
- `LLM_MAX_TOKENS`, `PORT`, `HOST`, `CORS_ORIGIN`.

## Проверки

```bash
node --test services/backend/server.test.mjs        # мок-провайдер, без ключа
node services/backend/list-models.mjs               # доступные id модели (нужен LLM_API_KEY)
node scripts/check-repository.mjs
```
