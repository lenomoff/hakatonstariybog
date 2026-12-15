# pdlc-backend-api-v1 и project-storage

Источник API: `feature/local-chat-storage`, cf7b766. Точка входа: `services/backend/main.py` → `app`; модели — `models.py`, `workspace.py`, подключение — `database.py`. Существующие маршруты авторизации/проектов/Canvas/чата/задач/спринтов/участников сохранены. При интеграции добавлены проверки доступа на всех проектных маршрутах, переменная секрета JWT и атомарное сохранение полной формы.

## Контракт

- `POST /register` JSON `{name,username,password}` → `{id,username}`. Логин 3–100 латинских букв/цифр/`_.-`, пароль 8+ символов, максимум 72 UTF-8 байта. Дубликат 400, валидация 422.
- `POST /token` form-urlencoded `username`, `password` → `{access_token,token_type:"bearer"}`; ошибка 401.
- `GET /me` → `{id,name,username}`, нужен `Authorization: Bearer ...`.
- `GET /projects/` → `[{id,title,owner_id}]`, только доступные пользователю.
- `POST /projects/` JSON `{title,description,workspace?}` → `{id,title}`. Если workspace указан, проект, владелец и все поля формы сохраняются одной транзакцией.
- `GET /projects/{id}/workspace` → полная модель интерфейса `{name,idea,demo,answers:[string,string,string],hypotheses:[{text,confirm,reject}],questions:string[],audience}`.
- `PUT /projects/{id}/workspace` принимает ту же модель и возвращает сохранённую. Не принимает учебный пример `demo:true`, лишние поля и невалидные размеры/типы (422).
- `GET/POST /projects/{id}/chat`: запись `{sender,text}`, чтение `[{sender,text}]` в порядке ID. UI использует `user`, `mentor:live`, `mentor:mock`; история — данные, не подтверждённые выводы.
- Сохранены `GET/POST /projects/{id}/canvas`, `/tasks`, `/sprints`, `/members`. Участников добавляет владелец; спринт задачи должен принадлежать этому же проекту.
- `GET /health` → `{ok:true,storage:"database"}`.

Нет токена → 401, неизвестный проект → 404, чужой проект → 403. Владелец и участники могут читать/редактировать проект. Все проектные API проходят `project_user`; роли пока не задают детальные права редактирования.

## Подключение

Стабильные ID: `pdlc-backend-api-v1` (существующий backend) и `project-storage` (полное состояние существующих форм). Маркеры в `main.py`, `workspace.py`, frontend `project-api.mjs`.

Браузер обращается через `/api/storage` на общем origin, не напрямую на 4181. `project-api.mjs`: `persistProject`, `openProject`, `listProjects`, `signIn`, `signOut`, `chatHistory`, `saveChat`; `screens.mjs` ожидает успешное сохранение перед переходом. При ошибке черновик остаётся в форме; подтверждённый проект не заменяется. `sessionStorage` — необязательный кэш, база остаётся источником данных. Новый проект не удаляет старый.

`Project.title/description` хранят имя/идею; одна строка `workspace_states.payload` хранит остальные поля UI. Отдельная таблица добавляется через `create_all`, существующие таблицы не пересоздаются. `data/pdlc.db` — новая локальная база; архивный `app.db` не импортируется. Схема старой произвольной внешней базы не мигрируется автоматически. Переменные: `DATABASE_URL` (по умолчанию локальная SQLite), `AUTH_SECRET` (или сохранённый launcher секрет из `data/auth-secret`).

Проверка 04.12.2026: 4 unittest на временной SQLite: все поля/reopen, запрет чужих чтений/записей на 6 ресурсах, участие/чат, отклонение некорректного обновления без изменения прежней записи. Браузер: регистрация → ИКР → исследование → live-наставник → удаление sessionStorage/reload → повторный вход и восстановление чата. [Команды](../../RUN-DEMO.md).

Одновременное редактирование пока использует последнее сохранение; разрешения конфликтов нет. API следующих этапов сохранены, отдельных экранов пока нет. PostgreSQL и production deployment не проверены.

Обновление 05.12.2026: настройки, роли, tasks, личный кабинет, чат и доска подключены через [team-workspace](TEAM-INTEGRATION.md). Task-поля расширены аддитивной миграцией без сброса строк. Старые GET/POST tasks теперь возвращают полную модель, POST members обновляет роль существующего участника и возвращает status saved. Конфликты доски защищены версиями; сохранение прежних исследовательских форм по-прежнему использует последнее подтверждённое сохранение. Экраны Canvas/спринтов ещё не готовы.
