# Единый локальный запуск

Node.js 24+ и Python 3.13 (проверено на Windows PowerShell). Интерфейс Liquid Glass сохранён.

Из корня репозитория один раз:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r services/backend/requirements.txt
```

Если `.env` уже существует, сохраните его. Иначе скопируйте `.env.example` в `.env` и задайте `LLM_API_KEY` только в локальном файле. Переменные находятся на отдельных строках. Ключ не отправляется в браузер.

```powershell
node --env-file=.env services/backend/list-models.mjs
node scripts/start-demo.mjs
```

Открыть [http://127.0.0.1:4182/](http://127.0.0.1:4182/). Зарегистрироваться: имя, логин латиницей (от 3 символов), пароль от 8 символов и до 72 байт UTF-8. Создать собственный проект, подтвердить три ответа, заполнить и сохранить план исследования. Задать вопрос в панели тренера. После перезагрузки и повторного входа проект и диалог доступны из базы.

Одна команда запускает FastAPI на `127.0.0.1:4181` и Node на `127.0.0.1:4182`. Node раздаёт только `services/frontend`, проксирует `/api/storage/*` в FastAPI и обслуживает защищённый `/api/mentor`. Для браузера это один origin. Старый статический предпросмотр на 4180 не останавливается.

`data/pdlc.db` — новая локальная SQLite-база. Присланный в ветке `app.db` не копируется и не перезаписывается. `data/auth-secret` создаётся один раз; сохраняйте его между запусками, иначе старые токены станут недействительными. Эти файлы и `.env` исключены из Git. `AUTH_SECRET` можно задать через серверное окружение вместо файла. `DATABASE_URL` задаёт другую базу; схемы PostgreSQL отдельно не проверены.

Для демонстрации без провайдера:

```powershell
node scripts/start-demo.mjs --mock
```

Мок явно отмечен и не является ответом DeepSeek. Для возвращения в live остановите процесс (Ctrl+C), убедитесь, что в `.env` `LLM_MOCK=0`, и запустите без `--mock`. Порты можно изменить через `POINT_PORT` и `STORAGE_PORT` в `.env`; занятый порт вызывает ошибку, а не подключение к чужому процессу.

## Проверки

```powershell
node --test services/backend/server.test.mjs services/backend/provider-output.test.mjs services/backend/app-server.test.mjs services/frontend/mentor-api.test.mjs
.\.venv\Scripts\python.exe -m unittest discover -s services/backend -p test_storage.py -v
node scripts/check-repository.mjs
```

Браузерная проверка требует работающего live-сервера и делает один платный запрос к модели. Создаёт явно помеченный QA-аккаунт и синтетический проект; это не пользовательское исследование:

```powershell
npx --yes --package @playwright/cli playwright-cli --session=pdlc-integration open http://127.0.0.1:4182/
npx --yes --package @playwright/cli playwright-cli --session=pdlc-integration run-code --filename=services/frontend/integration.smoke.playwright.js
npx --yes --package @playwright/cli playwright-cli --session=pdlc-integration eval 'sessionStorage.getItem("point.integration.result")'
```

При ошибке сохранения серверная запись остаётся прежней, текст остаётся в форме и требуется повторить сохранение. Автосинхронизации черновиков нет. Ответ наставника не меняет проект; история чата хранится отдельно и содержит происхождение live/mock. История не является подтверждённым исследованием. Каждый запрос к модели пока независимый: передаются текущий вопрос и сохранённый контекст, не весь предыдущий диалог.

Собраны существующие экраны: обзор, проект, ИКР, план исследования и диалог. Экраны следующих этапов PDLC, разрешение одновременного редактирования, восстановление пароля, deployment, Docker и реальные мобильные браузеры в этой сборке не реализованы/не проверены. API задач, Canvas и спринтов команды сохранён, но отдельных экранов для него пока нет. Локальный запуск не является production deployment.
