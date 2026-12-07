---
id: unit-testing
description: Writing fast, deterministic, isolated unit tests with clear arrange-act-assert structure.
---

# Unit Testing Guidelines

## Core Principles
- Tests must be deterministic and isolated: never depend on external networks, real LLM APIs, or shared mutable global state.
- Use in-memory SQLite (`:memory:`) or temporary directories (`mkdtempSync`) cleaned up in `afterEach` / `afterAll`.
- Test behavior and contracts rather than private implementation details.

## Coverage Checklist
- **Happy path:** standard valid input produces the expected output and side effects.
- **Boundary & priority cases:** precedence rules, empty collections, optional fields, zero/limit values.
- **Error paths:** invalid schemas, missing files, path traversal attempts, or malformed frontmatter fail predictably with clear errors.

## Example
```ts
import { describe, expect, test } from 'bun:test';

describe('calculateCost', () => {
  test('computes input and output token cost accurately', () => {
    const cost = calculateCost('anthropic/claude-sonnet-4-5', 1_000_000, 500_000);
    expect(cost).toBeCloseTo(10.5, 6);
  });
});
```
