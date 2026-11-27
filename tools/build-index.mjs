#!/usr/bin/env node
// Builds dist/index.json from templates/*/meta.yaml.
// Env: UTL_BASE_URL (file URL prefix incl. pinned commit), UTL_SIGNING_KEY (PEM ed25519 private key, optional).
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { createHash, createPrivateKey, sign } from "node:crypto";
import { join, relative, sep } from "node:path";
import { parse } from "yaml";
import Ajv from "ajv";

const root = new URL("..", import.meta.url).pathname;
const base = (process.env.UTL_BASE_URL ?? "").replace(/\/$/, "");
if (!base) { console.error("UTL_BASE_URL is required"); process.exit(1); }
const schema = JSON.parse(readFileSync(join(root, "schema/meta.schema.json"), "utf8"));
const validate = new Ajv({ allErrors: true }).compile(schema);

const SKIP = new Set(["meta.yaml", "README.md"]);
const ASSET_EXT = /\.(png|jpe?g|gif|webp)$/i;
const SCRIPT_PATTERNS = [/<%/, /```\s*dataviewjs/i, /```\s*js\b/i, /<script/i];

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const templates = [];
const errors = [];
for (const id of readdirSync(join(root, "templates")).sort()) {
  const dir = join(root, "templates", id);
  if (!statSync(dir).isDirectory()) continue;
  const meta = parse(readFileSync(join(dir, "meta.yaml"), "utf8"));
  if (!validate(meta)) { errors.push(`${id}: ${JSON.stringify(validate.errors)}`); continue; }
  if (meta.id !== id) { errors.push(`${id}: id does not match folder name`); continue; }
  const files = [];
  for (const abs of walk(dir)) {
    const rel = relative(dir, abs).split(sep).join("/");
    if (SKIP.has(rel) || rel === "preview.png") continue;
    const isAsset = ASSET_EXT.test(rel);
    if (!isAsset && !rel.endsWith(".md")) { errors.push(`${id}: unsupported file type ${rel}`); continue; }
    const buf = readFileSync(abs);
    if (!isAsset) {
      const text = buf.toString("utf8");
      if (SCRIPT_PATTERNS.some((re) => re.test(text)) || meta.syntax === "templater" || meta.syntax === "dataview") {
        errors.push(`${id}: script content in ${rel}; script scanner not implemented yet (Phase 2)`);
      }
    }
    files.push({
      path: rel,
      sha256: createHash("sha256").update(buf).digest("hex"),
      kind: isAsset ? "asset" : "markdown",
      url: `${base}/templates/${id}/${rel}`,
    });
  }
  if (!files.some((f) => f.kind === "markdown")) errors.push(`${id}: no markdown file`);
  templates.push({ ...meta, risk: "none", updated: new Date().toISOString().slice(0, 10), files });
}
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }

let revoked = [];
try { revoked = JSON.parse(readFileSync(join(root, "revoked.json"), "utf8")); } catch { /* none */ }

const index = { schemaVersion: 1, generated: new Date().toISOString(), templates, revoked };
mkdirSync(join(root, "dist"), { recursive: true });
const json = JSON.stringify(index, null, 2);
writeFileSync(join(root, "dist/index.json"), json);
if (process.env.UTL_SIGNING_KEY) {
  const sig = sign(null, Buffer.from(json), createPrivateKey(process.env.UTL_SIGNING_KEY));
  writeFileSync(join(root, "dist/index.json.sig"), sig.toString("base64"));
  console.log("signed");
} else console.log("unsigned (no UTL_SIGNING_KEY)");
console.log(`index: ${templates.length} templates`);
