# Интерактивная презентация «Программное обеспечение»

Статический многостраничный проект на Vite, HTML, CSS и JavaScript. Backend не требуется (живой мастер-класс работает через Firebase Realtime Database).

## Локальный запуск

Требуется Node.js 20 или новее.

```bash
npm install
npm run dev
```

Vite выведет локальный адрес проекта в терминал.

## Продакшен-сборка

```bash
npm run build
```

Готовые файлы появятся в `dist/`:

```text
dist/
  assets/
  index.html
  robots.txt
  speech.html
```

Проверить собранную версию локально:

```bash
npm run preview
```

## Публикация на Vercel

### Через сайт Vercel

1. Загрузите проект в репозиторий GitHub, GitLab или Bitbucket.
2. Откройте [vercel.com](https://vercel.com).
3. Нажмите **New Project**.
4. Импортируйте репозиторий проекта.
5. Vercel автоматически определит Vite, команду `npm run build` и каталог `dist`.
6. Нажмите **Deploy**.

### Из локальной папки

```bash
npx vercel
```

При первом запуске подтвердите настройки проекта. Для продакшен-публикации выполните:

```bash
npx vercel --prod
```

## Структура

- `index.html`: интерактивная презентация.
- `speech.html`: текст выступления с пятью блоками и таймингами.
- `src/data.js`: русские и казахские тексты.
- `src/main.js`: навигация, конструктор, canvas-сцены и переключатели.
- `src/styles.css`: темы и адаптивные стили.
- `admin.html`, `src/live/`: живой мастер-класс и пульт ведущего, см. [README-LIVE.md](README-LIVE.md).
