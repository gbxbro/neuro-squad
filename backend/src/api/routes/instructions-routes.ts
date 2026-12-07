import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Hono } from "hono";
import { AgentFrontmatterSchema, SkillFrontmatterSchema } from "../../domain/types";
import { loadAgents, loadSkills, parseMarkdownFrontmatter } from "../../modules/instructions";
import { resolveSafePath } from "../../modules/workspace";
import { InstructionTypeSchema, SAFE_INSTRUCTION_ID, UpdateInstructionBodySchema } from "../schemas";

export function createInstructionsRoutes(deps: { agentsDir: string; skillsDir: string }): Hono {
  const app = new Hono();
  const { agentsDir, skillsDir } = deps;

  app.get("/api/instructions", (c) => {
    const repoPath = c.req.query("repoPath") || undefined;
    const agents = Array.from(loadAgents(agentsDir).values()).map((a) => ({
      id: a.id,
      defaultModel: a.defaultModel,
      access: a.access,
      maxSteps: a.maxSteps,
      pinnedSkills: a.pinnedSkills,
    }));
    const skills = Array.from(loadSkills({ builtinDir: skillsDir, repoPath }).values()).map((s) => ({
      id: s.id,
      description: s.description,
      source: s.source,
    }));
    return c.json({ agents, skills });
  });

  app.get("/api/instructions/:type/:id", (c) => {
    const type = InstructionTypeSchema.parse(c.req.param("type"));
    const id = c.req.param("id");
    if (!SAFE_INSTRUCTION_ID.test(id)) {
      return c.json({ error: `Invalid instruction id: ${id}` }, 400);
    }

    const baseDir = type === "agents" ? agentsDir : skillsDir;
    const filePath = resolveSafePath(baseDir, `${id}.md`);
    if (!existsSync(filePath)) {
      return c.json({ error: `Instruction not found: ${type}/${id}` }, 404);
    }

    const raw = readFileSync(filePath, "utf8");
    const { data, content } = parseMarkdownFrontmatter(raw, filePath);
    const frontmatter = type === "agents" ? AgentFrontmatterSchema.parse(data) : SkillFrontmatterSchema.parse(data);

    return c.json({ type, id, frontmatter, content, raw });
  });

  app.put("/api/instructions/:type/:id", async (c) => {
    const type = InstructionTypeSchema.parse(c.req.param("type"));
    const id = c.req.param("id");
    if (!SAFE_INSTRUCTION_ID.test(id)) {
      return c.json({ error: `Invalid instruction id: ${id}` }, 400);
    }

    const body = UpdateInstructionBodySchema.parse(await c.req.json());
    const { data, content } = parseMarkdownFrontmatter(body.raw);
    const frontmatter = type === "agents" ? AgentFrontmatterSchema.parse(data) : SkillFrontmatterSchema.parse(data);

    if (frontmatter.id !== id) {
      return c.json({ error: `Frontmatter id "${frontmatter.id}" must match route id "${id}"` }, 400);
    }

    const baseDir = type === "agents" ? agentsDir : skillsDir;
    mkdirSync(baseDir, { recursive: true });
    const filePath = resolveSafePath(baseDir, `${id}.md`);
    writeFileSync(filePath, body.raw, "utf8");

    return c.json({ type, id, frontmatter, content, raw: body.raw });
  });

  return app;
}
