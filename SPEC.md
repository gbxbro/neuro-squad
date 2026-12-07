# AI SDLC Orchestrator — Спецификация проекта

## 1. Видение и цель
Локальный веб-инструмент (оркестратор мультиагентной разработки) для фронтенд-разработчиков.
Оркестратор живёт в отдельном репозитории и запускается поверх **любых локальных фронтенд-проектов** (без привязки к GitLab/GitHub API).

Ключевые принципы:
- **Простота запуска для команды:** один репозиторий, один `package.json`, без Docker, Redis, Postgres и тяжёлых AI-фреймворков. Клонировал, прописал API-ключ в `.env`, открыл UI и работаешь.
- **Прозрачность и модульность:** плоская структура (`core/` и `web/`), никаких enterprise-слоёв, но ключевые зависимости (`RunStore`, `LlmRunner`, `Workspace`, `EventBus`) спрятаны за простыми TS-интерфейсами, чтобы любую часть можно было заменить или покрыть моками в тестах.
- **Универсальность под любой проект:** поведение агентов и навыки хранятся в Markdown-файлах (`agents/*.md`, `skills/*.md`), а правила целевого проекта (`package.json`, `AGENTS.md`, `docs/`) оркестратор находит и кеширует автоматически.
- **Детерминизм вместо «чата агентов»:** роли работают в изолированных контекстах, общаются через строгие Zod-артефакты (`plan.json`, `review.json`), а код всегда проверяется реальными командами проекта (`tsc`, `lint`, `test`, `build`) до ревью.

---

## 2. Технологический стек
- **Runtime & Package Manager:** Bun (нативный TypeScript, встроенный `bun:sqlite`, встроенное чтение `.env`, `bun test`).
- **Бэкенд и стрим:** Hono (REST API + 2 канала SSE + раздача собранного `web/dist` в production).
- **LLM-слой:** Vercel AI SDK (`ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai`, `@ai-sdk/google`, опционально совместимые OpenAI-провайдеры / Ollama) + `zod`.
- **Хранилище:** гибридное (Hot / Cold):
  - **Cold (постоянное):** SQLite (`.data/orchestrator.db` в WAL-режиме) через **Drizzle ORM** (`drizzle-orm/bun-sqlite`, миграции через `bunx --bun drizzle-kit push`).
  - **Hot (временное):** локальные файлы в `.runs/<runId>/` (`trace.jsonl`, `plan.json`, логи сборок, диффы) и изолированные `.workspaces/<project>/<runId>/` (`git worktree`).
- **Фронтенд (`web/`):** React + Vite + TypeScript + библиотека графиков (Recharts или ECharts). Типы из `core/` импортируются исключительно через `import type`.

---

## 3. Структура репозитория (плоская, без монорепы)

```text
ai-orch/
├── package.json              # один на весь проект (dev:server, dev:web, build:web, start, db:push, test)
├── tsconfig.json
├── vite.config.ts            # root: 'web', proxy /api -> localhost:3333
├── drizzle.config.ts         # schema: './core/db.ts', dialect: 'sqlite'
├── .env.example              # ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_GENERATIVE_AI_API_KEY
├── SPEC.md                   # текущая спецификация
├── README.md                 # запуск, архитектура и шаблон AGENTS.md + docs/ для целевых реп
│
├── agents/                   # системные промпты ролей (.md + YAML frontmatter)
│   ├── scout.md
│   ├── researcher.md
│   ├── planner.md
│   ├── coder.md
│   └── reviewer.md
├── skills/                   # библиотека переиспользуемых скиллов (.md + YAML frontmatter)
│   ├── clean-typescript.md
│   └── unit-testing.md
│
├── .data/                    # (gitignore) orchestrator.db (SQLite)
├── .runs/                    # (gitignore) горячие артефакты, trace.jsonl, логи
├── .workspaces/              # (gitignore) изолированные git worktree для пишущих задач
│
├── core/                     # ВЕСЬ ОРКЕСТРАТОР (бэкенд + движок)
│   ├── modes.ts              # декларативный словарь 5 режимов задач
│   ├── types.ts              # общие Zod-схемы (RepoProfile, Plan, Review, SSE) + 4 интерфейса-контракта
│   ├── db.ts                 # Drizzle + bun:sqlite (таблицы runs, stage_runs, settings + RunStore)
│   ├── loader.ts             # парсер agents/*.md, skills/*.md и слияние с локальными скиллами/доками репо
│   ├── llm.ts                # роутер моделей Vercel AI SDK, приоритеты выбора, подсчёт cost_usd
│   ├── tools.ts              # listFiles, searchCode (rg/git grep), readFile, writeFile, runCommand, loadSkill
│   ├── git.ts                # создание/удаление git worktree, ветки ai/<taskKey>, git diff
│   ├── gate.ts               # детерминированный запуск typecheck/lint/test/build + семафор maxConcurrentGates=1
│   ├── pipeline.ts           # цикл стадий, ретраи, HITL-паузы, RunManager (параллельные задачи + AbortController)
│   └── server.ts             # Hono REST API + 2 SSE-канала + TTL-чистка + раздача web/dist
│
└── web/                      # ВЕСЬ UI (React + Vite SPA)
    ├── index.html
    └── src/
        ├── api/              # fetch-обёртки и хуки useSummarySSE / useRunStreamSSE
        ├── components/       # Sidebar, LaunchModal, StageStepper, LiveStream, HitlPanel, ArtifactViewer
        └── pages/            # WorkspacePage, AnalyticsPage, SettingsPage
```

### 4 базовых интерфейса-контракта (`core/types.ts`)
`pipeline.ts` не должен напрямую зависеть от Drizzle, Hono, `child_process` или SDK провайдеров. Он принимает 4 абстракции:
1. `RunStore` — CRUD прогонов, стадий, настроек и SQL-аналитика (реализация: `core/db.ts`).
2. `LlmRunner` — запуск агента с инструментами, стримингом событий и строгим Zod-выходом (реализация: `core/llm.ts`).
3. `Workspace` — подготовка/удаление `git worktree`, `git diff`, прогон Quality Gate (реализация: `core/git.ts` + `core/gate.ts`).
4. `EventBus` — публикация событий стадий/токенов/тулз одновременно в SSE и `trace.jsonl`.

---

## 4. Режимы задач (`core/modes.ts`)
Режимы задаются декларативно. Этот же конфиг отдаётся в UI (`GET /api/modes`) для селекта с понятными описаниями и бейджами безопасности:

| ID | Название | Бейдж | `worktree` | Цепочка стадий | Выход | Эстафета (`nextMode`) |
|---|---|---|---|---|---|---|
| `research` | Исследование | `read-only` | Нет | `scout -> researcher` | `research.md` | `design` («Спроектировать решение») |
| `design` | Проектирование | `read-only` | Нет | `scout -> planner` | `plan.json` + `design.md` | `feature` («В разработку» с шага `coder`) |
| `quick-fix` | Быстрый фикс | `writes-code` | Да | `coder -> gate` | Ветка + `summary.md` | — |
| `feature` | Полная разработка | `writes-code` | Да | `scout -> planner -> HITL -> coder -> gate -> reviewer` | Ветка + `review.json` + `summary.md` | — |
| `audit` | Аудит / Ревью | `read-only` | Нет | `scout -> reviewer` | `audit.md` | `quick-fix` («Пофиксить найденное») |

---

## 5. Логика агентов, скиллов и стадий

### Формат `agents/*.md` и `skills/*.md`
YAML frontmatter + тело системного промпта:
- **`agents/<role>.md`**: `id`, `defaultModel`, `access` (`read-only` | `full`), `maxSteps`, `pinnedSkills: string[]`.
- **`skills/<name>.md`**: `id`, `description` (1 строка для каталога), тело с правилами и примерами.

### Двухконтурная загрузка скиллов
1. **Pinned skills** (из frontmatter агента или отмеченные в UI) подмешиваются в системный промпт сразу.
2. **On-demand skills** передаются агенту компактным списком `(id: description)` и подгружаются только при необходимости вызовом инструмента `loadSkill(id)`.
3. Если в целевом проекте есть своя папка скиллов (например, `.agents/skills/`), она мёрджится поверх базовых скиллов оркестратора (локальные имеют приоритет).

### Универсальная разведка проекта (`Scout`)
1. Детерминированно парсит `package.json` (пакетный менеджер, стек, точные скрипты `typecheck`, `lint`, `test`, `build`), ищет `AGENTS.md` / `CLAUDE.md` / `.cursorrules` / `README.md` и собирает список `.md` в `docs/`.
2. Строит компактный `repo-profile.json` с командами гейта и оглавлением `docs/` (какой файл за какую тему отвечает).
3. Результат кешируется по хешу `package.json` + `AGENTS.md` + файлов в `docs/`. В контекст агентов всегда идёт только `AGENTS.md` и оглавление `docs/`; нужные доки агенты дочитывают через `readFile`.

### Контракты, роли и предохранители
- **Planner:** работает в `read-only`. Возвращает строго валидируемый Zod-объект `plan.json`: либо `status: "ready"` (шаги, файлы, какие `docs/` прочитать, тест-кейсы), либо `status: "needs_clarification"` со списком вопросов человеку. В режиме `feature` пайплайн встаёт на паузу HITL после `Planner`.
- **Coder:** работает только внутри выделенного `git worktree` (ветка `ai/<taskKey>`). Имеет `listFiles`, `searchCode`, `readFile`, `writeFile`, `runCommand`, `loadSkill`. Защита от выхода за пределы корня (`resolveSafePath`), обрезка длинного вывода (`truncate`), ошибки внутри `execute` возвращаются как `{ ok: false, error }` без падения процесса.
- **Quality Gate (без LLM):** запускает команды из `repo-profile.json` в `worktree`. Защищён семафором `maxConcurrentGates = 1`, чтобы параллельные задачи не вешали CPU. При падении возвращает обрезанный `stderr` Кодеру. Максимум **3 попытки** исправления, далее эскалация на человека.
- **Reviewer:** всегда запускается в **чистом контексте** (без истории переписки Кодера), получает исходную задачу, `plan.json`, `AGENTS.md` и `git diff`. Возвращает `review.json` (`approved: boolean`, список замечаний с приоритетами). При блокерах — возврат Кодеру (максимум **2 круга**).

### Приоритет выбора модели
1. `agents/*.md` (`defaultModel`) — базовый фолбэк в Git.
2. Настройки пользователя из таблицы `settings` в SQLite (матрица по ролям и пресеты `Эконом` / `Баланс` / `Максимум`).
3. Переопределение в модалке запуска (`+`) — действует только на один прогон.

---

## 6. Хранилище, параллельность и очистка

### Схема SQLite (`core/db.ts`, WAL-режим + `busy_timeout = 5000` + `foreign_keys = ON`)
- **`runs`**: `id`, `taskKey`, `mode`, `prompt`, `repoPath`, `branchName`, `worktreePath`, `status` (`running | waiting_hitl | ready | done | failed | stopped`), `currentStage`, `outcomeRating` (`accepted_as_is | edited | rejected`), `totalMs`, `totalCostUsd`, `startedAt`, `finishedAt`, `cleanedAt`.
- **`stage_runs`**: `id`, `runId` (FK cascade), `stage`, `attempt`, `modelId`, `inputTokens`, `outputTokens`, `costUsd`, `durationMs`, `passed`, `startedAt`.
- **`settings`**: `key` (PK: `model_catalog`, `model_presets`, `role_defaults`, `repos`, `limits`), `valueJson`, `updatedAt`.

### Параллельность и кнопка «Готово»
- `RunManager` держит `Map<runId, { abortController, ... }>` в памяти, позволяя запускать 2+ задачи одновременно, переключаться между ними в UI и останавливать любую кнопкой «Стоп».
- При нажатии **«Готово»** (`POST /api/runs/:id/complete` с опциональной оценкой `outcomeRating`):
  1. В SQLite фиксируются `status = 'done'`, `outcomeRating`, `cleanedAt`, `worktreePath = null`.
  2. Удаляется папка `git worktree` (`git worktree remove --force`) и временная папка `.runs/<runId>/` (`trace.jsonl`, сырые логи).
  3. Строки в `runs` и `stage_runs` остаются в SQLite навсегда для графиков аналитики.
- При старте сервера запускается фоновая чистка незакрытых старых `trace.jsonl` старше TTL (по умолчанию 14 дней).

---

## 7. Требования к Web UI (`web/`)

### Двухуровневый SSE-стриминг
1. **Общий лёгкий поток (`GET /api/events/summary`):** шлёт `{ runId, status, currentStage, activeTool, elapsedMs }` по всем активным задачам для пульсирующих бейджей в сайдбаре.
2. **Детальный поток (`GET /api/runs/:id/stream`):** подключается только к открытой вкладке задачи; сначала отдаёт историю из `trace.jsonl`, затем в реальном времени стримит рассуждения, вызовы тулз и вывод гейта.

### 4 зоны интерфейса
1. **Левый сайдбар:** кнопка `+ Новая задача`, навигация (`Задачи` / `Аналитика` / `Настройки`), список активных и недавних задач с пульсирующим статусом текущего этапа (`Разведка`, `Планирование`, `Разработка`, `Тестирование`, `Ревью`, `Ждёт апрува`, `Готово`). Переключение вкладки не прерывает работу задач в фоне.
2. **Рабочая область задачи (`WorkspacePage`):**
   - Пульсирующий горизонтальный степпер этапов режима, живой таймер, бейдж попытки (`2/3`), расход токенов/$, кнопки «Стоп» и «Готово» (с быстрой оценкой результата).
   - Лента живого стрима: сворачиваемые карточки вызовов тулз (`readFile`, `searchCode`, `writeFile`), стрим текста и лог `Quality Gate`.
   - Панель артефакта и HITL: просмотр `research.md` / `git diff`, редактируемый `plan.json` (или форма ответов на вопросы планировщика) с кнопками «Утвердить» / «Переделать с комментарием», кнопка эстафеты на следующий режим.
3. **Модалка запуска (`+ LaunchModal`):**
   - Выбор сохранённого локального репо, номер задачи (например, `FRONT-412`), селект режима с описанием и бейджем `Read-Only` / `Writes Code`, текстовый промпт.
   - Быстрые пресеты моделей (`Эконом` / `Баланс` / `Максимум`), свёрнутый аккордеон селектов моделей по каждой роли, чекбоксы скиллов.
4. **Аналитика (`AnalyticsPage`) и Настройки (`SettingsPage`):**
   - **Аналитика:** фильтры по режиму и проекту; графики из SQLite — First-Pass Rate моделей (прохождение гейта/ревью с 1-й попытки), среднее время по этапам, цена vs доля `accepted_as_is`, динамика закрытых задач.
   - **Настройки:** статус провайдеров из `.env` (ключи только в `.env`, в UI — маскированный статус + кнопка «Проверить»), каталог моделей с ценами за 1M input/output токенов, матрица дефолтных моделей и пресеты, список локальных репо, лимиты (`maxSteps`, ретраи, `maxConcurrentGates`, TTL), встроенный редактор `agents/*.md` и `skills/*.md`.
  
### 7.1. Стек UI и визуальный контракт (`shadcn/ui`)
- **UI-стек:** React + Vite + Tailwind CSS + **shadcn/ui** (`New York` style, `Zinc` base) + `lucide-react` + `shadcn/ui Chart` (Recharts).
- **Инициализация на старте Этапа 4:** настроить shadcn в `web/` (алиас `@/` -> `web/src/`) и сразу установить базовый набор:
  `bunx shadcn@latest add button badge card dialog select tabs accordion collapsible resizable scroll-area input textarea switch separator tooltip chart sonner`
- **Эстетика и плотность:** Dark-first интерфейс в духе **Linear / Vercel Dashboard / Zed**. Компактные отступы (`text-sm` базовый, `text-xs` для метаданных), тонкие бордеры (`border-border`), никаких тяжёлых теней и декоративных градиентов.
- **Типографика:** системный sans для интерфейса и моноширинный шрифт (`font-mono`) для номеров задач (`FRONT-412`), путей файлов, вызовов тулз, логов `Quality Gate`, токенов и цен (`$0.042`).
- **Единая цветовая семантика статусов (и в сайдбаре, и в степпере):**
  - `running` — синий/фиолетовый + пульсирующая точка (`animate-ping` поверх статичной точки).
  - `waiting_hitl` — янтарный (`amber`) + пульсация, чтобы мгновенно привлекать внимание к паузе.
  - `ready` / `done` — изумрудный (`emerald`).
  - `failed` — красный (`rose`).
  - `stopped` — приглушённый серый (`muted`).

### 7.2. Раскладка главного экрана (`WorkspacePage`)
```text
+--------------------+--------------------------------------------------------------+
|  AI ORCH    [ + ]  |  FRONT-412 · feature · ai/FRONT-412        $0.08  [Стоп] [Готово] |
|  ----------------  |  (✓) Scout -> (✓) Planner -> (*) Coder 2/3 -> ( ) Gate -> ( ) Review |
|  [Задачи]          +-------------------------------+------------------------------+
|  [Аналитика]       |  LIVE STREAM (Resizable 55%)  |  АРТЕФАКТ / HITL (45%)       |
|  [Настройки]       |                               |  Tabs: [План] [Diff] [Отчёт] |
|  ----------------  |  > [tool] searchCode("auth")  |                              |
|  АКТИВНЫЕ (2)      |  v [tool] writeFile(...)      |  (На паузе HITL: редактор    |
|  ● FRONT-412       |    + 24 lines in filter.ts    |   plan.json или форма        |
|    Разработка 1:42 |  > [gate] tsc --noEmit (OK)   |   вопросов с кнопками        |
|  ● FRONT-415       |  ...стрим рассуждений LLM...  |   [Утвердить] [Переделать])  |
|    Ждёт апрува     |                               |                              |
|  ----------------  |                               |  (В финале: кнопка эстафеты  |
|  НЕДАВНИЕ          |                               |   -> «В разработку»)         |
|  ✓ FRONT-409       |                               |                              |
+--------------------+-------------------------------+------------------------------+
```

### 7.3. Маппинг зон UI на компоненты `shadcn/ui`
- **Sidebar (`w-64`, фиксированный):** `Button` (`+ Новая задача`), `ScrollArea` со списком задач, `Badge` с пульсирующим статусом, `Separator`.
- **Шапка и степпер (`StageStepper`):** кастомная горизонтальная цепочка на `Badge` + `Tooltip` (детали модели и времени при наведении) + `Button` («Стоп», «Готово» -> открывает короткий `Dialog` с оценкой `Принял как есть / Допиливал / Отклонил`).
- **Рабочая область (`WorkspacePage`):** `ResizablePanelGroup` (горизонтальный сплит). Слева — `ScrollArea` с лентой `Collapsible`-карточек вызовов тулз и логов гейта. Справа — `Tabs` (`План` / `Diff` / `Артефакт`) и блок HITL-кнопок.
- **Модалка запуска (`LaunchModal`):** `Dialog`, `Select` для репозитория и 5 режимов (с 2-строчным описанием и `Badge` `Read-Only` / `Writes Code`), `Textarea` промпта, 3 кнопки пресетов моделей (`Эконом / Баланс / Максимум`), `Accordion` («Переопределить модели по ролям» с `Select`), список чекбоксов/`Switch` для скиллов.
- **Аналитика (`AnalyticsPage`):** `Select`-фильтры по режиму и репо, верхний ряд из 4 KPI `Card`, сетка 2x2 с `shadcn/ui Chart` (`BarChart` First-Pass Rate, `BarChart` среднее время по этапам, `Scatter/Bar` цена vs оценка, `AreaChart` динамика задач).
- **Настройки (`SettingsPage`):** `Tabs` (`Провайдеры и модели` / `Репозитории и лимиты` / `Агенты и скиллы .md`), `Card` со статусом ключей `.env`, `Switch` активных моделей, `Input` тарифов, сплит-редактор `.md` файлов с кнопкой сохранения и `Sonner` toast.

---

## 8. План поэтапной разработки (строить строго по порядку)

### Этап 1. Каркас проекта, контракты, SQLite, загрузчик `.md` и роутер моделей
- Инициализировать Bun-проект (`package.json`, `tsconfig.json`, `drizzle.config.ts`, `.env.example`, `.gitignore`).
- Реализовать `core/modes.ts`, `core/types.ts`, `core/db.ts` и накатить схему `bunx --bun drizzle-kit push`.
- Создать стартовые файлы `agents/*.md` (`scout`, `researcher`, `planner`, `coder`, `reviewer`) и `skills/*.md` (`clean-typescript`, `unit-testing`).
- Реализовать `core/loader.ts` (парсинг frontmatter + мёрдж скиллов) и `core/llm.ts` (поддержка провайдеров, цепочка приоритетов модели, подсчёт `cost_usd`).
- **Проверка этапа:** юнит-тест через `bun test` проверяет загрузку `.md`, резолв модели по 3 уровням приоритета и запись/чтение прогона в SQLite.

### Этап 2. Автономное ядро (Тулзы, Git, Gate и Pipeline без UI)
- Реализовать `core/tools.ts` (`listFiles`, `searchCode`, `readFile`, `writeFile`, `runCommand`, `loadSkill` с `resolveSafePath` и `truncate`).
- Реализовать `core/git.ts` (ветки, `git worktree`, `git diff`, удаление worktree) и `core/gate.ts` (автозапуск команд из `repo-profile.json` + семафор `maxConcurrentGates = 1`).
- Реализовать `core/pipeline.ts`: `Scout` с кешированием, выполнение 5 режимов, строгие Zod-контракты, циклы ретраев (Gate до 3, Reviewer до 2), запись `trace.jsonl`.
- **Проверка этапа:** тесты `pipeline.ts` на моках `LlmRunner` + реальный CLI-прогон режимов `research` и `quick-fix` на тестовом локальном проекте.

### Этап 3. Hono-сервер, `RunManager`, HITL и двухуровневый SSE
- Добавить в `core/pipeline.ts` (или рядом) `RunManager`: `Map` активных задач, `AbortController`, остановка на паузе HITL и возобновление с правками плана/ответами.
- Реализовать `core/server.ts` на Hono:
  - `GET /api/modes`, `GET /api/runs`, `POST /api/runs`, `POST /api/runs/:id/stop`, `POST /api/runs/:id/approve`, `POST /api/runs/:id/handoff`, `POST /api/runs/:id/complete`.
  - `GET /api/events/summary` и `GET /api/runs/:id/stream` (SSE).
  - `GET /api/analytics`, `GET/PUT /api/settings`, `GET /api/providers/status`, `GET/PUT /api/instructions/:type/:id` (чтение/правка `.md`).
  - Фоновая TTL-чистка старых `.runs/` при старте сервера и раздача `web/dist`.
- **Проверка этапа:** параллельный запуск 2 задач через HTTP/curl, проверка обоих SSE-каналов, апрув HITL и очистка по `/complete`.

### Этап 4. Базовый React + Vite UI (ежедневный рабочий цикл)
- Настроить `vite.config.ts` и поднять чистый современный интерфейс в `web/`.
- Собрать `Sidebar` (кнопка `+`, пульсирующие бейджи статусов из общего SSE, переключение вкладок).
- Собрать `LaunchModal` (репо, номер задачи, 5 режимов с описаниями и бейджами, промпт, пресеты, переопределение моделей, скиллы).
- Собрать `WorkspacePage` (пульсирующий степпер с таймером и попытками, лента живого стрима тулз и гейта, HITL-панель плана/вопросов, просмотр `research.md`/`git diff`, кнопка эстафеты, кнопка «Готово» с оценкой).
- **Проверка этапа:** полный цикл `feature` и параллельный `research` управляются из браузера без терминала.

### Этап 5. Аналитика, Настройки и документация команды
- Собрать `AnalyticsPage` с графиками сравнения моделей (First-Pass Rate, время по этапам, стоимость vs оценка, закрытые задачи).
- Собрать `SettingsPage` (статус `.env`, каталог моделей с тарифами, матрица дефолтов и пресеты, список репо, лимиты/TTL, редактор `agents/*.md` и `skills/*.md`).
- Написать подробный `README.md`: быстрый старт, схема архитектуры `core/` + `web/`, инструкция по добавлению новых режимов/скиллов и готовый шаблон `AGENTS.md` + `docs/` для целевых фронтенд-проектов.

---

## 9. Правила работы для coding-агента (Zed Agent)
1. **Иди строго по этапам (Этап 1 -> 2 -> 3 -> 4 -> 5).** Не забегай вперёд и не генерируй UI до завершения и проверки серверного ядра.
2. **Соблюдай границы модулей:** `core/pipeline.ts` общается с БД, LLM и Git через интерфейсы из `core/types.ts`; в `web/` импортируются только типы (`import type`), никакого Node/Bun кода.
3. **Не усложняй стек:** никаких монореп, DI-контейнеров, Docker, Redis, LangChain или Mastra. Используй встроенные возможности Bun и чистый TypeScript.
4. **Безопасность:** API-ключи никогда не сохраняются в SQLite и не возвращаются на фронт (только статус наличия и последние 4 символа). Тулзы кодера строго ограничены корнем целевого `repoPath`/`worktreePath`.
5. **После каждого этапа** запускай проверку (`bun test`, `tsc --noEmit` и ручной smoke-check), кратко отчитывайся, какие файлы созданы и что проверено, и жди подтверждения перед переходом к следующему этапу.
