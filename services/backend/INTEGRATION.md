# Якорь интеграции: backend-api

## ID
`backend-api`

## Точка входа
- Файл: `services/backend/main.py`
- Переменная приложения: `app`

## Запуск
Из папки `services/backend` выполнить:
`uvicorn main:app --reload`

Адрес сервера: http://127.0.0.1:8000
Документация (Swagger): http://127.0.0.1:8000/docs

## Контракт API

### GET /health
Проверка работы сервера.
Ответ: `{"status": "ok", "message": "Бэкенд работает!"}`

### POST /projects/
Создать проект.
Тело запроса: `{"title": "Название", "description": "Описание"}`
Ответ: `{"id": 1, "title": "Название"}`

### GET /projects/
Получить список проектов.
Ответ: `[{"id": 1, "title": "Название", "description": "Описание"}]`

### POST /projects/{project_id}/chat
Сохранить сообщение в чат проекта.
Тело запроса: `{"sender": "user", "text": "Текст"}`
Ответ: `{"status": "saved", "message_id": 1}`

### GET /projects/{project_id}/chat
Получить историю чата проекта.
Ответ: `[{"sender": "user", "text": "Текст", "time": "2026-12-04T14:31:56"}]`

## Зависимости
`fastapi`, `uvicorn`, `sqlalchemy`
Установка: `pip install fastapi uvicorn sqlalchemy`

## Проверка
Сервер запущен, все эндпоинты протестированы через Swagger UI.
Создание проекта и сохранение сообщения возвращают 200 OK.
Данные сохраняются в SQLite и корректно читаются обратно.