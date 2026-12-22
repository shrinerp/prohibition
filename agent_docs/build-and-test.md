# Build & Test Commands
> Reference document. Loaded by workflow commands when running build/test operations.

| Command | Purpose |
|---------|---------|
| `npm test && npm run typecheck` | **Full validation — hard gate before completing any work** |
| `npm test` | Run Vitest test suite |
| `npm run typecheck` | TypeScript type check (`tsc --noEmit`). Covers the Worker only; `src/frontend` is excluded |
| `CHASE_REPORT=1 npx vitest run tests/chaseBalance.test.ts` | Print the getaway chase escape-rate table (about a minute) |
| `npm run dev` | Local dev server via wrangler (Worker + D1) |
| `npm run build:frontend` | Build React SPA to `dist/frontend/` |
| `npm run deploy:staging` | Build frontend + deploy Worker to staging |
| `npm run db:migrate:staging` | Apply D1 migrations to staging DB |
| `npm run promote` | Deploy Worker to production (reuses last frontend build) |
| `npm run db:migrate:prod` | Apply D1 migrations to production DB |

## Deploy Flow

Always follow this order when deploying schema changes:

```
npm run deploy:staging
npm run db:migrate:staging
npm run promote
npm run db:migrate:prod
```

If a migration conflicts on remote (e.g. column already exists), apply directly:
```
npx wrangler d1 execute prohibition --remote --command "ALTER TABLE ..."
```
