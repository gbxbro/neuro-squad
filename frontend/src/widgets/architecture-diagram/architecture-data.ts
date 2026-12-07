export type DiagramId = "layers" | "pipeline" | "streaming";

export type NodeTone = "indigo" | "emerald" | "amber" | "sky" | "violet" | "rose";

export interface ArchNode {
  id: string;
  label: string;
  subtitle: string;
  badge?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  tone: NodeTone;
  entrypoint?: boolean;
  files: string[];
  responsibility: string;
  dependsOn: string[];
  rule: string;
}

export interface ArchEdge {
  id: string;
  from: string;
  to: string;
  path: string;
  label?: string;
  labelX?: number;
  labelY?: number;
  tone?: NodeTone;
  dashed?: boolean;
  durationSec?: number;
  bidirectional?: boolean;
}

export interface ArchGroup {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  tone: NodeTone;
}

export interface ArchDiagramSpec {
  id: DiagramId;
  title: string;
  shortTitle: string;
  summary: string;
  viewBox: string;
  groups: ArchGroup[];
  nodes: ArchNode[];
  edges: ArchEdge[];
}

export const ARCH_DIAGRAMS: Record<DiagramId, ArchDiagramSpec> = {
  layers: {
    id: "layers",
    title: "Слои системы и однонаправленные зависимости",
    shortTitle: "1. Слои (FSD + Backend)",
    summary:
      "Два изолированных мира: Frontend (Partial FSD) и Backend (Layered Modular Monolith). Зависимости идут строго сверху вниз, без циклов. Единственный мост типов — import type в shared/api/contracts.ts.",
    viewBox: "0 0 980 540",
    groups: [
      { id: "grp-fe", label: "FRONTEND · Partial FSD (frontend/src)", x: 20, y: 18, w: 430, h: 504, tone: "indigo" },
      {
        id: "grp-be",
        label: "BACKEND · Layered Modular Monolith (backend/src)",
        x: 520,
        y: 18,
        w: 440,
        h: 504,
        tone: "emerald",
      },
    ],
    nodes: [
      {
        id: "fe-main",
        label: "main.tsx + app/",
        subtitle: "Шрифты, ThemeProvider, glass-shell, global.css (Tailwind v4)",
        badge: "ENTRY",
        x: 45,
        y: 52,
        w: 380,
        h: 64,
        tone: "indigo",
        entrypoint: true,
        files: [
          "frontend/src/main.tsx",
          "frontend/src/app/app.tsx",
          "frontend/src/app/hooks/use-orchestrator-app.ts",
          "frontend/src/app/styles/global.css",
        ],
        responsibility:
          "Монтирует приложение с ThemeProvider и шрифтами, управляет плавающей шапкой, навигацией, задачами и dev-маршрутом /ui-kit.",
        dependsOn: ["pages/*", "widgets/*", "shared/*"],
        rule: "Слой app — верхний композиционный слой; нижние слои никогда не импортируют из app/.",
      },
      {
        id: "fe-pages",
        label: "pages/ (экраны + page-hooks)",
        subtitle: "workspace · analytics · architecture · settings · ui-kit (dev)",
        x: 45,
        y: 140,
        w: 380,
        h: 66,
        tone: "indigo",
        files: [
          "frontend/src/pages/workspace/use-workspace-run.ts",
          "frontend/src/pages/workspace/workspace-page.tsx",
          "frontend/src/pages/settings/use-settings-state.ts",
          "frontend/src/pages/architecture/architecture-page.tsx",
          "frontend/src/pages/ui-kit/ui-kit-page.tsx",
        ],
        responsibility: "Собирают экраны из виджетов и фич; вся логика состояния вынесена в отдельные хуки (use-*.ts).",
        dependsOn: ["widgets/*", "features/*", "shared/*"],
        rule: "Страницы не импортируют друг друга — только вниз в widgets, features и shared.",
      },
      {
        id: "fe-widgets",
        label: "widgets/ (самостоятельные блоки UI)",
        subtitle: "sidebar · stage-stepper · live-stream · launch-task · diagram",
        x: 45,
        y: 230,
        w: 380,
        h: 66,
        tone: "violet",
        files: [
          "frontend/src/widgets/sidebar/sidebar.tsx",
          "frontend/src/widgets/live-stream/stream-grouper.ts",
          "frontend/src/widgets/launch-task/use-launch-task-form.ts",
          "frontend/src/widgets/architecture-diagram/architecture-diagram.tsx",
        ],
        responsibility: "Крупные независимые UI-виджеты со своей вынесенной бизнес-логикой и чистым JSX.",
        dependsOn: ["features/*", "shared/*"],
        rule: "Виджеты изолированы друг от друга и импортируют только вниз: features и shared.",
      },
      {
        id: "fe-features",
        label: "features/ (интерактивные сценарии)",
        subtitle: "directory-picker · hitl-approval",
        x: 45,
        y: 320,
        w: 380,
        h: 64,
        tone: "sky",
        files: [
          "frontend/src/features/directory-picker/use-directory-browser.ts",
          "frontend/src/features/directory-picker/directory-picker-modal.tsx",
          "frontend/src/features/hitl-approval/hitl-approval-panel.tsx",
        ],
        responsibility: "Переиспользуемые пользовательские действия с собственным локальным состоянием.",
        dependsOn: ["shared/*"],
        rule: "Фичи зависят только от shared — никаких перекрёстных ссылок между фичами.",
      },
      {
        id: "fe-shared",
        label: "shared/ (HTTP, SSE, UI-кит, contracts.ts)",
        subtitle: "http-client · theme · model-options · BentoCard · ModelSelect",
        badge: "TYPE BRIDGE",
        x: 45,
        y: 412,
        w: 380,
        h: 82,
        tone: "amber",
        files: [
          "frontend/src/shared/api/contracts.ts",
          "frontend/src/shared/api/http-client.ts",
          "frontend/src/shared/hooks/use-summary-stream.ts",
          "frontend/src/shared/hooks/use-run-stream.ts",
          "frontend/src/shared/lib/theme.tsx",
          "frontend/src/shared/lib/model-options.ts",
          "frontend/src/shared/ui/model-select.tsx",
          "frontend/src/shared/ui/index.ts",
        ],
        responsibility:
          "Базовая инфраструктура клиента и дизайн-система Airy Cyber-Atelier (Light/Dark, UI-примитивы, ModelSelect). contracts.ts — единственный файл с import type из backend/src/.",
        dependsOn: ["backend/src/domain/* (type-only)"],
        rule: "Нулевые runtime-импорты из backend/ и никаких зависимостей вверх на features/widgets/pages.",
      },
      {
        id: "be-entry",
        label: "index.ts + app.ts + api/routes/*",
        subtitle: "Точка входа Bun/Hono, Zod-валидация, 5 групп роутов, SPA",
        badge: "ENTRY",
        x: 545,
        y: 52,
        w: 390,
        h: 72,
        tone: "emerald",
        entrypoint: true,
        files: [
          "backend/src/index.ts",
          "backend/src/app.ts",
          "backend/src/api/schemas.ts",
          "backend/src/api/routes/runs-routes.ts",
          "backend/src/api/routes/settings-routes.ts",
        ],
        responsibility: "HTTP/SSE транспортный слой: маршрутизация, валидация запросов через Zod, graceful shutdown.",
        dependsOn: ["application/*", "modules/*", "domain/*", "config/*"],
        rule: "Роуты тонкие: парсят запрос и делегируют оркестрацию в слой application/.",
      },
      {
        id: "be-app",
        label: "application/ (оркестрация и use-cases)",
        subtitle: "run-manager · pipeline-engine · event-bus · repo-context",
        x: 545,
        y: 152,
        w: 390,
        h: 72,
        tone: "emerald",
        files: [
          "backend/src/application/run-manager.ts",
          "backend/src/application/pipeline-engine.ts",
          "backend/src/application/event-bus.ts",
          "backend/src/application/repo-context.ts",
        ],
        responsibility: "Жизненный цикл прогонов, HITL-ожидание, handoff, ретраи, шина событий и trace.jsonl.",
        dependsOn: ["modules/*", "domain/*", "config/*"],
        rule: "Не знает про HTTP/Hono — работает через чистые интерфейсы и доменные контракты.",
      },
      {
        id: "be-modules",
        label: "modules/ (инфраструктурные домены)",
        subtitle: "llm/ (7 файлов) · storage/ · workspace/ · instructions/",
        x: 545,
        y: 254,
        w: 390,
        h: 112,
        tone: "sky",
        files: [
          "backend/src/modules/llm/llm-runner.ts",
          "backend/src/modules/llm/openai-codex-oauth.ts",
          "backend/src/modules/llm/claude-code-oauth.ts",
          "backend/src/modules/storage/run-repository.ts",
          "backend/src/modules/workspace/quality-gate.ts",
          "backend/src/modules/instructions/instruction-loader.ts",
        ],
        responsibility:
          "Изолированные адаптеры внешнего мира: LLM-провайдеры + OAuth, SQLite/Drizzle, Git worktree, песочница инструментов.",
        dependsOn: ["domain/*", "config/*"],
        rule: "Модули не зависят от api/ и application/ и общаются через публичный barrel index.ts.",
      },
      {
        id: "be-domain",
        label: "domain/ + config/paths.ts",
        subtitle: "types.ts · modes.ts · единые пути проекта (ядро без зависимостей)",
        badge: "CORE",
        x: 545,
        y: 412,
        w: 390,
        h: 82,
        tone: "amber",
        files: ["backend/src/domain/types.ts", "backend/src/domain/modes.ts", "backend/src/config/paths.ts"],
        responsibility:
          "Чистые доменные типы, Zod-схемы артефактов, 5 SDLC-режимов и единый источник путей (.data, .runs, .workspaces).",
        dependsOn: ["zod (zero internal imports)"],
        rule: "Нижний слой: не импортирует ни один другой внутренний модуль backend/.",
      },
    ],
    edges: [
      { id: "e-fe-1", from: "fe-main", to: "fe-pages", path: "M 235 116 L 235 140", tone: "indigo", durationSec: 2.2 },
      {
        id: "e-fe-2",
        from: "fe-pages",
        to: "fe-widgets",
        path: "M 235 206 L 235 230",
        tone: "indigo",
        durationSec: 2.2,
      },
      {
        id: "e-fe-3",
        from: "fe-widgets",
        to: "fe-features",
        path: "M 235 296 L 235 320",
        tone: "violet",
        durationSec: 2.2,
      },
      {
        id: "e-fe-4",
        from: "fe-features",
        to: "fe-shared",
        path: "M 235 384 L 235 412",
        tone: "sky",
        durationSec: 2.2,
      },
      { id: "e-be-1", from: "be-entry", to: "be-app", path: "M 740 124 L 740 152", tone: "emerald", durationSec: 2.0 },
      {
        id: "e-be-2",
        from: "be-app",
        to: "be-modules",
        path: "M 740 224 L 740 254",
        tone: "emerald",
        durationSec: 2.0,
      },
      { id: "e-be-3", from: "be-modules", to: "be-domain", path: "M 740 366 L 740 412", tone: "sky", durationSec: 2.0 },
      {
        id: "e-http",
        from: "fe-shared",
        to: "be-entry",
        path: "M 425 432 C 488 432, 478 88, 545 88",
        label: "REST + Dual SSE",
        labelX: 486,
        labelY: 254,
        tone: "sky",
        durationSec: 3.0,
      },
      {
        id: "e-types",
        from: "fe-shared",
        to: "be-domain",
        path: "M 425 466 L 545 466",
        label: "import type only",
        labelX: 485,
        labelY: 454,
        tone: "amber",
        dashed: true,
        durationSec: 4.0,
      },
    ],
  },

  pipeline: {
    id: "pipeline",
    title: "Жизненный цикл SDLC-пайплайна и циклы самопроверки",
    shortTitle: "2. SDLC-пайплайн",
    summary:
      "Анимированный путь задачи через стадии PipelineEngine: кэшируемая разведка, планирование с паузой HITL, изолированный git worktree для Coder, цикл автопочинки через Quality Gate (до 3 попыток) и независимый Reviewer (до 2 раундов).",
    viewBox: "0 0 980 500",
    groups: [
      { id: "grp-ro", label: "READ-ONLY ФАЗА (без модификации кода)", x: 24, y: 24, w: 456, h: 214, tone: "sky" },
      {
        id: "grp-rw",
        label: "WRITES-CODE ФАЗА (изолированный git worktree)",
        x: 24,
        y: 260,
        w: 932,
        h: 216,
        tone: "emerald",
      },
    ],
    nodes: [
      {
        id: "p-scout",
        label: "1. Scout (Разведка)",
        subtitle: "RepoProfile + @mentions + кэш (7 дней)",
        badge: "READ-ONLY",
        x: 48,
        y: 66,
        w: 190,
        h: 72,
        tone: "sky",
        files: ["backend/src/application/repo-context.ts", "agents/scout.md"],
        responsibility:
          "Определяет стек, команды lint/test/build и структуру проекта. Результат кэшируется по commit SHA.",
        dependsOn: ["git-worktree", "instruction-loader"],
        rule: "Инструменты строго read-only; при повторном запуске на том же коммите этап проходит мгновенно.",
      },
      {
        id: "p-planner",
        label: "2. Researcher / Planner",
        subtitle: "research.md · design.md · plan.json",
        badge: "READ-ONLY",
        x: 266,
        y: 66,
        w: 194,
        h: 72,
        tone: "indigo",
        files: ["agents/researcher.md", "agents/planner.md", "backend/src/application/pipeline-engine.ts"],
        responsibility:
          "В режиме research создаёт отчёт; в design/feature строит структурированный plan.json или задаёт уточнения.",
        dependsOn: ["p-scout", "llm-runner"],
        rule: "Если Planner возвращает needs_clarification — пайплайн ставится на паузу и просит ответы пользователя.",
      },
      {
        id: "p-hitl",
        label: "3. HITL Gate (Апрув)",
        subtitle: "Правка plan.json / Утвердить / Переделать",
        badge: "HUMAN",
        x: 524,
        y: 66,
        w: 204,
        h: 72,
        tone: "amber",
        files: [
          "backend/src/application/run-manager.ts",
          "frontend/src/features/hitl-approval/hitl-approval-panel.tsx",
        ],
        responsibility:
          "Ставит Promise на паузу до решения человека в UI. Можно утвердить, отредактировать JSON или вернуть на доработку.",
        dependsOn: ["p-planner"],
        rule: "Таймаут и отмена (Стоп) гарантированно освобождают ожидающий промис без утечек памяти.",
      },
      {
        id: "p-handoff",
        label: "Артефакты + Handoff",
        subtitle: "Исследование → Дизайн → Фича",
        badge: "OUTPUT",
        x: 760,
        y: 66,
        w: 192,
        h: 72,
        tone: "violet",
        files: ["backend/src/application/run-manager.ts", "frontend/src/widgets/artifact-viewer/artifact-viewer.tsx"],
        responsibility:
          "Сохраняет research.md, design.md, plan.json, audit.md, git diff и позволяет одной кнопкой передать в следующий режим.",
        dependsOn: ["p-planner", "p-reviewer"],
        rule: "При нажатии «Готово» worktree и временные артефакты аккуратно очищаются, а метрики остаются в SQLite.",
      },
      {
        id: "p-coder",
        label: "4. Coder (Разработка)",
        subtitle: "Правки в .workspaces/<runId> (ai/<task>)",
        badge: "FULL ACCESS",
        x: 48,
        y: 312,
        w: 220,
        h: 82,
        tone: "emerald",
        files: [
          "agents/coder.md",
          "backend/src/modules/workspace/git-worktree.ts",
          "backend/src/modules/workspace/agent-tools.ts",
        ],
        responsibility:
          "Реализует шаги плана в изолированной ветке git worktree. При ошибках Gate/Reviewer получает их вывод и чинит код.",
        dependsOn: ["p-hitl", "agent-tools"],
        rule: "resolveSafePath блокирует любые попытки записи или symlink-побега за пределы worktree.",
      },
      {
        id: "p-gate",
        label: "5. Quality Gate",
        subtitle: "typecheck → lint → test → build (Semaphore=1)",
        badge: "MAX 3x",
        x: 344,
        y: 312,
        w: 244,
        h: 82,
        tone: "amber",
        files: ["backend/src/modules/workspace/quality-gate.ts"],
        responsibility:
          "Запускает реальные проверки проекта с потоковым выводом stdout/stderr в UI. Семафор защищает CPU/RAM от перегрузки.",
        dependsOn: ["p-coder"],
        rule: "При падении отправляет stderr обратно в Coder (до 3 попыток), затем эскалирует в статус failed.",
      },
      {
        id: "p-reviewer",
        label: "6. Reviewer (Чистый контекст)",
        subtitle: "Анализ git diff + review.json (blockers → Coder)",
        badge: "MAX 2x",
        x: 664,
        y: 312,
        w: 264,
        h: 82,
        tone: "rose",
        files: ["agents/reviewer.md", "backend/src/application/pipeline-engine.ts"],
        responsibility:
          "Запускается с нуля без истории диалога Coder: видит только цель, план и git diff — выносит объективный вердикт.",
        dependsOn: ["p-gate"],
        rule: "Если найдены blockers — возвращает задачу Coder (до 2 раундов), иначе переводит прогон в ready.",
      },
    ],
    edges: [
      { id: "ep-1", from: "p-scout", to: "p-planner", path: "M 238 102 L 266 102", tone: "sky", durationSec: 1.8 },
      {
        id: "ep-2",
        from: "p-planner",
        to: "p-hitl",
        path: "M 460 102 L 524 102",
        label: "plan.json",
        labelX: 492,
        labelY: 92,
        tone: "indigo",
        durationSec: 2.0,
      },
      {
        id: "ep-revise",
        from: "p-hitl",
        to: "p-planner",
        path: "M 626 138 C 626 196, 363 196, 363 138",
        label: "revise / ответы",
        labelX: 494,
        labelY: 190,
        tone: "amber",
        dashed: true,
        durationSec: 3.4,
      },
      {
        id: "ep-approve",
        from: "p-hitl",
        to: "p-coder",
        path: "M 626 138 C 626 232, 158 222, 158 312",
        label: "approve",
        labelX: 392,
        labelY: 244,
        tone: "emerald",
        durationSec: 2.6,
      },
      {
        id: "ep-3",
        from: "p-coder",
        to: "p-gate",
        path: "M 268 353 L 344 353",
        label: "diff",
        labelX: 306,
        labelY: 342,
        tone: "emerald",
        durationSec: 2.0,
      },
      {
        id: "ep-gate-retry",
        from: "p-gate",
        to: "p-coder",
        path: "M 466 394 C 466 446, 158 446, 158 394",
        label: "fail → stderr (до 3x)",
        labelX: 312,
        labelY: 444,
        tone: "amber",
        dashed: true,
        durationSec: 3.0,
      },
      {
        id: "ep-4",
        from: "p-gate",
        to: "p-reviewer",
        path: "M 588 353 L 664 353",
        label: "pass",
        labelX: 626,
        labelY: 342,
        tone: "emerald",
        durationSec: 2.0,
      },
      {
        id: "ep-rev-retry",
        from: "p-reviewer",
        to: "p-coder",
        path: "M 796 394 C 796 468, 120 468, 120 394",
        label: "blockers → фикс (до 2x)",
        labelX: 540,
        labelY: 465,
        tone: "rose",
        dashed: true,
        durationSec: 4.2,
      },
      {
        id: "ep-done",
        from: "p-reviewer",
        to: "p-handoff",
        path: "M 856 312 L 856 138",
        label: "approved → ready",
        labelX: 856,
        labelY: 230,
        tone: "violet",
        durationSec: 2.4,
      },
    ],
  },

  streaming: {
    id: "streaming",
    title: "Dual-SSE стриминг, EventBus и мульти-провайдерный LLM/OAuth шлюз",
    shortTitle: "3. Dual-SSE и LLM/OAuth",
    summary:
      "Два независимых SSE-канала предотвращают перегрузку браузера при параллельных задачах, а VercelLlmRunner прозрачно маршрутизирует запросы между OAuth-подписками (Claude Code, ChatGPT Codex) и облачными API.",
    viewBox: "0 0 980 510",
    groups: [
      { id: "grp-sse", label: "DUAL-SSE КАНАЛЫ (Browser ↔ Hono)", x: 20, y: 20, w: 430, h: 224, tone: "indigo" },
      { id: "grp-store", label: "EVENT BUS & ПЕРСИСТЕНТНОСТЬ", x: 20, y: 266, w: 430, h: 224, tone: "amber" },
      {
        id: "grp-llm",
        label: "LLM GATEWAY & OAUTH ПРОВАЙДЕРЫ (modules/llm)",
        x: 486,
        y: 20,
        w: 474,
        h: 470,
        tone: "emerald",
      },
    ],
    nodes: [
      {
        id: "s-ch1",
        label: "Channel 1: /api/events/summary",
        subtitle: "useSummaryStream → пульс бейджей в Sidebar",
        badge: "LIGHTWEIGHT",
        x: 42,
        y: 58,
        w: 386,
        h: 72,
        tone: "indigo",
        files: ["frontend/src/shared/hooks/use-summary-stream.ts", "backend/src/api/routes/runs-routes.ts"],
        responsibility:
          "Передаёт только компактные события смены статуса/этапа/активного инструмента для всех задач сразу.",
        dependsOn: ["s-bus"],
        rule: "Не передаёт тяжёлые токены текста — сайдбар остаётся мгновенным при любом числе задач.",
      },
      {
        id: "s-ch2",
        label: "Channel 2: /api/runs/:id/stream",
        subtitle: "useRunStream (32ms coalescing) → LiveStream",
        badge: "ACTIVE TAB",
        x: 42,
        y: 152,
        w: 386,
        h: 72,
        tone: "sky",
        files: ["frontend/src/shared/hooks/use-run-stream.ts", "frontend/src/widgets/live-stream/stream-grouper.ts"],
        responsibility:
          "Подключается ТОЛЬКО к открытой вкладке задачи: сначала отдаёт историю из trace.jsonl, затем live-события.",
        dependsOn: ["s-bus", "s-trace"],
        rule: "Склеивает частые text_delta / reasoning_delta каждые 32 мс, исключая зависание вкладки браузера.",
      },
      {
        id: "s-bus",
        label: "OrchestratorEventBus",
        subtitle: "Pub/Sub шина событий + запись в trace.jsonl",
        x: 42,
        y: 306,
        w: 386,
        h: 70,
        tone: "amber",
        files: ["backend/src/application/event-bus.ts"],
        responsibility: "Единая точка рассылки RunStreamEvent и SummaryEvent для SSE-клиентов и файлового журнала.",
        dependsOn: ["s-trace"],
        rule: "Ошибки отдельных подписчиков изолированы и не роняют основной пайплайн.",
      },
      {
        id: "s-trace",
        label: "SQLite (WAL) + .runs/<id>/trace.jsonl",
        subtitle: "runs · stage_runs · settings · лог и артефакты",
        x: 42,
        y: 398,
        w: 386,
        h: 70,
        tone: "violet",
        files: ["backend/src/modules/storage/database.ts", "backend/src/modules/storage/run-repository.ts"],
        responsibility:
          "SQLite хранит метаданные, стоимость и настройки; .runs/<id>/ хранит trace.jsonl и markdown/json артефакты.",
        dependsOn: ["config/paths.ts"],
        rule: "Режим WAL + busy_timeout=5000 обеспечивает безопасную параллельную работу нескольких агентов.",
      },
      {
        id: "s-runner",
        label: "VercelLlmRunner + Error Classifier",
        subtitle: "Маршрутизация · transient retry · точные ошибки",
        badge: "GATEWAY",
        x: 512,
        y: 58,
        w: 422,
        h: 78,
        tone: "emerald",
        files: [
          "backend/src/modules/llm/llm-runner.ts",
          "backend/src/modules/llm/error-classifier.ts",
          "backend/src/modules/llm/model-probe.ts",
        ],
        responsibility:
          "Единый интерфейс runAgent: различает billing/quota/auth и временную перегрузку (503/rate_limit), делает backoff-retry.",
        dependsOn: ["s-claude-oauth", "s-codex-oauth", "s-api-providers"],
        rule: "Никогда не маскирует credit_balance_exhausted под временную перегрузку.",
      },
      {
        id: "s-claude-oauth",
        label: "Claude Code OAuth (подписка $0 API)",
        subtitle: "Official CLI stream-json · claude-code/sonnet|opus",
        x: 512,
        y: 168,
        w: 422,
        h: 82,
        tone: "indigo",
        files: ["backend/src/modules/llm/claude-code-oauth.ts"],
        responsibility:
          "Использует локальную OAuth-сессию Claude Code CLI без API-ключа Anthropic, с потоковым разбором NDJSON.",
        dependsOn: ["domain/types.ts"],
        rule: "Стримит tool_use, thinking и финальный текст прямо в EventBus в реальном времени.",
      },
      {
        id: "s-codex-oauth",
        label: "ChatGPT OAuth / Codex (подписка $0 API)",
        subtitle: "PKCE + ~/.codex/auth.json + single-flight refresh",
        x: 512,
        y: 276,
        w: 422,
        h: 82,
        tone: "sky",
        files: ["backend/src/modules/llm/openai-codex-oauth.ts"],
        responsibility:
          "Переписывает fetch под ChatGPT Codex Responses API (store:false, stream:true) и атомарно обновляет токены.",
        dependsOn: ["domain/types.ts"],
        rule: "Single-flight lock защищает ротацию refresh_token при параллельных запусках.",
      },
      {
        id: "s-api-providers",
        label: "Cloud APIs + Local OpenAI-Compatible",
        subtitle: "Anthropic · OpenAI · Google Gemini · Ollama/vLLM",
        x: 512,
        y: 384,
        w: 422,
        h: 82,
        tone: "amber",
        files: ["backend/src/modules/llm/provider-registry.ts", "backend/src/modules/llm/model-catalog.ts"],
        responsibility:
          "Подключает Vercel AI SDK провайдеры с маппингом reasoning effort (low/medium/high/max) и расчётом стоимости.",
        dependsOn: ["domain/types.ts"],
        rule: "Секреты маскируются (last 4 chars) и никогда не утекают в HTTP-ответы или логи.",
      },
    ],
    edges: [
      {
        id: "es-1",
        from: "s-bus",
        to: "s-ch1",
        path: "M 130 306 C 130 220, 48 160, 48 130",
        tone: "indigo",
        durationSec: 2.2,
      },
      {
        id: "es-2",
        from: "s-bus",
        to: "s-ch2",
        path: "M 235 306 L 235 224",
        label: "live SSE",
        labelX: 266,
        labelY: 262,
        tone: "sky",
        durationSec: 1.7,
      },
      { id: "es-3", from: "s-bus", to: "s-trace", path: "M 235 376 L 235 398", tone: "violet", durationSec: 2.4 },
      {
        id: "es-4",
        from: "s-runner",
        to: "s-bus",
        path: "M 512 96 C 468 96, 468 340, 428 340",
        label: "deltas & tools",
        labelX: 468,
        labelY: 215,
        tone: "emerald",
        durationSec: 2.2,
      },
      {
        id: "es-5",
        from: "s-runner",
        to: "s-claude-oauth",
        path: "M 620 136 L 620 168",
        tone: "indigo",
        durationSec: 1.9,
      },
      {
        id: "es-6",
        from: "s-runner",
        to: "s-codex-oauth",
        path: "M 722 136 C 722 206, 948 206, 948 316 L 934 316",
        tone: "sky",
        durationSec: 2.5,
      },
      {
        id: "es-7",
        from: "s-runner",
        to: "s-api-providers",
        path: "M 830 136 C 830 180, 954 180, 954 425 L 934 425",
        tone: "amber",
        durationSec: 2.9,
      },
    ],
  },
};

export const DIAGRAM_ORDER: readonly DiagramId[] = ["layers", "pipeline", "streaming"];
