# utl-templates

Curated template library for the Universal Template Library Obsidian plugin.

Templates are submitted by pull request. CI validates `meta.yaml` against `schema/meta.schema.json`, rejects unsupported files and risky scripts, and builds `dist/index.json` (per-file sha256, pinned URLs, optional ed25519 signature).

## Add a template
1. Create `templates/<id>/meta.yaml` and `template.md` (plus optional image assets).
2. Declare an OSI/CC license in `meta.yaml`. You must own or have rights to the content.
3. Open a PR. CI scans every script (Templater `<% %>`, `dataviewjs`, inline `$=`) with an allowlist scanner.
   - `none`/`low`: accepted if the rest of the checks pass.
   - `elevated` (e.g. creates files): needs maintainer `reviewNotes` in `meta.yaml` after review.
   - `high` (network, exec, `eval`, obfuscation, unparseable code): rejected.
   - Declare `syntax`, `requires.plugins` and `capabilities` to match what the scanner detects.

Design: see the plugin repo, `docs/DESIGN.md`.

`tools/vendor/scanner.mjs` is built from the plugin repo (`npm run build:scanner`). Update it by copying the new build.
