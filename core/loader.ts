import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import {
  AgentFrontmatterSchema,
  SkillFrontmatterSchema,
  type AgentDefinition,
  type AgentRole,
  type SkillDefinition,
} from "./types";

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
export const ORCHESTRATOR_ROOT = resolve(MODULE_DIR, "..");
export const DEFAULT_AGENTS_DIR = join(ORCHESTRATOR_ROOT, "agents");
export const DEFAULT_SKILLS_DIR = join(ORCHESTRATOR_ROOT, "skills");

export const REPO_INSTRUCTION_CANDIDATES = ["AGENTS.md", "CLAUDE.md", ".cursorrules", "README.md"] as const;

export const DEFAULT_REPO_SKILLS_SUBDIRS = [".agents/skills"] as const;

const IGNORED_DOCS_DIRS = new Set([
  "changelogs",
  "changelog",
  "releases",
  "archive",
  "archived",
  "node_modules",
  ".git",
]);
const MAX_DOCS_FILES = 30;

export interface ParsedMarkdown {
  data: Record<string, unknown>;
  content: string;
}

/**
 * Parses YAML frontmatter delimited by `---` lines from a markdown document.
 */
export function parseMarkdownFrontmatter(raw: string, filePath?: string): ParsedMarkdown {
  const normalized = raw.replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalized);

  if (!match) {
    const label = filePath ? ` in ${filePath}` : "";
    throw new Error(`Missing or malformed YAML frontmatter${label}`);
  }

  const yamlBlock = match[1] ?? "";
  const body = (match[2] ?? "").trim();

  let parsed: unknown;
  try {
    parsed = parseYaml(yamlBlock);
  } catch (err) {
    const label = filePath ? ` in ${filePath}` : "";
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid YAML frontmatter${label}: ${message}`);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    const label = filePath ? ` in ${filePath}` : "";
    throw new Error(`YAML frontmatter must be a key-value mapping${label}`);
  }

  return {
    data: parsed as Record<string, unknown>,
    content: body,
  };
}

/**
 * Loads and validates a single agent definition from `agents/<role>.md`.
 */
export function loadAgentFile(filePath: string): AgentDefinition {
  const raw = readFileSync(filePath, "utf8");
  const { data, content } = parseMarkdownFrontmatter(raw, filePath);
  const frontmatter = AgentFrontmatterSchema.parse(data);

  return {
    ...frontmatter,
    prompt: content,
    filePath,
  };
}

/**
 * Loads all agent definitions (`*.md`) from the given agents directory.
 */
export function loadAgents(agentsDir: string = DEFAULT_AGENTS_DIR): Map<AgentRole, AgentDefinition> {
  const agents = new Map<AgentRole, AgentDefinition>();

  if (!existsSync(agentsDir)) {
    return agents;
  }

  const entries = readdirSync(agentsDir).sort();
  for (const entry of entries) {
    if (!entry.endsWith(".md")) continue;
    const fullPath = join(agentsDir, entry);
    if (!statSync(fullPath).isFile()) continue;

    const agent = loadAgentFile(fullPath);
    agents.set(agent.id, agent);
  }

  return agents;
}

/**
 * Loads a specific agent by role ID.
 */
export function loadAgent(role: AgentRole, agentsDir: string = DEFAULT_AGENTS_DIR): AgentDefinition {
  const filePath = join(agentsDir, `${role}.md`);
  if (!existsSync(filePath)) {
    throw new Error(`Agent prompt file not found for role "${role}": ${filePath}`);
  }
  const agent = loadAgentFile(filePath);
  if (agent.id !== role) {
    throw new Error(`Agent file ${filePath} has id "${agent.id}", expected "${role}"`);
  }
  return agent;
}

/**
 * Loads and validates a single skill markdown file.
 */
export function loadSkillFile(filePath: string, source: "builtin" | "repo"): SkillDefinition {
  const raw = readFileSync(filePath, "utf8");
  const { data, content } = parseMarkdownFrontmatter(raw, filePath);
  const frontmatter = SkillFrontmatterSchema.parse(data);

  return {
    ...frontmatter,
    content,
    filePath,
    source,
  };
}

/**
 * Loads direct `*.md` skill files from a directory (ignores subdirectories).
 */
export function loadSkillsFromDir(dirPath: string, source: "builtin" | "repo"): Map<string, SkillDefinition> {
  const skills = new Map<string, SkillDefinition>();

  if (!existsSync(dirPath)) {
    return skills;
  }

  const entries = readdirSync(dirPath).sort();
  for (const entry of entries) {
    if (!entry.endsWith(".md")) continue;
    const fullPath = join(dirPath, entry);
    if (!statSync(fullPath).isFile()) continue;

    const skill = loadSkillFile(fullPath, source);
    skills.set(skill.id, skill);
  }

  return skills;
}

export interface LoadSkillsOptions {
  builtinDir?: string;
  repoPath?: string;
  repoSkillsSubdirs?: readonly string[];
}

/**
 * Loads built-in skills and merges target repository skills on top (repo skills override built-ins).
 */
export function loadSkills(options: LoadSkillsOptions = {}): Map<string, SkillDefinition> {
  const builtinDir = options.builtinDir ?? DEFAULT_SKILLS_DIR;
  const merged = loadSkillsFromDir(builtinDir, "builtin");

  if (options.repoPath) {
    const subdirs = options.repoSkillsSubdirs ?? DEFAULT_REPO_SKILLS_SUBDIRS;
    for (const subdir of subdirs) {
      const repoSkillDir = join(options.repoPath, subdir);
      const repoSkills = loadSkillsFromDir(repoSkillDir, "repo");
      for (const [id, skill] of repoSkills) {
        merged.set(id, skill);
      }
    }
  }

  return merged;
}

export interface BuildAgentPromptParams {
  agent: AgentDefinition;
  skills: Map<string, SkillDefinition>;
  extraPinnedSkillIds?: readonly string[];
  repoContext?: string;
}

export interface BuiltAgentPrompt {
  systemPrompt: string;
  pinnedSkills: SkillDefinition[];
  onDemandSkills: SkillDefinition[];
}

/**
 * Two-tier skill assembly:
 * 1. Pinned skills (agent frontmatter + UI selection) are injected in full into the system prompt.
 * 2. Remaining skills are exposed as a compact `(id: description)` catalog for `loadSkill(id)`.
 */
export function buildAgentSystemPrompt(params: BuildAgentPromptParams): BuiltAgentPrompt {
  const pinnedIds = new Set<string>([...params.agent.pinnedSkills, ...(params.extraPinnedSkillIds ?? [])]);

  const pinnedSkills: SkillDefinition[] = [];
  const onDemandSkills: SkillDefinition[] = [];

  for (const [id, skill] of params.skills) {
    if (pinnedIds.has(id)) {
      pinnedSkills.push(skill);
    } else {
      onDemandSkills.push(skill);
    }
  }

  const sections: string[] = [params.agent.prompt];

  if (pinnedSkills.length > 0) {
    const renderedPinned = pinnedSkills.map((s) => `### Skill: ${s.id}\n${s.content}`).join("\n\n");
    sections.push(`## Pinned Skills\n\n${renderedPinned}`);
  }

  if (onDemandSkills.length > 0) {
    const catalogLines = onDemandSkills.map((s) => `- \`${s.id}\`: ${s.description}`).join("\n");
    sections.push(
      `## Available On-Demand Skills\nCall \`loadSkill(id)\` to load any relevant skill below:\n${catalogLines}`,
    );
  }

  if (params.repoContext && params.repoContext.trim().length > 0) {
    sections.push(`## Repository Context\n\n${params.repoContext.trim()}`);
  }

  return {
    systemPrompt: sections.join("\n\n---\n\n"),
    pinnedSkills,
    onDemandSkills,
  };
}

export interface RepoInstructionFile {
  path: string;
  content: string;
}

export interface RepoDocFile {
  path: string;
  firstHeading: string;
}

export interface RepoInstructions {
  instructionFiles: RepoInstructionFile[];
  docsFiles: RepoDocFile[];
}

function walkMarkdownFiles(dirPath: string, rootPath: string, acc: string[]): void {
  if (!existsSync(dirPath) || acc.length >= MAX_DOCS_FILES) return;
  const subdirs: string[] = [];
  for (const entry of readdirSync(dirPath).sort()) {
    if (acc.length >= MAX_DOCS_FILES) break;
    const fullPath = join(dirPath, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      if (!IGNORED_DOCS_DIRS.has(entry.toLowerCase())) {
        subdirs.push(fullPath);
      }
    } else if (stat.isFile() && entry.endsWith(".md")) {
      acc.push(relative(rootPath, fullPath));
    }
  }
  for (const subdir of subdirs) {
    if (acc.length >= MAX_DOCS_FILES) break;
    walkMarkdownFiles(subdir, rootPath, acc);
  }
}

function extractFirstHeading(content: string, fallback: string): string {
  const match = /^#{1,3}\s+(.+)$/m.exec(content);
  return match?.[1]?.trim() || fallback;
}

/**
 * Discovers repo-level instruction files (AGENTS.md, CLAUDE.md, .cursorrules, README.md)
 * and markdown files inside `docs/`.
 */
export function loadRepoInstructions(repoPath: string): RepoInstructions {
  const instructionFiles: RepoInstructionFile[] = [];

  for (const candidate of REPO_INSTRUCTION_CANDIDATES) {
    const fullPath = join(repoPath, candidate);
    if (existsSync(fullPath) && statSync(fullPath).isFile()) {
      instructionFiles.push({
        path: candidate,
        content: readFileSync(fullPath, "utf8"),
      });
    }
  }

  const docsRelPaths: string[] = [];
  walkMarkdownFiles(join(repoPath, "docs"), repoPath, docsRelPaths);

  const docsFiles: RepoDocFile[] = docsRelPaths.map((relPath) => {
    const raw = readFileSync(join(repoPath, relPath), "utf8");
    return {
      path: relPath,
      firstHeading: extractFirstHeading(raw, relPath),
    };
  });

  return { instructionFiles, docsFiles };
}
