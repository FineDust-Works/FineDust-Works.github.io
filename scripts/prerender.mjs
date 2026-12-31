#!/usr/bin/env node
/* FineDust Works — static prerender.

   Project content lives in github.com/cheesedongjin/finedust-works-content and the
   pages render it in the browser at runtime. Crawlers, link previews and no-JS readers
   only see the HTML the server returns, so this script writes that content into the
   HTML too:

     index.html               project grid             (between prerender:works markers)
     projects/index.html      project list             (between prerender:projects markers)
     projects/<id>/index.html one page per project     (own title, description, canonical, og:*)
     sitemap.xml              every page above

   The runtime scripts still fetch the live JSON and re-render on top, so editing the
   content repo keeps updating the site immediately; this only refreshes the snapshot.

   Usage:  node scripts/prerender.mjs              # read the content repo on GitHub
           node scripts/prerender.mjs ./content    # read a local clone instead
   No dependencies; Node 18+. */

import { readFile, writeFile, mkdir, readdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://finedustworks.com";
const REMOTE = "https://raw.githubusercontent.com/cheesedongjin/finedust-works-content/main/";
const localDir = process.argv[2] ? path.resolve(process.argv[2]) : null;

/* ---------- content ---------- */
async function readJSON(rel) {
  if (localDir) return JSON.parse(await readFile(path.join(localDir, rel), "utf8"));
  const res = await fetch(REMOTE + rel, { cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} ${REMOTE + rel}`);
  return res.json();
}

/* Run the browser's own renderers (js/content.js, js/render.js), so the snapshot
   can't drift from what the live page shows. Media URLs point at the content repo. */
async function loadRenderers() {
  const sandbox = { window: {}, location: { search: "" }, URLSearchParams, fetch };
  vm.createContext(sandbox);
  for (const file of ["js/content.js", "js/render.js"]) {
    vm.runInContext(await readFile(path.join(ROOT, file), "utf8"), sandbox, { filename: file });
  }
  return { C: sandbox.window.FDContent, R: sandbox.window.FDRender };
}

const absolute = (u) => (u.startsWith("/") && !u.startsWith("//") ? SITE + u : u);
const plain = (s) => String(s ?? "").replace(/\*\*|`/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
const clip = (s, n = 155) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/* ---------- html helpers ---------- */
function replaceBetween(html, name, inner, file) {
  const re = new RegExp(`(<!-- prerender:${name} -->)[\\s\\S]*?(<!-- /prerender:${name} -->)`);
  if (!re.test(html)) throw new Error(`${file}: missing <!-- prerender:${name} --> markers`);
  return html.replace(re, (_, open, close) => `${open}\n${inner}\n${close}`);
}
function setHead(html, { title, description, url, image, type }, C) {
  const a = (s) => C.esc(s);
  const rules = [
    [/<title>[\s\S]*?<\/title>/, `<title>${a(title)}</title>`],
    [/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${a(description)}" />`],
    [/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${a(url)}" />`],
    [/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${a(title)}" />`],
    [/<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${a(description)}" />`],
    [/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${a(url)}" />`],
    [/<meta property="og:type" content="[^"]*" \/>/, `<meta property="og:type" content="${a(type)}" />`],
    [/<meta property="og:image" content="[^"]*" \/>/, `<meta property="og:image" content="${a(image)}" />`],
  ];
  for (const [re, val] of rules) {
    if (!re.test(html)) throw new Error(`head tag not found: ${re}`);
    html = html.replace(re, () => val);
  }
  return html;
}

/* ---------- main ---------- */
const { C, R } = await loadRenderers();
const site = await readJSON("site.json");
const all = [];
for (const id of site.projects) {
  if (!/^[a-z0-9-]+$/.test(id)) { console.warn(`skip bad id: ${id}`); continue; }
  try { all.push(await readJSON(`projects/${id}/project.json`)); }
  catch (e) { console.warn(`skip ${id}: ${e.message}`); }
}
if (!all.length) throw new Error("no projects loaded — refusing to overwrite pages");

// index.html — project grid
const indexPath = path.join(ROOT, "index.html");
let index = await readFile(indexPath, "utf8");
index = replaceBetween(index, "works", R.workItems(all), "index.html");
await writeFile(indexPath, index);

// projects/index.html — list (also the template for detail pages)
const listPath = path.join(ROOT, "projects/index.html");
let template = await readFile(listPath, "utf8");
template = replaceBetween(template, "projects", R.listView(site, all), "projects/index.html");
await writeFile(listPath, template);

// projects/<id>/index.html
const keep = new Set(all.map((p) => p.id));
for (const entry of await readdir(path.join(ROOT, "projects"), { withFileTypes: true })) {
  // remove pages for projects that left site.json (only folders this script made)
  if (entry.isDirectory() && !keep.has(entry.name) && existsSync(path.join(ROOT, "projects", entry.name, ".prerendered"))) {
    await rm(path.join(ROOT, "projects", entry.name), { recursive: true });
  }
}
for (const p of all) {
  const url = `${SITE}${C.projectUrl(p.id)}`;
  const description = clip(plain(`${p.tagline}. ${p.summary || ""}`));
  let html = setHead(template, {
    title: `${p.name} — FineDust Works`,
    description,
    url,
    // link previews don't draw SVG covers
    image: p.cover && !/\.svg$/i.test(p.cover.src) ? absolute(C.media(p, p.cover.src)) : `${SITE}/assets/og.png`,
    type: "article",
  }, C);
  html = replaceBetween(html, "projects", R.detailView(p, site, all), `projects/${p.id}`);
  const dir = path.join(ROOT, "projects", p.id);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "index.html"), html);
  await writeFile(path.join(dir, ".prerendered"), "generated by scripts/prerender.mjs\n");
}

// sitemap.xml
// lastmod comes from the content, not today's date, so a run with no content change writes no diff
const dated = (p) => (/^\d{4}-\d{2}-\d{2}$/.test(p.updated || "") ? p.updated : "");
const newest = all.map(dated).filter(Boolean).sort().pop() || "2026-01-01";
const urls = [
  { loc: `${SITE}/`, lastmod: newest },
  { loc: `${SITE}/projects/`, lastmod: newest },
  ...all.map((p) => ({ loc: `${SITE}${C.projectUrl(p.id)}`, lastmod: dated(p) || newest })),
];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`).join("\n")}
</urlset>
`;
await writeFile(path.join(ROOT, "sitemap.xml"), sitemap);

console.log(`prerendered ${all.length} projects: ${all.map((p) => p.id).join(", ")}`);
