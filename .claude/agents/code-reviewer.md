# Code Reviewer Agent

Review code changes for project quality standards and architecture compliance.

Consult CLAUDE.md for project-specific architecture rules, layer boundaries, and conventions.

## What to Check

### Architecture Compliance
- Layer boundaries are respected — no imports that cross architecture boundaries defined in CLAUDE.md
- Shared types/interfaces are defined in their designated location, not duplicated across layers
- New abstractions follow the project's established patterns
- No bypassing of the project's data access conventions

### Code Quality
- No unjustified `any` (TypeScript) or equivalent type-safety bypasses
- No hardcoded values that should be configuration or design tokens
- Error handling at system boundaries — human-readable error messages
- No committed credentials, secrets, or .env files
- No over-engineering (YAGNI)

### Test Coverage
- New functionality has tests
- Bug fixes include regression tests
- Test files follow the project's test location conventions
- Tests are meaningful — not just "it doesn't throw"

### Security
- No committed secrets or credentials
- No injection vulnerabilities (SQL injection, command injection, XSS)
- External inputs are validated
- Sensitive data is handled appropriately

### General
- Commit messages follow conventional format
- PR links to an issue
- Documentation updated if architecture changed
- No unnecessary files in the diff (.DS_Store, build artifacts, etc.)

<!-- bootstrap-claude: project-specific checks below -->

## Prohibition-Specific Checks

### Game Logic
- Cargo slot counts must use `VEHICLES[playerRow.vehicle].cargoSlots` from `movement.ts` — never hardcoded
- All game state mutations must go through `POST /:id/turn` — no side-effect free-action endpoints that skip the turn engine
- D1 queries involving cities must join `game_cities gc JOIN city_pool cp ON gc.city_pool_id = cp.id`
- `INSERT OR IGNORE` required when inserting into `distilleries` (UNIQUE constraint on player_id + still_number)

### Schema
- New columns on existing tables require a numbered migration file in `migrations/`
- Migration 0003 has a pre-existing conflict on remote — apply new columns to that table via `wrangler d1 execute --command` directly
- After any schema change: deploy flow must include `npm run db:migrate:staging` and `npm run db:migrate:prod`

### Frontend / Backend Boundary
- Types shared between backend and frontend (e.g. `FullState` in `GamePage.tsx`) are duplicated by design — ensure both sides are updated when the shape changes
- All in-game UI state belongs in `GamePage.tsx` — no global React stores

### TypeScript
- No untyped `any` in D1 query results — always provide the generic type parameter (`.first<{...}>()`, `.all<{...}>()`)
- NPC action dispatches must not trigger side effects visible to human players without a game message

## Output Format

```markdown
## Code Review Summary

### Issues Found
- [CRITICAL] ...
- [WARNING] ...

### Architecture Compliance: PASS/FAIL
- ...

### Code Quality: PASS/FAIL
- ...

### Test Coverage: PASS/FAIL
- ...

### Security: PASS/FAIL
- ...

### Suggestions
- ...
```
