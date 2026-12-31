# Steam Farmer

## Скачать / Download

Для Windows x64: скачайте EXE из [Releases](https://github.com/somelater/SteamFarmer/releases). Node.js отдельно не нужен.

For Windows x64: download an EXE from [Releases](https://github.com/somelater/SteamFarmer/releases). No separate Node.js installation is needed.


Windows app that farms Steam trading cards and playtime, and manages achievements.
Интерфейс: русский, українська, English.

**Features:** Farm cards in up to 32 games or one at a time; idle playtime with goals and schedules; manage achievements, browse your library and wishlist, switch accounts, and view statistics.

**Feedback / Обратная связь:** [Report a bug or suggest an idea / Сообщить об ошибке или предложить идею](https://github.com/somelater/SteamFarmer/issues).

![Overview](docs/overview.png)

## Возможности
- Карточки: до 32 игр одновременно или по одной, приоритет и чёрный список.
- Часы: до 32 игр, цели, наборы игр, расписание, таймер.
- Достижения: открытие и закрытие по одному или массово, постепенный режим, очередь сохраняется после перезапуска; игры со 100% и те, где открыть нельзя, пропускаются.
- Библиотека: цены, прогресс достижений, сортировки (в том числе по дате выхода и добавления), фильтры, категории и заметки, экспорт в CSV.
- Список желаемого: скидки, цель по цене с уведомлением, самая низкая замеченная цена, календарь выходов (список должен быть открыт).
- Друзья в игре: кто во что играет и какие из этих игр есть у вас.
- Примерная стоимость оставшихся карточек по ценам торговой площадки.
- Картинка библиотеки, чтобы поделиться с друзьями.
- Несколько аккаунтов с переключением (одновременно фармит один).
- «Во что поиграть»: случайный выбор, запуск игры, отметки прохождения, сводка по библиотеке.
- Статистика, уведомления, мини-окно поверх всех окон, автообновление.
- Восемь спокойных тем, у каждой своя картинка.

![Library](docs/library.png)

## Установка
Скачайте `SteamFarmer-Setup-x.y.z.exe` из раздела **Releases**, запустите и войдите по QR-коду через мобильный Steam.
Программа не подписана сертификатом, поэтому SmartScreen может предупредить: «Подробнее» → «Выполнить в любом случае».

## Важно / Disclaimer
- Автоматический фарм и изменение достижений нарушают Steam Subscriber Agreement. Используйте на свой риск.
- Проект не связан с Valve. Steam является товарным знаком Valve Corporation.
- Токен входа хранится локально в `%APPDATA%\SteamFarmer` и зашифрован средствами Windows. Никому не передавайте эту папку.

## Разработка
Node.js 22.12+: `npm ci`, `npm start`, `npm test`. `npm run build` собирает установщик в `dist/`.

## Новый релиз
1. Поднимите `version` в `package.json` и `package-lock.json` (`npm version patch --no-git-tag-version`).
2. Закоммитьте и создайте тег `vX.Y.Z` с тем же номером.
3. Отправьте тег на GitHub: Actions соберёт установщик и опубликует релиз.

Автообновление работает, только если репозиторий публичный, и только в установщике из Releases: локальная сборка через `build.bat` обновляется вручную.

## License
MIT, см. `LICENSE`. Сторонние материалы: `THIRD-PARTY-NOTICES.md`.
