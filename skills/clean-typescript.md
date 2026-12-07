---
id: clean-typescript
description: Strict TypeScript conventions, type safety, narrow interfaces, and maintainable module structure.
---

# Clean TypeScript Guidelines

## Type Safety
- Avoid `any`; use `unknown` and narrow with type guards or Zod schemas at system boundaries.
- Use `import type` for type-only imports (`verbatimModuleSyntax` compatible) so frontend and backend boundaries stay clean.
- Prefer discriminated unions over bags of optional booleans for mutually exclusive states (e.g., `status: 'ready' | 'needs_clarification'`).
- Handle indexed access safely (`noUncheckedIndexedAccess`); check for `undefined` before dereferencing array or map lookups.

## Design & Modularity
- Keep functions small, cohesive, and single-purpose with explicit return types on exported APIs.
- Depend on small interfaces at module boundaries rather than concrete implementations.
- Return structured errors or explicit result objects rather than swallowing exceptions silently.

## Example
```ts
export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export function parseJson<T>(raw: string, validate: (v: unknown) => T): Result<T> {
  try {
    return { ok: true, data: validate(JSON.parse(raw)) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
```
