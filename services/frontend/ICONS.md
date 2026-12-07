# INTEGRATION: home-screen-icons

Иконки для ручного добавления ARCANUM на домашний экран iOS/Android и аватара Telegram. Во всех восьми HTML-входах: favicon PNG 192, apple-touch-icon PNG 180, manifest.webmanifest и apple-mobile-web-app-title/capable. Manifest: name/short_name ARCANUM, scope/id `/`, start_url `/personal.html`, standalone, PNG 192 и 512 (any/maskable). Авторизация и API остаются обычными. Service worker/offline не добавлялись; наличие иконки не обещает работу без интернета.

Файлы: `assets/icons/arcanum-180.png`, `arcanum-192.png`, `arcanum-512.png`. Последний подходит для Telegram: в @BotFather выполнить `/setuserpic`, выбрать своего бота и загрузить PNG. Аватар бота не меняется автоматически при deployment сайта. Основной логотип в шапке не заменён.

Подключение в коде уже выполнено. `app-server.mjs` безопасно раздаёт PNG с image/png и manifest с application/manifest+json; прежний запрет раздачи backend/.env сохранён. `scripts/package-amvera.py` включает manifest и PNG в архив и проверяет их наличие. Миграций и новых секретов нет.

На iPhone: Safari → Поделиться → На экран «Домой». На Android: меню браузера → Добавить на главный экран / Установить. Ранее созданный ярлык может сохранять старую картинку; удалить только ярлык и добавить заново. Это не удаляет аккаунт или серверные проекты. Реальная установка на iPhone/Android не проверялась: проверены метаданные, HTTP-типы, PNG-байты и точные размеры 180/192/512, декодирование в Chromium, manifest и навигация.

Проверки: `node --test services/backend/app-server.test.mjs` (включает все 8 HTML-входов); общий Node-прогон 29/29. Chromium-сценарий review-link и размеров в `output/review-icons.smoke.js`, снимок `output/brand/review-link-mobile.png`. Production restart smoke проходит. Интеграционный реестр: docs/INTEGRATIONS.md; облачный статус: docs/AMVERA.md.

## Происхождение изображения

Сгенерировано встроенным Imagegen по существующему логотипу ARCANUM 07.12, затем технически экспортировано в PNG 180/192/512 без изменения рисунка. Оригинал сохранён в `output/brand/ARCANUM-telegram-original.png`. Для установки аватара используйте публичный PNG 512. Итоговый промпт:

> Create one finished square app icon and Telegram bot avatar for ARCANUM, using the reference solely for brand identity: two ancient Greek philosophers facing one another, actively debating with expressive hand gestures, one four-point gold star centered above their debate. Refine them into a bold clear symmetrical ivory bas-relief emblem / clean classical engraving silhouette, minimal internal detail so it is readable at 48px. Solid deep midnight blue background #102a3a, subtle liquid glass depth, warm ivory figures and tiny muted gold star. Icon fills central 72% of a square; all heads, hands, star contained in central circular safe zone. No text, no letters, no watermark, no frame, no pre-rounded corners. Must be visually crisp, thoughtful and premium, not a photograph or a mockup. Output a single opaque square icon.
