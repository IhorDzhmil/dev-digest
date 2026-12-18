# docs/ — cross-cutting documentation

Docs that span more than one package. Package-specific docs live next to the code
in `<part>/docs/` (client, server, reviewer-core, server/src/modules/repo-intel).

| File | Read when |
|------|-----------|
| [architecture.md](architecture.md) | a change crosses client ↔ server ↔ reviewer-core, or you need the end-to-end "import PR → findings in UI" flow |
| [agent-prompts/README.md](agent-prompts/README.md) | editing a built-in reviewer prompt or choosing a model |
| [../TESTING.md](../TESTING.md) | adding tests or changing CI workflows |
| [../README.md](../README.md) | setup, quick start, roadmap (M1–M8) |

Per-package entry points: [client](../client/docs/README.md) ·
[server](../server/docs/README.md) · [reviewer-core](../reviewer-core/docs/README.md) ·
[repo-intel](../server/src/modules/repo-intel/docs/README.md).
