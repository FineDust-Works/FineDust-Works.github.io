#!/usr/bin/env node
/* FineDust Works — static prerender.

   Project content lives in github.com/cheesedongjin/finedust-works-content and the
   pages render it in the browser at runtime. Crawlers, link previews and no-JS readers
   only see the HTML the server returns, so this script writes that content into the
   HTML too:

     index.html               Lab rows                 (between prerender:lab markers)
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
const MEDIA_BASE = REMOTE; // the browser loads media from the content repo either way

/* ---------- content ---------- */
async function readJSON(rel) {
  if (localDir) return JSON.parse(await readFile(path.join(localDir, rel), "utf8"));
  const res = await fetch(REMOTE + rel, { cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} ${REMOTE + rel}`);
  return res.json();
}

/* Reuse the browser helpers (esc, inline, md, statusHTML, projectUrl) so the
   prerendered markup can't drift from what the runtime renders. */
async function loadHelpers() {
  const code = await readFile(path.join(ROOT, "js/content.js"), "utf8");
  const sandbox = { window: {}, location: { search: "" }, URLSearchParams, fetch };
  vm.runInNewContext(code, sandbox);
  return sandbox.window.FDContent;
}

const media = (p, src) => {
  if (!src) return "";
  if (/^(https?:)?\/\//.test(src) || src.startsWith("/") || src.startsWith("data:")) return src;
  return `${MEDIA_BASE}projects/${p.id}/${src}`;
};
const absolute = (u) => (u.startsWith("/") && !u.startsWith("//") ? SITE + u : u);
const plain = (s) => String(s ?? "").replace(/\*\*|`/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
const clip = (s, n = 155) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const pad = (n) => String(n).padStart(2, "0");
const has = (v) => (Array.isArray(v) ? v.length > 0 : !!v);

/* ---------- html helpers ---------- */
function replaceBetween(html, name, inner, file) {
  const re = new RegExp(`(<!-- prerender:${name} -->)[\\s\\S]*?(<!-- /prerender:${name} -->)`);
  if (!re.test(html)) throw new Error(`${file}: missing <!-- prerender:${name} --> markers`);
  return html.replace(re, `$1\n${inner}\n$2`);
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
    html = html.replace(re, val);
  }
  return html;
}

/* ---------- renderers (mirror js/main.js and js/projects.js markup) ---------- */
const labRow = (p, catName, C) => `          <li class="lab__item reveal">
            ${C.statusHTML(p.status)}
            <h3><a class="lab__link" href="${C.projectUrl(p.id)}">${C.esc(p.name)}<span class="lab__arrow" aria-hidden="true">↗</span></a></h3>
            <p>${C.esc(p.tagline)}</p>
            <span class="lab__cat">${C.esc([catName(p.category), (p.tags || [])[0]].filter(Boolean).join(" · "))}</span>
          </li>`;

function listView(site, list, C) {
  const { esc } = C;
  const card = (p) => {
    const cat = site.categories.find((c) => c.id === p.category);
    const cover = p.cover
      ? `<div class="pcard__media"><img src="${esc(media(p, p.cover.src))}" alt="${esc(p.cover.alt || "")}" loading="lazy" /></div>`
      : `<div class="pcard__media pcard__media--empty" aria-hidden="true"><span>${esc(p.name)}</span></div>`;
    return `<li class="pcard">
            <a class="pcard__link" href="${C.projectUrl(p.id)}">
              ${cover}
              <div class="pcard__body">
                <div class="pcard__meta">${C.statusHTML(p.status)}<span>${esc(cat ? cat.name : "")}${p.version ? ` · v${esc(p.version)}` : ""}</span></div>
                <h3 class="pcard__name">${esc(p.name)}<span class="lab__arrow" aria-hidden="true">↗</span></h3>
                <p class="pcard__tagline">${esc(p.tagline)}</p>
                ${has(p.stack) ? `<ul class="tags">${p.stack.slice(0, 5).map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
              </div>
            </a>
          </li>`;
  };
  const groups = site.categories.map((c) => {
    const items = list.filter((p) => p.category === c.id);
    return `<section class="pgroup${items.length ? "" : " pgroup--empty"}" data-cat="${c.id}" id="${c.id}">
          <header class="pgroup__head">
            <span class="card__no">/${esc(c.no)}</span>
            <h2 class="pgroup__name">${esc(c.name)}</h2>
            <p class="pgroup__summary">${esc(c.summary)}</p>
            <span class="pgroup__count">${items.length ? pad(items.length) : `<span class="pgroup__soon">Coming soon</span>`}</span>
          </header>
          ${items.length ? `<ul class="pcards">${items.map(card).join("")}</ul>` : ""}
        </section>`;
  }).join("\n");
  return `      <section class="section plist">
        <div class="wrap">
          <header class="section__head section__head--row">
            <div>
              <p class="kicker">Projects</p>
              <h1 class="h2"><em>여섯 가지 분야</em>의 프로젝트</h1>
            </div>
            <p class="section__note">FineDust Works에서 만들고 있는 프로젝트입니다. 각 프로젝트의 기능, 기술 구조, 개발 과정, 업데이트 기록을 볼 수 있습니다.</p>
          </header>
          <div class="pgroups">${groups}</div>
        </div>
      </section>`;
}

function detailView(p, site, all, C) {
  const { esc, inline, md } = C;
  const cat = site.categories.find((c) => c.id === p.category);
  const fullName = typeof p.fullName === "string" ? p.fullName.trim() : "";
  const showFullName = fullName && fullName !== String(p.name ?? "").trim();
  const github = p.githubVisibility === "public" && typeof p.github === "string"
    && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(p.github) ? p.github : "";
  const primary = (p.links || []).filter((l) => l.primary);
  const rest = (p.links || []).filter((l) => !l.primary);
  const idx = all.findIndex((x) => x.id === p.id);
  const prev = all[idx - 1], next = all[idx + 1];
  const o = p.overview || {};
  const sec = (kicker, title, body) =>
    `<section class="psec"><header class="psec__head"><p class="kicker">${esc(kicker)}</p>${title ? `<h2 class="psec__title">${title}</h2>` : ""}</header>${body}</section>`;
  const facts = [["Status", C.status(p.status).label], ["Domain", cat ? cat.name : "—"], ["Version", p.version || "—"], ["Updated", p.updated || "—"]];

  return `      <section class="phero">
        <div class="wrap phero__grid">
          <div class="phero__text">
            <nav class="pcrumb" aria-label="위치"><a href="/projects/">Projects</a><span>/</span><a href="/projects/?category=${esc(p.category)}">${esc(cat ? cat.name : p.category)}</a></nav>
            <div class="phero__meta">${C.statusHTML(p.status)}${p.version ? `<span>v${esc(p.version)}</span>` : ""}${p.updated ? `<span>Updated ${esc(p.updated)}</span>` : ""}</div>
            <h1 class="phero__title">${esc(p.name)}</h1>
            ${showFullName ? `<p class="phero__full">${esc(fullName)}</p>` : ""}
            <p class="phero__tagline">${esc(p.tagline)}</p>
            <div class="prose phero__summary">${md(p.summary)}</div>
            ${(primary.length || rest.length || github) ? `<div class="hero__actions phero__actions">
              ${primary.map((l) => `<a class="btn btn--solid" href="${esc(l.url)}" target="_blank" rel="noopener"><span class="btn__face">${esc(l.label)}<span class="btn__arrow" aria-hidden="true">↗</span></span></a>`).join("")}
              ${github ? `<a class="btn btn--ghost" href="${esc(github)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(p.name)} GitHub 저장소 (새 탭)"><span class="btn__face">GitHub<span class="btn__arrow" aria-hidden="true">↗</span></span></a>` : ""}
              ${rest.slice(0, 2).map((l) => `<a class="btn btn--ghost" href="${esc(l.url)}" target="_blank" rel="noopener"><span class="btn__face">${esc(l.label)}</span></a>`).join("")}
            </div>` : ""}
          </div>
          ${p.cover ? `<figure class="phero__cover"><button class="pgallery__btn" data-cover aria-label="대표 이미지 크게 보기"><img src="${esc(media(p, p.cover.src))}" alt="${esc(p.cover.alt || "")}" /></button></figure>` : ""}
        </div>
      </section>
      <div class="ppanels wrap">
        <section class="ppanel" id="panel-overview">
          <dl class="pfacts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
          <div class="pcols">
            ${o.concept ? sec("Concept", "핵심 컨셉", `<div class="prose">${md(o.concept)}</div>`) : ""}
            ${o.motivation ? sec("Motivation", "개발 동기", `<div class="prose">${md(o.motivation)}</div>`) : ""}
          </div>
          ${has(o.highlights) ? sec("Highlights", "한눈에 보기", `<ol class="plist-rows">${o.highlights.map((h, i) => `<li><span class="card__no">/${pad(i + 1)}</span><span>${inline(h)}</span></li>`).join("")}</ol>`) : ""}
          ${has(p.stack) ? sec("Stack", "", `<ul class="tags tags--lg">${p.stack.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`) : ""}
          ${has(p.features) ? sec("Features", "주요 기능", `<ol class="plist-rows">${p.features.map((f, i) => `<li><span class="card__no">/${pad(i + 1)}</span><span><strong>${esc(f.title)}</strong>${f.summary ? ` — ${inline(f.summary)}` : ""}</span></li>`).join("")}</ol>`) : ""}
        </section>
      </div>
      <nav class="pnext wrap" aria-label="다른 프로젝트">
        ${prev ? `<a href="${C.projectUrl(prev.id)}"><span class="kicker">← Previous</span><strong>${esc(prev.name)}</strong></a>` : "<span></span>"}
        <a class="pnext__all" href="/projects/"><span class="kicker">All projects</span><strong>모든 프로젝트</strong></a>
        ${next ? `<a href="${C.projectUrl(next.id)}" class="pnext__r"><span class="kicker">Next →</span><strong>${esc(next.name)}</strong></a>` : "<span></span>"}
      </nav>`;
}

/* ---------- main ---------- */
const C = await loadHelpers();
const site = await readJSON("site.json");
const all = [];
for (const id of site.projects) {
  if (!/^[a-z0-9-]+$/.test(id)) { console.warn(`skip bad id: ${id}`); continue; }
  try { all.push(await readJSON(`projects/${id}/project.json`)); }
  catch (e) { console.warn(`skip ${id}: ${e.message}`); }
}
if (!all.length) throw new Error("no projects loaded — refusing to overwrite pages");
const catName = (id) => (site.categories.find((c) => c.id === id) || {}).name || "";

// index.html — Lab rows
const indexPath = path.join(ROOT, "index.html");
let index = await readFile(indexPath, "utf8");
index = replaceBetween(index, "lab", all.map((p) => labRow(p, catName, C)).join("\n"), "index.html");
await writeFile(indexPath, index);

// projects/index.html — list (also the template for detail pages)
const listPath = path.join(ROOT, "projects/index.html");
let template = await readFile(listPath, "utf8");
template = replaceBetween(template, "projects", listView(site, all, C), "projects/index.html");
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
    image: p.cover ? absolute(media(p, p.cover.src)) : `${SITE}/assets/og.png`,
    type: "article",
  }, C);
  html = html.replace(' aria-current="page"', "");
  html = replaceBetween(html, "projects", detailView(p, site, all, C), `projects/${p.id}`);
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
