# Промпт: 3D-логотип Figma, появляющийся облаком точек

Отдельный промпт для раздела «Сканирование / 3D-модель». Заменяет мавзолей из референса. Подходит и для генерации кадра, и как бриф для анимации.

## Основной промпт, английский

> Cinematic high-detail 3D product render: the Figma logo materializing from a cloud of glowing particles. The classic Figma mark built as five extruded, beveled, glossy tiles, slightly separated and floating in space: a red-orange circle, a soft orange square, a purple rounded rectangle, a cyan-blue square and a green pill. Thousands of tiny luminous dots in cyan `#6FDCEC` and gold `#F2C14E` swirl around the tiles; some dots are still converging onto the surfaces while the logo progressively solidifies, like a 3D scanner assembling a model point by point. A thin horizontal scan beam sweeps across the object with soft bloom. Dark technical stage: deep navy background with a radial gradient from `#04101D` to `#071D33`, a faint cyan grid of 40 px lines masked by a radial vignette. Minimal abstract monospaced HUD marks in the corners, no readable words. Three-quarter perspective view, slightly above the object, dramatic rim light, crisp focus on the logo, clean negative space, Octane render, Unreal Engine 5, 8k, sharp, product visualization.

## Негативный промпт, английский

> steppe, grass, horses, birds, mountains, sunset, desert, mausoleum, mosque, historical architecture, ethnicity, people, faces, hands, clutter, extra objects, cartoon, flat 2D, low resolution, blurry, noisy, distorted logo, wrong logo, readable text, watermark, signature

## Параметры генерации

- Соотношение сторон: `16:9` для основного кадра сцены, `4:3` для варианта в узкой панели.
- Стиль: product visualization, реальный рендер, без иллюстративности.
- Освещение: контровой свет по краям блоков, мягкий bloom у точек.
- Фон: только градиент и сетка, без пейзажа и декора.

## Как объект должен появляться, если промпт идёт в реализацию

1. Старт: пустая сцена, видно только сетку и HUD.
2. Первая фаза: точки выстраивают каркас будущего логотипа, без твёрдой геометрии.
3. Вторая фаза: луч сканирования пробегает сверху вниз, за ним точки уплотняются и превращаются в пять объёмных блоков Figma.
4. Третья фаза: модель вращается мышью или пальцем, переключатель «модель / облако точек» показывает или твёрдую поверхность, или только облако.
5. Кнопка «Сканировать» запускает цикл заново; счётчик точек в HUD растёт вместе с заполнением модели.

## Цвета логотипа

| Блок | HEX |
|---|---|
| Красный круг | `#F24E1E` |
| Оранжевый квадрат | `#FF7262` |
| Фиолетовый скруглённый прямоугольник | `#A259FF` |
| Голубой квадрат | `#1ABCFE` |
| Зелёный овал | `#0ACF83` |

Окружение остаётся из палитры сайта: фон `#04101D` → `#071D33`, сетка `rgba(111,220,236,0.06)`, точки `#6FDCEC` и `#F2C14E`, HUD моноширинный 12 px с трекингом `0.08em`.
