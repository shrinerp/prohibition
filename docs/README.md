# Documentation

This directory contains project documentation maintained by both humans and AI agents.

## Conventions

- **Keep docs current:** When making changes that affect documented behavior, update the relevant docs in the same PR.
- **One topic per file:** Each markdown file covers a single topic.
- **Link, don't duplicate:** Reference other docs rather than copying content.
- **Use concrete examples:** Include code snippets, commands, and expected outputs.

## Agent Guidelines

When Claude creates or updates documentation:
- Use file paths relative to project root
- Include runnable commands with expected outputs
- Update cross-references when renaming or moving content
- Never create tracking/planning documents here — use GitHub Issues instead

## Structure

| File/Dir | Purpose |
|----------|---------|
| `docs/README.md` | This file — documentation conventions |
| `agent_docs/` | Agent reference docs (build commands, project structure, key files) |
| `CLAUDE.md` | Claude Code instructions and project conventions |
| `migrations/` | Database schema history |
