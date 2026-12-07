export const MODE_IDS = ['research', 'design', 'quick-fix', 'feature', 'audit'] as const;
export type ModeId = (typeof MODE_IDS)[number];

export const AGENT_ROLES = ['scout', 'researcher', 'planner', 'coder', 'reviewer'] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];

export const STAGE_NAMES = [
  'scout',
  'researcher',
  'planner',
  'hitl',
  'coder',
  'gate',
  'reviewer',
] as const;
export type StageName = (typeof STAGE_NAMES)[number];

export type AccessBadge = 'read-only' | 'writes-code';

export interface ModeHandoff {
  nextMode: ModeId;
  label: string;
  startFromStage?: StageName;
}

export interface ModeConfig {
  id: ModeId;
  name: string;
  description: string;
  badge: AccessBadge;
  requiresWorktree: boolean;
  stages: readonly StageName[];
  outputs: readonly string[];
  handoff?: ModeHandoff;
}

export const MODES: Record<ModeId, ModeConfig> = {
  research: {
    id: 'research',
    name: 'Исследование',
    description: 'Изучение кодовой базы, архитектуры и зависимостей без внесения изменений.',
    badge: 'read-only',
    requiresWorktree: false,
    stages: ['scout', 'researcher'],
    outputs: ['research.md'],
    handoff: {
      nextMode: 'design',
      label: 'Спроектировать решение',
    },
  },
  design: {
    id: 'design',
    name: 'Проектирование',
    description: 'Подготовка структурированного плана реализации (plan.json) и технического дизайна.',
    badge: 'read-only',
    requiresWorktree: false,
    stages: ['scout', 'planner'],
    outputs: ['plan.json', 'design.md'],
    handoff: {
      nextMode: 'feature',
      label: 'В разработку',
      startFromStage: 'coder',
    },
  },
  'quick-fix': {
    id: 'quick-fix',
    name: 'Быстрый фикс',
    description: 'Точечное исправление в изолированном git worktree с проверкой Quality Gate.',
    badge: 'writes-code',
    requiresWorktree: true,
    stages: ['coder', 'gate'],
    outputs: ['branch', 'summary.md'],
  },
  feature: {
    id: 'feature',
    name: 'Полная разработка',
    description: 'Полный цикл: разведка, план с апрувом HITL, реализация, Quality Gate и ревью.',
    badge: 'writes-code',
    requiresWorktree: true,
    stages: ['scout', 'planner', 'hitl', 'coder', 'gate', 'reviewer'],
    outputs: ['branch', 'review.json', 'summary.md'],
  },
  audit: {
    id: 'audit',
    name: 'Аудит / Ревью',
    description: 'Проверка кода, архитектуры и рисков в режиме только для чтения.',
    badge: 'read-only',
    requiresWorktree: false,
    stages: ['scout', 'reviewer'],
    outputs: ['audit.md'],
    handoff: {
      nextMode: 'quick-fix',
      label: 'Пофиксить найденное',
    },
  },
};

export const MODE_LIST: readonly ModeConfig[] = MODE_IDS.map((id) => MODES[id]);

export function isModeId(value: string): value is ModeId {
  return (MODE_IDS as readonly string[]).includes(value);
}

export function getModeConfig(id: ModeId): ModeConfig {
  return MODES[id];
}
