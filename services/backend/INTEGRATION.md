### Якорь интеграции: `pdlc-backend-api-v1`

- **ID:** `pdlc-backend-api-v1`
- **Точка входа:** `main.py` (`app = FastAPI(...)`), модели в `models.py`
- **Контракт:**
  - Auth: `POST /register`, `POST /token`
  - Projects: `GET /projects/`, `POST /projects/`
  - Workspace: `GET/POST /projects/{project_id}/chat`, `canvas`, `sprints`, `tasks`, `members`
- **Подключение и запуск:** `uvicorn main:app --reload` (Swagger UI доступен на `/docs`)
- **Проверка:** прогнаны сценарии регистрации, авторизации (`Bearer` / OAuth2), создания проекта, чата, Canvas, спринтов, задач и участников в Swagger UI