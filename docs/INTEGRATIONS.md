# Реестр интеграций

Локальная объединённая сборка: [RUN-DEMO.md](../RUN-DEMO.md). Основа — существующие ветки Liquid Glass, DeepSeek-наставника и FastAPI-хранилища. Один интерфейс, один origin, база вместо обязательного sessionStorage. Новые части оформляются по [правилам передачи](../rules/ai-workflow.md).

| ID | Назначение | Якорь INTEGRATION.md | Точка входа | Зависит от | Статус |
| --- | --- | --- | --- | --- | --- |
| project-design-screens | Обзор, создание, ручной ИКР и исследование | [Frontend](../services/frontend/INTEGRATION.md) | services/frontend/index.html → screens.mjs | project-storage, integrated-demo | Подключено; Chromium, серверное сохранение проверено |
| liquid-glass-variant | Визуальный вариант интерфейса | [Glass](../services/frontend/GLASS-VARIANT.md) | glass-effects.mjs → attachGlass(), glass.css | project-design-screens | Подключено; Chromium; базовый вариант сохранён в отдельной ветке |
| workspace-theme | Системная/ручная тема | [Тема](../services/frontend/THEME.md) | theme.js, theme.css | localStorage | Подключено; 5 экранов × 4 ширины Chromium |
| workspace-navigation | Постоянная оболочка, History API, защита черновика | [Навигация](../services/frontend/INTEGRATION.md#workspace-navigation) | screens.mjs → navigate / renderPage | project-design-screens | Подключено; Back, сохранение перед переходом и тема проверены |
| pdlc-backend-api-v1 | Аккаунты, проекты, участники, чат, API Canvas/задач/спринтов | [Storage](../services/backend/STORAGE-INTEGRATION.md) | services/backend/main.py → app, project_user | FastAPI, SQLAlchemy, SQLite, JWT | Подключено; авторизация и доступ проверены; следующие экраны ещё отсутствуют |
| project-storage | Полная модель форм, список/выбор проектов и восстановление | [Storage](../services/backend/STORAGE-INTEGRATION.md) | main.py → get_workspace / put_workspace; frontend/project-api.mjs → persistProject | pdlc-backend-api-v1 | Подключено; 4 storage-теста, browser save/reload/login/errors |
| mentor-llm | Наставник DeepSeek и явный мок | [Наставник](../services/backend/INTEGRATION.md) | server.mjs → handleMentor; mentor-api.mjs → askMentor | DeepSeek, серверный ключ, аккаунт через gateway | Подключено; /models и live DeepSeek из Chromium проверены, тестовые данные |
| integrated-demo | Общий запуск и same-origin соединение частей | [Сборка](../services/backend/INTEGRATION.md#integrated-demo) | scripts/start-demo.mjs; app-server.mjs → createAppServer | все части выше, Node 24, Python 3.13 | Подключено локально; HTTP gateway test и сквозной Chromium smoke |
| arcanum-motion | Мягкая светлая тема, вход с логотипом, полоса темы, фоновое стекло и индикатор меню | [Визуальный слой](../services/frontend/ARCANUM-MOTION.md) | arcanum-motion.mjs → mountArcanumMotion; arcanum-motion.css последним | workspace-theme, workspace-navigation, liquid-glass-variant | Подключено; Chromium smoke 1440/1024/390/320 и reduced motion проверены; передача в integration/demo, PR #5 |

Статусы отражают локальные проверки 04.12.2026, не deployment и не полное покрытие кейса. Данные QA синтетические. Все ограничения и команды находятся в якорях. Наличие API будущих этапов не означает готовность их экранов. Исходные ветки не удаляются, `main` не изменяется этой локальной сборкой.
