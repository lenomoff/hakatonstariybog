# Backend: хранение и наставник

Общий запуск — из корня: `node scripts/start-demo.mjs`. Установка Python-зависимостей, настройка `.env` и полный сценарий: [RUN-DEMO.md](../../RUN-DEMO.md).

- FastAPI (`main.py`), SQLAlchemy, SQLite: авторизация, проекты, workspace, чат, Canvas, задачи, спринты и участники. [Контракт хранения](STORAGE-INTEGRATION.md).
- Node.js 24 (`server.mjs`, `mentor.mjs`, `provider-deepseek.mjs`): наставник DeepSeek, явный мок и проверка схемы. [Контракт наставника](CONTRACT.md).
- `app-server.mjs`: общий origin, раздача только frontend, прокси базы и проверка токена перед запросом наставника.

`app.db` из ветки команды не переносится. Новая база создаётся в `data/pdlc.db`, секрет JWT — `data/auth-secret`; оба исключены из Git. Нет npm-зависимостей. Не запускайте прямой `server.mjs` вместо общего приложения, если нужен вход и сохранение.

Проверки: `node --test services/backend/server.test.mjs services/backend/provider-output.test.mjs services/backend/app-server.test.mjs services/frontend/mentor-api.test.mjs`; `.\.venv\Scripts\python.exe -m unittest discover -s services/backend -p test_storage.py -v` из корня. Моки не доказывают работу DeepSeek; сквозной live-запрос проверяется отдельно.
