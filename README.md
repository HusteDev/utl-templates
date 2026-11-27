# utl-templates

Curated template library for the Universal Template Library Obsidian plugin.

Templates are submitted by pull request. CI validates `meta.yaml` against `schema/meta.schema.json`, rejects unsupported files and unscanned scripts, and builds `dist/index.json` (per-file sha256, pinned URLs, optional ed25519 signature).

## Add a template
1. Create `templates/<id>/meta.yaml` and `template.md` (plus optional image assets).
2. Declare an OSI/CC license in `meta.yaml`. You must own or have rights to the content.
3. Open a PR. Script-bearing templates are not accepted until the scanner ships.

Design: see the plugin repo, `docs/DESIGN.md`.
