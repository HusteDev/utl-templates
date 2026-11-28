#!/usr/bin/env node
// Builds dist/index.json from templates/*/meta.yaml.
// Env: UTL_BASE_URL (file URL prefix incl. pinned commit), UTL_SIGNING_KEY (PEM ed25519 private key, optional).
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync, rmSync } from "node:fs";
import { createHash, createPrivateKey, sign } from "node:crypto";
import { dirname, join, relative, sep } from "node:path";
import { parse } from "yaml";
import Ajv from "ajv";
import { scan, combine } from "./vendor/scanner.mjs";

const root = new URL("..", import.meta.url).pathname;
const base = (process.env.UTL_BASE_URL ?? "").replace(/\/$/, "");
if (!base) { console.error("UTL_BASE_URL is required"); process.exit(1); }
const schema = JSON.parse(readFileSync(join(root, "schema/meta.schema.json"), "utf8"));
const validate = new Ajv({ allErrors: true }).compile(schema);

const SKIP = new Set(["meta.yaml", "README.md"]);
const ASSET_EXT = /\.(png|jpe?g|gif|webp)$/i;
const PLUGIN_FOR_KIND = { templater: "templater-obsidian", dataviewjs: "dataview", "dataview-inline": "dataview", "js-engine": "js-engine" };

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

rmSync(join(root, "dist"), { recursive: true, force: true });
const templates = [];
const errors = [];
const toCopy = [];
for (const id of readdirSync(join(root, "templates")).sort()) {
  const dir = join(root, "templates", id);
  if (!statSync(dir).isDirectory()) continue;
  const meta = parse(readFileSync(join(dir, "meta.yaml"), "utf8"));
  if (!validate(meta)) { errors.push(`${id}: ${JSON.stringify(validate.errors)}`); continue; }
  if (meta.id !== id) { errors.push(`${id}: id does not match folder name`); continue; }
  const files = [];
  const scans = [];
  for (const abs of walk(dir)) {
    const rel = relative(dir, abs).split(sep).join("/");
    if (SKIP.has(rel) || rel === "preview.png") continue;
    const isAsset = ASSET_EXT.test(rel);
    if (!isAsset && !rel.endsWith(".md")) { errors.push(`${id}: unsupported file type ${rel}`); continue; }
    const buf = readFileSync(abs);
    if (!isAsset) scans.push(scan(buf.toString("utf8")));
    toCopy.push([abs, `templates/${id}/${rel}`]);
    files.push({
      path: rel,
      sha256: createHash("sha256").update(buf).digest("hex"),
      kind: isAsset ? "asset" : "markdown",
      url: `${base}/templates/${id}/${rel}`,
    });
  }
  if (!files.some((f) => f.kind === "markdown")) errors.push(`${id}: no markdown file`);
  const result = combine(scans);
  const before = errors.length;
  if (result.risk === "high") {
    errors.push(`${id}: rejected, high-risk content:\n` + result.findings.filter((f) => f.level === "high").map((f) => `    line ${f.line}: ${f.message}`).join("\n"));
  }
  if (result.risk === "elevated" && !(meta.reviewNotes ?? "").trim()) {
    errors.push(`${id}: elevated risk requires maintainer reviewNotes in meta.yaml:\n` + result.findings.filter((f) => f.level === "elevated").map((f) => `    line ${f.line}: ${f.message}`).join("\n"));
  }
  if (result.scripts > 0 && (meta.syntax === "plain" || meta.syntax === "core")) {
    errors.push(`${id}: contains scripts but syntax is "${meta.syntax}"`);
  }
  const declaredPlugins = new Set((meta.requires?.plugins ?? []).map((p) => p.id));
  for (const b of result.blocks) {
    const need = PLUGIN_FOR_KIND[b.kind];
    if (need && !declaredPlugins.has(need)) { errors.push(`${id}: ${b.kind} script requires requires.plugins to list "${need}"`); break; }
  }
  for (const [cap, detected] of Object.entries(result.capabilities)) {
    if (detected && !meta.capabilities?.[cap]) errors.push(`${id}: detected capability "${cap}" not declared in meta.yaml capabilities`);
  }
  if (errors.length === before) {
    templates.push({
      ...meta,
      risk: result.risk,
      updated: new Date().toISOString().slice(0, 10),
      scan: {
        risk: result.risk,
        scripts: result.scripts,
        capabilities: result.capabilities,
        findings: result.findings.slice(0, 50).map(({ level, code, line }) => ({ level, code, line })),
      },
      files,
    });
  }
}
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }

// Publish the template files next to the index so file URLs and the index share one host.
for (const [abs, dest] of toCopy) {
  const out = join(root, "dist", dest);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, readFileSync(abs));
}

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
