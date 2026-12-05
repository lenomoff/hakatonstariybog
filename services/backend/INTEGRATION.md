# mentor-llm и integrated-demo

## mentor-llm

Стабильный ID: `mentor-llm`. Точка входа: `server.mjs` → `handleMentor`, вызывается через `app-server.mjs`. [Общий контракт](CONTRACT.md). Вход — stage/message/question/projectContext; выход — message/questions/feedback/limits/suggestedNextStep и происхождение mode/provider/generatedAt. Ошибки 400/413/502/503 описаны в контракте; gateway дополнительно требует Bearer и возвращает 401 без входа.

Фронтенд: `mentor-api.mjs` → `askMentor`, `.mentor-body` в `screens.mjs`. Используется same-origin `/api/mentor`, токен пользователя берётся из аккаунта. Ключ DeepSeek только в серверном окружении. Для настройки: `LLM_API_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`. `.env` загружается общим launcher; ключ не логируется. `LLM_MOCK=1` или `--mock` явно включает учебный мок.

Система не меняет поля проекта ответом модели. Диалог хранится отдельно, с отметкой live/mock, как неподтверждённая обратная связь. Текущий контекст проекта отправляется как данные; учебные материалы дизайнера не отправляются как исследования команды. История чата ещё не включается в контекст модели.

Проверка 04.12.2026: 14 тестов ядра/HTTP/выхода наставника, 4 клиента, 1 gateway; сквозной запрос из Chromium получил `mode=live`, `provider=deepseek`. `/models` подтвердил `deepseek-flash`. В браузере проверены ошибка провайдера без потери текста и неизменность проекта. Это техническая проверка на синтетических данных.

## integrated-demo

Стабильный ID: `integrated-demo`. Точки входа: `scripts/start-demo.mjs` и `app-server.mjs` → `createAppServer`. Требования C01/C02/C05/C11, техническая основа остальных этапов, не их полная реализация.

Подключение выполнено: launcher поднимает FastAPI на loopback 4181 и gateway на 4182; frontend получает API с того же origin. Маршруты: `/api/storage/*` → FastAPI без префикса, `/api/mentor` → существующий наставник после проверки `/me`, `/health` → состояние базы/режим. Статика ограничена каталогом frontend и типами HTML/CSS/JS/MJS/SVG; `.env` не раздаётся.

Для запуска следующему ИИ не нужны новые импорты: [RUN-DEMO.md](../../RUN-DEMO.md), `.env.example`, `requirements.txt`. Node 24, Python 3.13, созданная `.venv`; переменные портов `POINT_PORT`/`STORAGE_PORT`. База и JWT-секрет локальные в ignored `data/`. Занятые порты приводят к явной ошибке. Проверки storage и поведение API: [STORAGE-INTEGRATION.md](STORAGE-INTEGRATION.md).

Проверка: `node --test services/backend/app-server.test.mjs` (раздача интерфейса, запрет `.env`, авторизация и мок-наставник), затем браузерный `services/frontend/integration.smoke.playwright.js` на live-сервере. Проверены создание и сохранение всех полей, reload без sessionStorage, повторный вход, история, сбои базы/провайдера, live DeepSeek, Back, тема и ширины 1440/1024/390/320. Safari, реальные телефоны, Docker, deployment и конфликты одновременных правок не проверены.

Для короткого диалога в DeepSeek явно отключён thinking, бюджет ответа — 2048 токенов. Пустой и обрезанный ответ отклоняются с безопасной ошибкой. Настройка соответствует [Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode/) и [JSON Output](https://api-docs.deepseek.com/guides/json_mode/). При повторной live-проверке до исправления один ответ не прошёл JSON-валидацию; фиктивный успех не показывался.
