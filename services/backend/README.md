# Backend: хранение и наставник

Telegram-уведомления о заданиях, дедлайнах и призыве тимлида: [подключение, API, проверки и ограничения](TELEGRAM-INTEGRATION.md). Без секрета `TELEGRAM_BOT_TOKEN` доставка выключена; бот не создаётся автоматически.

Общий запуск — из корня: `node scripts/start-demo.mjs`. Установка Python-зависимостей, настройка `.env` и полный сценарий: [RUN-DEMO.md](../../RUN-DEMO.md).

Для показа на другом Windows x64 без установки Node/Python подготовлен [переносимый комплект](../../docs/PORTABLE-DEMO.md): распаковать ZIP и открыть `START-ARCANUM.cmd`. Без ключа доступны формы и база, наставник отмечается как ненастроенный.

- FastAPI (`main.py`), SQLAlchemy, SQLite: авторизация, проекты, workspace, чат, Canvas, задачи, спринты и участники. [Контракт хранения](STORAGE-INTEGRATION.md).
- Node.js 24 (`server.mjs`, `mentor.mjs`, `provider-deepseek.mjs`): наставник DeepSeek, явный мок и проверка схемы. [Контракт наставника](CONTRACT.md).
- `app-server.mjs`: общий origin, раздача только frontend, прокси базы и проверка токена перед запросом наставника.
- `collaboration.py`, `team-assistant.mjs`: роли проекта, назначение задач/сроков, личный кабинет, общий и личный чат, общая доска и личный наставник. [Контракт командного пространства](TEAM-INTEGRATION.md). Для команды в одной сети: `node scripts/start-demo.mjs --lan`.

`app.db` из ветки команды не переносится. Новая база создаётся в `data/pdlc.db`, секрет JWT — `data/auth-secret`; оба исключены из Git. Нет npm-зависимостей. Не запускайте прямой `server.mjs` вместо общего приложения, если нужен вход и сохранение.

Проверки: `node --test services/backend/server.test.mjs services/backend/provider-output.test.mjs services/backend/app-server.test.mjs services/frontend/mentor-api.test.mjs`; `.\.venv\Scripts\python.exe -m unittest discover -s services/backend -p test_storage.py -v` из корня. Моки не доказывают работу DeepSeek; сквозной live-запрос проверяется отдельно.

Голосовые переговоры: [meeting-voice](VOICE-INTEGRATION.md), `voice_chat.py → router`. Из `services/backend`: `../../.venv/Scripts/python.exe -m unittest test_voice_chat.py`. Только изолированная база теста; внешний TURN и телефоны проверяются отдельно.
