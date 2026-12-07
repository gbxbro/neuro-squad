# UI Refactoring Spec: Airy Cyber-Atelier Design System

## 1. Цель и контекст
Провести поэтапный визуальный рефакторинг существующего интерфейса AI-оркестратора с переходом на единую дизайн-систему **Airy Cyber-Atelier** на базе **shadcn/ui** и **Tailwind CSS**.

**Критические ограничения при рефакторинге:**
- **Не ломать бизнес-логику:** API-запросы, стейт-менеджмент, валидация форм, роутинг и существующие контракты данных должны остаться без регрессий.
- **Поэтапное выполнение:** выполнять строго по фазам. После завершения каждой фазы запускать проверку типов (`tsc --noEmit`), линтер и сборку, затем фиксировать результат и переходить к следующему этапу.
- **Никаких «полупереписанных» экранов:** на этапе рефакторинга shared-компонентов сохранять обратную совместимость пропсов (или явно мигрировать все места использования в рамках этапа).

---

## 2. Визуальное направление (правило 85 / 15)
- **85% — Spatial Luxury Showroom:** много «воздуха», светлая студийная база (и премиальный матовый графит в тёмной теме), полупрозрачное стекло (`frosted glass`), плавающие bento-карточки, pill-навигация и строгий контраст основных действий.
- **15% — Нейросетевой пиксель-тех:** тончайшая точечная сетка фона, пиксельная микро-типографика только для служебных индексов, сегментированные пиксельные индикаторы (`PixelMeter`) и минимальные чертёжные акценты (`+`, `1px` выноски). Ориентиры: *Nothing OS (Light/Dark) × Teenage Engineering × Arknights: Endfield*.
- **Антипаттерны (запрещено):** кислотный неон, тяжёлые `box-shadow` glow, перегруженные 8-битные рамки, агрессивные градиенты.
- РЕФЕРЕНС ("/assets/ref.jpg") Картинка с сайтом — это только визуальный референс (плотность стекла, количество «воздуха», скругления bento-карточек и pill-табов, чистота типографики).
Палитру (включая dark mode), пиксельные микро-детали и структуру компонентов бери строго из spec.md.
Картинку с аниме-персонажем используй как временный ассет для ModelSelect.

---

## 3. Шрифты и типографика
Подключить шрифты в корневом layout и привязать к CSS-переменным Tailwind:

| Переменная | Основной шрифт | Fallback | Применение |
| :--- | :--- | :--- | :--- |
| `--font-sans` | `Geist Sans` | `Plus Jakarta Sans`, `Manrope` | Основной UI, заголовки (`tracking-tight`), контролы |
| `--font-mono` | `Geist Mono` | `JetBrains Mono` | Метрики, цены за токены, latency, контекст (всегда `tabular-nums`) |
| `--font-pixel` | `Geist Pixel` | `Silkscreen`, `Pixelify Sans` | **Строго микро-элементы:** индексы (`UNIT // 01`), статусы (`READY`, `ONLINE`), бейджи ролей (`10px–12px`, `uppercase`) |

---

## 4. Цветовая палитра (Light & Dark + Dynamic Model Accent)

Динамические переменные `--model-accent*` вынесены отдельно для будущей автосмены палитры под разных аниме-персонажей. Дефолтные значения настроены под текущий плейсхолдер персонажа (ледяной циан + пастельный сакура-розовый).

> Агент должен проверить версию Tailwind в проекте (v3 `tailwind.config.*` или v4 `@theme inline` в `globals.css`) и адаптировать синтаксис подключения переменных под текущую конфигурацию.

```css
@layer base {
  :root {
    /* Showroom Light */
    --background: 220 20% 94%;        /* #ECEFF4 */
    --foreground: 220 16% 8%;         /* #111317 */
    --card: 0 0% 100%;
    --card-foreground: 220 16% 8%;
    --popover: 0 0% 100%;
    --popover-foreground: 220 16% 8%;
    --primary: 220 16% 8%;            /* #111317 */
    --primary-foreground: 0 0% 98%;
    --secondary: 220 14% 90%;
    --secondary-foreground: 220 16% 14%;
    --muted: 220 14% 91%;
    --muted-foreground: 218 10% 48%;  /* #6E7685 */
    --accent: 220 16% 93%;
    --accent-foreground: 220 16% 8%;
    --destructive: 0 72% 51%;
    --destructive-foreground: 0 0% 98%;
    --border: 220 14% 84%;
    --input: 220 14% 84%;
    --ring: 187 86% 43%;
    --radius: 1.25rem;                /* 20px bento-радиус */

    /* Dynamic Model Accent (default placeholder character) */
    --model-accent: #06B6D4;
    --model-accent-glow: #5CE6F5;
    --model-accent-soft: #F4A6B8;

    /* Glass & Matrix Tokens */
    --dot-grid-color: rgba(17, 19, 23, 0.08);
    --glass-bg: rgba(255, 255, 255, 0.74);
    --glass-border: rgba(17, 19, 23, 0.08);
    --glass-highlight: rgba(255, 255, 255, 0.9);
  }

  .dark {
    /* Obsidian Cyber-Atelier */
    --background: 225 18% 6%;         /* #0C0E12 */
    --foreground: 210 20% 96%;        /* #F2F5F8 */
    --card: 224 16% 11%;              /* #171A21 */
    --card-foreground: 210 20% 96%;
    --popover: 224 18% 10%;           /* #14171D */
    --popover-foreground: 210 20% 96%;
    --primary: 210 20% 96%;
    --primary-foreground: 225 18% 6%;
    --secondary: 224 14% 16%;
    --secondary-foreground: 210 20% 92%;
    --muted: 224 14% 15%;
    --muted-foreground: 218 11% 58%;  /* #8891A0 */
    --accent: 224 14% 18%;
    --accent-foreground: 210 20% 98%;
    --destructive: 0 68% 58%;
    --destructive-foreground: 0 0% 98%;
    --border: 220 14% 20%;
    --input: 220 14% 20%;
    --ring: 186 89% 66%;

    /* Dynamic Model Accent (Dark) */
    --model-accent: #5CE6F5;
    --model-accent-glow: #5CE6F5;
    --model-accent-soft: #F4A6B8;

    /* Glass & Matrix Tokens */
    --dot-grid-color: rgba(255, 255, 255, 0.06);
    --glass-bg: rgba(20, 23, 29, 0.72);
    --glass-border: rgba(255, 255, 255, 0.09);
    --glass-highlight: rgba(255, 255, 255, 0.14);
  }
}
```

**Обязательные утилиты:**
- `.bg-dot-matrix`: `background-image: radial-gradient(var(--dot-grid-color) 1px, transparent 1px); background-size: 24px 24px;`
- `.surface-glass`: `background: var(--glass-bg); backdrop-filter: blur(18px); border: 1px solid var(--glass-border); box-shadow: inset 0 1px 0 0 var(--glass-highlight);`
- `.bg-dither-subtle`: лёгкий 2×2 пиксельный паттерн (`opacity: 0.04–0.06`) для hover-состояний и фонов превью.

---

## 5. Спецификация ключевых кастомных компонентов

### 5.1. `ModelSelect` (`shared/ui/model-select.tsx`)
Игровой селектор выбора модели с превью персонажа справа при наведении/фокусе.

- **База:** собрать на `Popover` + `Command` (или кастомный listbox с полной клавиатурной доступностью) из `shadcn/ui`, чтобы не было конфликтов со скроллом и позиционированием портала.
- **Контракт данных (`ModelOption`):**
  ```ts
  export interface ModelOption {
    id: string;
    name: string;
    code: string;           // напр. "UNIT // 01"
    role: string;           // напр. "Orchestrator Core"
    provider: string;
    pricing?: string;
    characterImage: string; // дефолт: "/assets/characters/character-placeholder.jpg"
    accentColor?: string;
    stats?: {
      reasoning: number;    // 1..10
      speed: number;        // 1..10
      context: string;      // напр. "200K"
    };
  }
  ```
- **Поведение:**
  - Слева — список моделей (`w-[300px]`–`340px`, `.surface-glass`, `rounded-[20px]`).
  - Справа от списка (`gap-3`, выравнивание по верху, проп `previewSide?: "right" | "left"` по умолчанию `"right"`) — плавающая панель персонажа (`w-[260px] h-[360px]`, `pointer-events-none`).
  - Стейт `hoveredModel`: обновляется по `onMouseEnter` и `onFocus` / навигации стрелками с клавиатуры. Если ничего не выделено — показывает текущую выбранную модель.
  - Внутри панели превью: `.surface-glass` + `.bg-dot-matrix` + мягкое радиальное свечение снизу (`--model-accent-soft`), изображение персонажа (`object-contain object-bottom`), верхний пиксельный бейдж (`code` + статус-точка `--model-accent-glow`) и нижний компактный HUD с названием, ролью и двумя `PixelMeter` (`LOGIC`, `SPEED`).
  - Плавная анимация смены персонажа (`animate-in fade-in-0 slide-in-from-left-3 duration-200`, сброс через `key={activeModel.id}`).
  - На `< md` боковая панель скрывается (`hidden md:flex`), в строках списка остаётся мини-аватар персонажа.
- **Ассет:** использовать файл `public/assets/characters/character-placeholder.jpg` как временный `characterImage` для всех моделей проекта (через единый маппер/константу, чтобы потом легко подставить уникальных персонажей по `model.id`).

### 5.2. `LogoPlaceholder` (`shared/ui/logo-placeholder.tsx`)
- Модульный слот для логотипа в хедере, готовый к замене на финальный SVG.
- Состоит из квадратного слота `32×32px` (`rounded-lg`, `1px` техническая рамка с микро-крестиком/пиксельным глифом и точкой `--model-accent`) + текстовой пары справа: `brandName` (по умолчанию `"ORCHESTRATOR"`) и подпись в `--font-pixel` (`"AI CORE // v0.1"`).

### 5.3. `PixelMeter` (`shared/ui/pixel-meter.tsx`)
- Сегментированный индикатор (`10` блоков `w-1.5 h-1.5 rounded-[1px]`) вместо стандартных гладких прогресс-баров. Заполненные сегменты — `var(--model-accent)`, пустые — `bg-muted`.

---

## 6. Поэтапный план рефакторинга

### Этап 0: Аудит проекта (без изменения кода)
- [ ] Изучить структуру репозитория: определить текущий путь shared-слоя (`src/shared/ui`, `shared/ui` или `components/ui`), версию Tailwind CSS, наличие `components.json` (shadcn/ui) и провайдера тем (`next-themes` или кастомный).
- [ ] Найти все существующие компоненты выбора моделей (select/dropdown), логотип/хедер и глобальные стили.
- [ ] Составить краткий список затрагиваемых файлов и план миграции без поломки импортов.

### Этап 1: База дизайн-системы, шрифты и тёмная тема
- [ ] Убедиться, что плейсхолдер персонажа размещён по пути `public/assets/characters/character-placeholder.jpg` (если файл лежит в другом месте — переместить или сослаться корректно и зафиксировать путь в константе).
- [ ] Подключить шрифты (`Geist Sans`, `Geist Mono`, `Geist Pixel` / fallback) и пробросить их в Tailwind (`font-sans`, `font-mono`, `font-pixel`).
- [ ] Обновить `globals.css`: внедрить токены Light / Dark темы, динамические `--model-accent*` и утилиты `.bg-dot-matrix`, `.surface-glass`, `.bg-dither-subtle`.
- [ ] Настроить переключение тем (`ThemeProvider` с поддержкой `class="dark"`, `system`, сохранением выбора) и не допустить FOUC (мигания темы при загрузке).
- [ ] **Проверка этапа:** проект собирается, переключение класса `.dark` корректно меняет фон и токены без поломки существующих страниц.

### Этап 2: Создание и рефакторинг Shared UI-кита (`shared/ui`)
- [ ] Инициализировать/актуализировать `shadcn/ui` в `shared/ui` (или целевой shared-директории проекта) с утилитой `cn`.
- [ ] Стилизовать базовые компоненты под Airy Cyber-Atelier:
  - `button.tsx` (варианты `default`, `glass`, `pill`, `ghost`, `outline`, `destructive`).
  - `card.tsx` (`Card` / `BentoCard` со стеклом `.surface-glass`, опциональными пропами `techCode` и `crosshairs`).
  - `badge.tsx` (добавить варианты `glass`, `pixel`, `status`).
  - `tabs.tsx` (раздельные pill-табы).
  - `input.tsx` и `textarea.tsx` (стеклянные инпуты, фокус-кольцо `--model-accent`).
  - `select.tsx`, `popover.tsx`, `command.tsx` (базовые Radix-примитивы со стеклянными поверхностями).
- [ ] Создать кастомные shared-компоненты:
  - `pixel-meter.tsx`
  - `theme-toggle.tsx`
  - `logo-placeholder.tsx`
- [ ] Экспортировать всё через публичный API (`shared/ui/index.ts`, если принято в проекте).
- [ ] **Проверка этапа:** `tsc --noEmit` и линтер проходят без ошибок.

### Этап 3: Реализация `ModelSelect` с превью персонажа
- [ ] Создать `shared/ui/model-select.tsx` строго по спецификации из раздела 5.1.
- [ ] Создать адаптер/маппер существующих моделей оркестратора в формат `ModelOption` (с подстановкой `character-placeholder.jpg`, пиксельных кодов `UNIT // 01..N` и статов по умолчанию, если их пока нет в API).
- [ ] Проверить hover-взаимодействие, клавиатурную навигацию (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`), поведение при открытии рядом с правым краем (`previewSide`) и адаптив `< md`.
- [ ] **Проверка этапа:** изолированный тест (или временная dev-страница `/ui-kit`) подтверждает плавное появление персонажа справа в Light и Dark темах.

### Этап 4: Миграция существующих экранов и layout
- [ ] Обновить основной layout приложения: фон `.bg-dot-matrix`, плавающий хедер с `LogoPlaceholder`, pill-навигацией и `ThemeToggle`.
- [ ] Заменить все текущие селекты выбора моделей на `ModelSelect`, сохранив прежние `value` / `onChange` колбэки и бизнес-логику.
- [ ] Перевести существующие панели, карточки и формы на новые `BentoCard`, `Button`, `Badge`, `Input`, `Tabs` из `shared/ui`.
- [ ] Заменить устаревшие/дублирующие стили, хардкодные цвета (`bg-white`, `bg-gray-*`, `text-black`) на семантические токены, чтобы тёмная тема работала на 100% экранов.
- [ ] **Проверка этапа:** все пользовательские сценарии оркестратора работают идентично дорефакторинговой версии.

### Этап 5: Полировка, очистка и финальная приёмка
- [ ] Проверить контрастность текста, границ стекла и иконок в обеих темах (Light и Dark).
- [ ] Удалить неиспользуемые legacy-компоненты, мёртвые CSS-классы и временные файлы (если `/ui-kit` не нужен в проде — вынести под dev-флаг или удалить).
- [ ] Прогнать финальные проверки: `typecheck`, `lint`, `build`, существующие unit/e2e-тесты.

---

## 7. Критерии приёмки (Definition of Done)
- [ ] Единый стиль Airy Cyber-Atelier применён ко всем экранам и shared-компонентам без визуального мусора.
- [ ] Полная поддержка Light и Dark тем без хардкодных цветов и нечитаемого текста.
- [ ] `ModelSelect` корректно открывает панель персонажа справа при наведении и с клавиатуры, используя `character-placeholder.jpg`.
- [ ] В хедере установлен аккуратный `LogoPlaceholder`, готовый к замене на финальный логотип.
- [ ] Все существующие фичи оркестратора работают без регрессий; сборка, типы и линтер чистые.
