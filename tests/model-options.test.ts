import { describe, expect, test } from "bun:test";
import { DEFAULT_MODEL_CATALOG } from "../backend/src/modules/llm/model-catalog";
import { CHARACTER_PLACEHOLDER_IMAGE } from "../frontend/src/shared/lib/assets";
import { ensureModelOption, mapCatalogToModelOptions } from "../frontend/src/shared/lib/model-options";

describe("shared/model-options adapter", () => {
  test("maps catalog entries into ModelOption with sequential pixel codes and placeholder artwork", () => {
    const options = mapCatalogToModelOptions(DEFAULT_MODEL_CATALOG);

    expect(options.length).toBe(DEFAULT_MODEL_CATALOG.length);
    expect(options[0]?.code).toBe("UNIT // 01");
    expect(options[1]?.code).toBe("UNIT // 02");
    expect(options[9]?.code).toBe("UNIT // 10");

    for (const opt of options) {
      expect(opt.characterImage).toBe(CHARACTER_PLACEHOLDER_IMAGE);
      expect(opt.stats).toBeDefined();
      expect(opt.stats!.reasoning).toBeGreaterThanOrEqual(1);
      expect(opt.stats!.reasoning).toBeLessThanOrEqual(10);
      expect(opt.stats!.speed).toBeGreaterThanOrEqual(1);
      expect(opt.stats!.speed).toBeLessThanOrEqual(10);
      expect(opt.stats!.context.length).toBeGreaterThan(0);
    }

    const oauthSonnet = options.find((o) => o.id === "claude-code/sonnet");
    expect(oauthSonnet?.pricing).toBe("OAuth · $0");
    expect(oauthSonnet?.stats?.context).toBe("1M");

    const apiOpus = options.find((o) => o.id === "anthropic/claude-opus-5-5");
    expect(apiOpus?.pricing).toBe("$4/$20");
    expect(apiOpus?.role).toBe("Deep Reasoning Core");
    expect(apiOpus?.stats?.reasoning).toBe(10);
  });

  test("ensureModelOption prepends fallback entry for unknown custom model IDs without duplicating known ones", () => {
    const base = mapCatalogToModelOptions(DEFAULT_MODEL_CATALOG.slice(0, 2));

    const unchanged = ensureModelOption(base, base[0]!.id);
    expect(unchanged.length).toBe(2);

    const withCustom = ensureModelOption(base, "openai-compatible/qwen-3-coder");
    expect(withCustom.length).toBe(3);
    expect(withCustom[0]?.id).toBe("openai-compatible/qwen-3-coder");
    expect(withCustom[0]?.provider).toBe("openai-compatible");
    expect(withCustom[0]?.characterImage).toBe(CHARACTER_PLACEHOLDER_IMAGE);
    expect(withCustom[0]?.code).toBe("UNIT // 03");
  });
});
