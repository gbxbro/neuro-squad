import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { GateCommands, RepoProfile } from "../domain/types";
import { loadRepoInstructions } from "../modules/instructions";
import { resolveSafePath, truncate } from "../modules/workspace";

// ---------------------------------------------------------------------------
// Deterministic Scout Discovery & Caching
// ---------------------------------------------------------------------------

interface PackageJsonShape {
  packageManager?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const KNOWN_STACK_DEPS: ReadonlyArray<readonly [string, string]> = [
  ['react', 'React'],
  ['next', 'Next.js'],
  ['vue', 'Vue'],
  ['nuxt', 'Nuxt'],
  ['svelte', 'Svelte'],
  ['astro', 'Astro'],
  ['vite', 'Vite'],
  ['typescript', 'TypeScript'],
  ['tailwindcss', 'Tailwind CSS'],
  ['vitest', 'Vitest'],
  ['jest', 'Jest'],
  ['@playwright/test', 'Playwright'],
  ['eslint', 'ESLint'],
  ['@biomejs/biome', 'Biome'],
  ['hono', 'Hono'],
  ['drizzle-orm', 'Drizzle ORM'],
  ['zod', 'Zod'],
];

function detectPackageManager(
  repoPath: string,
  pkg: PackageJsonShape | null,
): RepoProfile['packageManager'] {
  if (existsSync(join(repoPath, 'bun.lock')) || existsSync(join(repoPath, 'bun.lockb'))) {
    return 'bun';
  }
  if (existsSync(join(repoPath, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(join(repoPath, 'yarn.lock'))) return 'yarn';
  if (existsSync(join(repoPath, 'package-lock.json'))) return 'npm';

  const pmField = pkg?.packageManager?.toLowerCase();
  if (pmField?.startsWith('bun')) return 'bun';
  if (pmField?.startsWith('pnpm')) return 'pnpm';
  if (pmField?.startsWith('yarn')) return 'yarn';
  if (pmField?.startsWith('npm')) return 'npm';

  return pkg ? 'npm' : 'unknown';
}

function formatRunScript(pm: RepoProfile['packageManager'], scriptName: string): string {
  switch (pm) {
    case 'bun':
      return `bun run ${scriptName}`;
    case 'pnpm':
      return `pnpm run ${scriptName}`;
    case 'yarn':
      return `yarn ${scriptName}`;
    case 'npm':
    case 'unknown':
      return `npm run ${scriptName}`;
  }
}

function pickFirstScript(
  scripts: Record<string, string>,
  candidates: readonly string[],
): string | undefined {
  for (const name of candidates) {
    const val = scripts[name]?.trim();
    if (!val) continue;
    // Ignore default `npm init` placeholder test script
    if (name === 'test' && val.includes('no test specified')) continue;
    return name;
  }
  return undefined;
}

export function detectDeterministicRepoProfile(repoPath: string): RepoProfile {
  const absRepo = resolve(repoPath);
  const pkgPath = join(absRepo, 'package.json');
  const pkgRaw = existsSync(pkgPath) ? readFileSync(pkgPath, 'utf8') : '';
  let pkg: PackageJsonShape | null = null;

  if (pkgRaw) {
    try {
      pkg = JSON.parse(pkgRaw) as PackageJsonShape;
    } catch {
      pkg = null;
    }
  }

  const packageManager = detectPackageManager(absRepo, pkg);
  const allDeps = {
    ...(pkg?.dependencies ?? {}),
    ...(pkg?.devDependencies ?? {}),
  };

  const stack: string[] = [];
  for (const [depKey, label] of KNOWN_STACK_DEPS) {
    if (depKey in allDeps) {
      stack.push(label);
    }
  }
  if (packageManager === 'bun' && !stack.includes('Bun')) {
    stack.push('Bun');
  }

  const scripts = pkg?.scripts ?? {};
  const gateCommands: GateCommands = {};

  const typecheckScript = pickFirstScript(scripts, [
    'typecheck',
    'type-check',
    'check-types',
    'tsc',
  ]);
  if (typecheckScript) {
    gateCommands.typecheck = formatRunScript(packageManager, typecheckScript);
  }

  const lintScript = pickFirstScript(scripts, ['lint', 'eslint', 'biome']);
  if (lintScript) {
    gateCommands.lint = formatRunScript(packageManager, lintScript);
  }

  const testScript = pickFirstScript(scripts, ['test', 'test:unit']);
  if (testScript) {
    gateCommands.test = formatRunScript(packageManager, testScript);
  }

  const buildScript = pickFirstScript(scripts, ['build']);
  if (buildScript) {
    gateCommands.build = formatRunScript(packageManager, buildScript);
  }

  const { instructionFiles, docsFiles } = loadRepoInstructions(absRepo);

  const hash = createHash('sha256');
  hash.update(`package.json\n${pkgRaw}\n`);
  for (const inst of instructionFiles) {
    hash.update(`inst:${inst.path}\n${inst.content}\n`);
  }
  for (const doc of docsFiles) {
    const docRaw = readFileSync(join(absRepo, doc.path), 'utf8');
    hash.update(`doc:${doc.path}\n${docRaw}\n`);
  }
  const fingerprint = hash.digest('hex');

  return {
    packageManager,
    stack,
    gateCommands,
    instructionFiles: instructionFiles.map((f) => f.path),
    docsToc: docsFiles.map((d) => ({ path: d.path, topic: d.firstHeading })),
    fingerprint,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Extracts explicit `@path/to/file` or `@path/to/dir/` mentions from the user prompt,
 * validates them safely inside `repoPath`, and formats a focus block for agents.
 */
export function buildAtMentionContext(repoPath: string, prompt: string): string {
  const absRepo = resolve(repoPath);
  const pattern = /(?:^|[\s(\[{",;:])@([A-Za-z0-9_./-]+)/g;
  const seen = new Set<string>();
  const lines: string[] = [];

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(prompt)) !== null) {
    const rawCandidate = (match[1] ?? "").replace(/[.,;:!?\)\]}\"]+$/, "").replace(/\/+$/, "");
    if (!rawCandidate || rawCandidate === ".") continue;
    if (seen.has(rawCandidate)) continue;
    seen.add(rawCandidate);

    try {
      const safeFull = resolveSafePath(absRepo, rawCandidate);
      if (!existsSync(safeFull)) continue;
      const st = statSync(safeFull);
      const rel = relative(absRepo, safeFull) || ".";
      if (st.isDirectory()) {
        let preview = "";
        try {
          const children = readdirSync(safeFull, { withFileTypes: true })
            .filter((d) => d.name !== ".git" && d.name !== "node_modules")
            .slice(0, 20)
            .map((d) => (d.isDirectory() ? `${d.name}/` : d.name));
          if (children.length > 0) {
            preview = ` — contains: ${children.join(", ")}`;
          }
        } catch {
          // ignore unreadable dir
        }
        lines.push(`- \`${rel}/\` (directory)${preview}`);
      } else if (st.isFile()) {
        lines.push(`- \`${rel}\` (file, ${st.size} bytes)`);
      }
    } catch {
      // ignore invalid or out-of-repo mentions (e.g. decorators or handles)
    }
  }

  if (lines.length === 0) return "";
  return [
    "### User-Referenced Focus Targets (@mentions)",
    "The user explicitly referenced these files/directories — inspect them first and prioritize them:",
    ...lines,
  ].join("\n");
}

export function buildRepoContext(repoPath: string, profile: RepoProfile, userPrompt?: string): string {
  const sections: string[] = [];

  sections.push(
    [
      `Package manager: ${profile.packageManager}`,
      `Stack: ${profile.stack.join(', ') || 'unknown'}`,
      `Gate commands: ${JSON.stringify(profile.gateCommands)}`,
    ].join('\n'),
  );

  // Inject primary project instruction file (AGENTS.md preferred, else CLAUDE.md / .cursorrules)
  const preferredOrder = ['AGENTS.md', 'CLAUDE.md', '.cursorrules'];
  for (const name of preferredOrder) {
    if (profile.instructionFiles.includes(name)) {
      const fullPath = join(repoPath, name);
      if (existsSync(fullPath)) {
        const content = truncate(readFileSync(fullPath, 'utf8'), 8_000);
        sections.push(`### ${name}\n\n${content}`);
        break;
      }
    }
  }

  if (profile.docsToc.length > 0) {
    const tocLines = profile.docsToc.map((d) => `- \`${d.path}\`: ${d.topic}`).join('\n');
    sections.push(
      `### Documentation Table of Contents (read on demand via \`readFile\`)\n${tocLines}`,
    );
  }

  if (userPrompt) {
    const focusBlock = buildAtMentionContext(repoPath, userPrompt);
    if (focusBlock) {
      sections.push(focusBlock);
    }
  }

  return sections.join('\n\n');
}
