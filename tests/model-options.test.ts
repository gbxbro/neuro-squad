import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_MODEL_CATALOG } from "../backend/src/modules/llm/model-catalog";
import { CHARACTER_PLACEHOLDER_IMAGE } from "../frontend/src/shared/lib/assets";
import { ensureModelOption, mapCatalogToModelOptions } from "../frontend/src/shared/lib/model-options";

const PUBLIC_DIR = join(import.meta.dir, "..", "public");

describe("shared/model-options adapter", () => {
  test("maps catalog entries into ModelOption with sequential pixel codes and drop-in character art paths", () => {
    const options = mapCatalogToModelOptions(DEFAULT_MODEL_CATALOG);

    expect(options.length).toBe(DEFAULT_MODEL_CATALOG.length);
    expect(options[0]?.code).toBe("UNIT // 01");
    expect(options[1]?.code).toBe("UNIT // 02");
    expect(options[9]?.code).toBe("UNIT // 10");

    for (const opt of options) {
      // Art is resolved by convention; the UI falls back to the placeholder when the PNG is missing.
      expect(opt.characterImage).toBe(`/assets/characters/${opt.characterKey}.png`);
      expect(opt.power).toBeGreaterThan(0);
      expect(opt.power).toBeLessThanOrEqual(100);
      expect(["S", "A", "B", "C"]).toContain(opt.tier ?? "");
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
    expect(apiOpus?.shortName).toBe("Claude Opus 5.5");
  });

  test("shares one character per model family across access channels", () => {
    const options = mapCatalogToModelOptions(DEFAULT_MODEL_CATALOG);
    const keyOf = (id: string) => options.find((o) => o.id === id)?.characterKey;

    expect(keyOf("claude-code/opus")).toBe("claude-opus");
    expect(keyOf("anthropic/claude-opus-5-5")).toBe("claude-opus");
    expect(keyOf("claude-code/sonnet")).toBe("claude-sonnet");
    expect(keyOf("openai-codex/gpt-6.2-sol")).toBe("gpt-sol");
    expect(keyOf("openai/gpt-6.2-sol")).toBe("gpt-sol");
    expect(keyOf("google/gemini-3.5-flash-lite")).toBe("gemini-flash-lite");
    expect(keyOf("google/gemini-3.8-flash")).toBe("gemini-flash");
    expect(options.find((o) => o.id === "claude-code/sonnet")?.shortName).toBe("Claude Sonnet");
  });

  test("ships placeholder and character PNG assets for all ready model families", () => {
    expect(existsSync(join(PUBLIC_DIR, CHARACTER_PLACEHOLDER_IMAGE.replace(/^\/+/, "")))).toBe(true);

    const options = mapCatalogToModelOptions(DEFAULT_MODEL_CATALOG);
    const uniqueKeys = [...new Set(options.map((o) => o.characterKey).filter(Boolean))] as string[];
    const missing = uniqueKeys.filter((key) => !existsSync(join(PUBLIC_DIR, "assets", "characters", `${key}.png`)));

    // Only claude-fable currently uses the placeholder until its character art is added.
    expect(missing).toEqual(["claude-fable"]);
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
