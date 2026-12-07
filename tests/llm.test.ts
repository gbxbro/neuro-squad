import { describe, expect, test } from 'bun:test';
import {
  calculateCost,
  createLlmRunner,
  DEFAULT_MODEL_PRESETS,
  getProviderStatuses,
  maskSecret,
  parseModelId,
  resolveModel,
} from '../core/llm';
import type { ModelCatalogEntry } from '../core/types';

describe('core/llm model resolution (3-level priority)', () => {
  test('Level 1 (fallback): uses agents/*.md defaultModel when no settings or override exist', () => {
    const resolved = resolveModel({
      role: 'coder',
      agentDefaultModel: 'anthropic/claude-sonnet-4-5',
    });

    expect(resolved.modelId).toBe('anthropic/claude-sonnet-4-5');
    expect(resolved.provider).toBe('anthropic');
    expect(resolved.model).toBe('claude-sonnet-4-5');
    expect(resolved.source).toBe('agent_default');
    expect(resolved.catalogEntry).not.toBeNull();
  });

  test('Level 2 (user settings): SQLite role_defaults and presets override agent defaultModel', () => {
    const fromRoleDefaults = resolveModel({
      role: 'coder',
      agentDefaultModel: 'anthropic/claude-sonnet-4-5',
      settingsRoleDefaults: {
        coder: 'openai/gpt-4.1',
      },
    });

    expect(fromRoleDefaults.modelId).toBe('openai/gpt-4.1');
    expect(fromRoleDefaults.provider).toBe('openai');
    expect(fromRoleDefaults.source).toBe('user_settings');

    const economyPreset = DEFAULT_MODEL_PRESETS.find((p) => p.id === 'economy')!;
    const fromPreset = resolveModel({
      role: 'scout',
      agentDefaultModel: 'anthropic/claude-haiku-4-5',
      settingsRoleDefaults: {
        scout: 'openai/gpt-4.1',
      },
      presetRoles: economyPreset.roles,
    });

    expect(fromPreset.modelId).toBe('google/gemini-2.5-flash');
    expect(fromPreset.provider).toBe('google');
    expect(fromPreset.source).toBe('user_settings');
  });

  test('Level 3 (run override): launch modal per-run override beats settings and agent default', () => {
    const resolved = resolveModel({
      role: 'planner',
      agentDefaultModel: 'anthropic/claude-sonnet-4-5',
      settingsRoleDefaults: {
        planner: 'openai/gpt-4.1',
      },
      presetRoles: {
        planner: 'google/gemini-2.5-pro',
      },
      runOverrides: {
        planner: 'anthropic/claude-opus-4-1',
      },
    });

    expect(resolved.modelId).toBe('anthropic/claude-opus-4-1');
    expect(resolved.provider).toBe('anthropic');
    expect(resolved.model).toBe('claude-opus-4-1');
    expect(resolved.source).toBe('run_override');
  });

  test('supports openai-compatible custom models without failing catalog lookup', () => {
    const resolved = resolveModel({
      role: 'coder',
      agentDefaultModel: 'anthropic/claude-sonnet-4-5',
      runOverrides: {
        coder: 'openai-compatible/qwen2.5-coder:32b',
      },
    });

    expect(resolved.provider).toBe('openai-compatible');
    expect(resolved.model).toBe('qwen2.5-coder:32b');
    expect(resolved.catalogEntry).toBeNull();
  });

  test('rejects invalid modelId or unsupported provider', () => {
    expect(() => parseModelId('no-slash-id')).toThrow(/Invalid modelId/);
    expect(() => parseModelId('bedrock/claude-3')).toThrow(/Unsupported LLM provider/);
  });
});

describe('core/llm cost calculation & provider statuses', () => {
  test('calculates cost_usd accurately from default and custom catalogs', () => {
    // claude-sonnet-4-5: $3 / 1M input, $15 / 1M output
    expect(calculateCost('anthropic/claude-sonnet-4-5', 1_000_000, 500_000)).toBe(10.5);
    expect(calculateCost('anthropic/claude-sonnet-4-5', 10_000, 2_000)).toBe(0.06);

    // Custom catalog override
    const customCatalog: ModelCatalogEntry[] = [
      {
        id: 'openai-compatible/local-coder',
        provider: 'openai-compatible',
        model: 'local-coder',
        label: 'Local Coder',
        inputCostPer1M: 0.5,
        outputCostPer1M: 1.5,
      },
    ];
    expect(calculateCost('openai-compatible/local-coder', 200_000, 100_000, customCatalog)).toBe(
      0.25,
    );

    // Unknown model & non-positive tokens return 0
    expect(calculateCost('openai-compatible/free-local', 50_000, 10_000)).toBe(0);
    expect(calculateCost('anthropic/claude-sonnet-4-5', 0, 0)).toBe(0);
  });

  test('masks provider secrets to last 4 chars and never leaks full keys', () => {
    expect(maskSecret('sk-ant-api03-secretvalue9876')).toBe('****9876');
    expect(maskSecret('abc')).toBe('****');
    expect(maskSecret('')).toBeNull();
    expect(maskSecret(undefined)).toBeNull();

    const runner = createLlmRunner({
      env: {
        ANTHROPIC_API_KEY: 'sk-ant-1234567890abcd',
        OPENAI_API_KEY: '',
        GOOGLE_GENERATIVE_AI_API_KEY: 'AIzaSyTestKey1234',
        OPENAI_COMPATIBLE_BASE_URL: 'http://localhost:11434/v1',
      },
    });

    const statuses = runner.getProviderStatuses();
    const byProvider = new Map(statuses.map((s) => [s.provider, s]));

    expect(byProvider.get('anthropic')).toEqual({
      provider: 'anthropic',
      configured: true,
      maskedKey: '****abcd',
    });
    expect(byProvider.get('openai')).toEqual({
      provider: 'openai',
      configured: false,
      maskedKey: null,
    });
    expect(byProvider.get('google')).toEqual({
      provider: 'google',
      configured: true,
      maskedKey: '****1234',
    });
    expect(byProvider.get('openai-compatible')).toEqual({
      provider: 'openai-compatible',
      configured: true,
      maskedKey: null,
      baseUrl: 'http://localhost:11434/v1',
    });
  });
});
