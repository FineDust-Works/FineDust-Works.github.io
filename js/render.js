/* FineDust Works — markup for project tiles, the project index and project pages.
   Pure string functions with no DOM access: the browser (main.js, projects.js) and
   scripts/prerender.mjs both use them, so the static snapshot and the live page match. */
window.FDRender = (() => {
  "use strict";
  const C = window.FDContent;
  const { esc, inline, md } = C;

  /* ---------- tiles ----------
     A tile is one flat colour with the project's own mark on it, and one screenshot on hover.
       color   background
       mark    image path: "/assets/…" in this repo, or relative to the project's content folder
       width   mark width, tuned by eye so the marks carry similar weight
       peek    hover screenshot; `at` is its object-position
       action  short label for the primary link (default: the link's own label)
     A project can set any of these in a `tile` object in its project.json; that wins.
     Without any settings the tile shows the cover image on neutral grey. */
  const TILES = {
    fdpt: { color: "#2024cc", mark: "/assets/marks/fdpt.svg", width: "41%", peek: { src: "media/feature-3d.webp", at: "42% 50%" }, action: "열기" },
    pimpi: { color: "#f4e6da", mark: "media/pimpi-main.png", width: "66%" },
    soundfunnel: { color: "#ff7a00", mark: "/assets/marks/soundfunnel.svg", width: "46%", peek: { src: "media/receiver-main.png", at: "50% 29%" }, action: "내려받기" },
    "human-describes-in-game": { color: "#eeece2", mark: "/assets/marks/human-describes-in-game.svg", width: "66%", peek: { src: "media/guess.jpg", at: "51.5% 50%" }, action: "플레이" },
    "country-game": { color: "#2b5268", mark: "/assets/marks/country-game.svg", width: "55%", peek: { src: "media/mobile-play.webp", at: "50% 0" }, action: "플레이" },
    trickypedia: { color: "#15181a", mark: "/assets/marks/trickypedia.svg", width: "40%", peek: { src: "media/play.webp", at: "0 0" }, action: "플레이" },
  };
  const tileOf = (p) => ({ ...TILES[p.id], ...p.tile });

  const has = (v) => (Array.isArray(v) ? v.length > 0 : !!v);
  const hasText = (v) => typeof v === "string" && v.trim().length > 0;
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9가-힣]+/g, "-").replace(/^-|-$/g, "");

  function tileInner(p, withPeek) {
    const t = tileOf(p);
    const mark = t.mark || (p.cover && p.cover.src);
    return `${mark ? `<img class="tile__mark" src="${esc(C.media(p, mark))}" style="--w:${esc(t.width || "76%")}" alt="" />` : `<span class="tile__name">${esc(p.name)}</span>`}${
      withPeek && t.peek ? `<img class="tile__peek" src="${esc(C.media(p, t.peek.src))}" style="object-position:${esc(t.peek.at || "50% 50%")}" alt="" loading="lazy" />` : ""}`;
  }
  const tileStyle = (p) => { const c = tileOf(p).color; return c ? ` style="background:${esc(c)}"` : ""; };

  /** One project in the grid (home and /projects/). `h` is the heading level. */
  function workItem(p, h = "h2") {
    const url = C.projectUrl(p.id);
    const link = (p.links || []).find((l) => l.primary);
    const label = link && (tileOf(p).action || link.label);
    return `<li class="work" data-cat="${esc(p.category)}">
            <a class="tile" href="${url}"${tileStyle(p)} tabindex="-1" aria-hidden="true">${tileInner(p, true)}</a>
            <div class="work__row"><${h}><a href="${url}">${esc(p.name)}</a></${h}>${
      link ? `<a class="link" href="${esc(link.url)}" target="_blank" rel="noopener" aria-label="${esc(`${p.name} ${label} (새 탭)`)}">${esc(label)}</a>`
        : `<span>${esc(C.status(p.status))}</span>`}</div>
            <p>${esc(p.tagline)}</p>
          </li>`;
  }
  const workItems = (list, h) => list.map((p) => workItem(p, h)).join("\n          ");

  /* ---------- /projects/ ---------- */
  function listView(site, list) {
    // only categories that have something in them; new ones appear with their first project
    const cats = site.categories.filter((c) => list.some((p) => p.category === c.id));
    return `<div class="page">
        <h1 class="title">프로젝트</h1>
        ${cats.length > 1 ? `<div class="filter" role="group" aria-label="분야별로 보기">
          <button type="button" data-cat="" aria-pressed="true">전체</button>
          ${cats.map((c) => `<button type="button" data-cat="${esc(c.id)}" aria-pressed="false">${esc(c.name)}</button>`).join("\n          ")}
        </div>` : ""}
        <ul class="works">
          ${workItems(list)}
        </ul>
      </div>`;
  }

  /* ---------- project page sections ---------- */
  const part = (title, body) => `<section class="part">${title ? `<h3>${esc(title)}</h3>` : ""}${body}</section>`;
  const prose = (s) => `<div class="prose">${md(s)}</div>`;
  const bullets = (list) => `<ul class="bullets">${list.map((x) => `<li>${inline(x)}</li>`).join("")}</ul>`;
  const terms = (rows) => {
    const kept = rows.filter(([, v]) => hasText(v));
    return kept.length ? `<dl class="terms">${kept.map(([k, v]) => `<div><dt>${k}</dt><dd>${inline(v)}</dd></div>`).join("")}</dl>` : "";
  };
  const linkRows = (rows) => `<ul class="rows">${rows.map(([url, label, note]) =>
    `<li><a href="${esc(url)}" target="_blank" rel="noopener"><span class="link">${esc(label)}</span>${note ? `<span class="rows__note">${note}</span>` : ""}</a></li>`).join("")}</ul>`;

  function figure(p, m) {
    if (!m || !m.src) return "";
    const src = esc(C.media(p, m.src)), alt = esc(m.alt || "");
    const el = m.type === "video" ? `<video src="${src}"${m.poster ? ` poster="${esc(C.media(p, m.poster))}"` : ""} autoplay muted loop playsinline preload="metadata" aria-label="${alt}"></video>`
      : m.type === "embed" ? `<iframe src="${src}" title="${alt}" loading="lazy" allowfullscreen></iframe>`
        : `<button type="button" class="zoom" aria-label="${alt} 크게 보기"><img src="${src}" alt="${alt}" loading="lazy" /></button>`;
    return `<figure class="figure">${el}${m.caption ? `<figcaption>${inline(m.caption)}</figcaption>` : ""}</figure>`;
  }

  const diagram = (d) => `<div class="diagram" data-edges="${esc(JSON.stringify(d.edges || []))}" style="--cols:${d.groups.length}">
      <svg class="diagram__wires" aria-hidden="true"><defs><marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z"></path></marker></defs></svg>
      ${d.groups.map((g) => `<div class="diagram__group"><p>${esc(g.title)}</p>${(g.nodes || []).map((n) =>
    `<div class="diagram__node" data-node="${esc(n.id)}"><strong>${esc(n.label)}</strong>${n.note ? `<span>${esc(n.note)}</span>` : ""}</div>`).join("")}</div>`).join("")}
    </div>`;

  // Each returns "" when the project has nothing for that section, which hides it.
  const SECTIONS = {
    overview(p) {
      const o = p.overview || {};
      return (hasText(o.concept) ? prose(o.concept) : "")
        + (hasText(o.motivation) ? part("만든 이유", prose(o.motivation)) : "")
        + (has(o.highlights) ? part("할 수 있는 것", bullets(o.highlights)) : "")
        + (has(p.stack) ? part("사용한 기술", `<p class="plain">${p.stack.map(esc).join(", ")}</p>`) : "");
    },
    features(p) {
      return has(p.features) ? `<ul class="features">${p.features.map((f) => `<li${f.media ? "" : ' class="is-text"'}>
          ${figure(p, f.media)}
          <div><h3>${esc(f.title)}</h3>${hasText(f.summary) ? `<p class="plain">${inline(f.summary)}</p>` : ""}${
        terms([["작동 방식", f.how], ["쓰임", f.useCase], ["다른 점", f.edge]])}</div>
        </li>`).join("")}</ul>` : "";
    },
    architecture(p) {
      const a = p.architecture || {};
      return (hasText(a.intro) ? prose(a.intro) : "")
        + (a.diagram && has(a.diagram.groups) ? part("전체 구조", diagram(a.diagram)) : "")
        + (has(a.stack) ? part("기술 구성", `<ul class="stack">${a.stack.map((s) =>
          `<li><strong>${esc(s.layer)}</strong><div><p>${(s.items || []).map(esc).join(", ")}</p>${hasText(s.why) ? `<p class="dim">${inline(s.why)}</p>` : ""}</div></li>`).join("")}</ul>`) : "")
        + (has(a.flow) ? part("데이터 흐름", `<ol class="flow">${a.flow.map((s) => `<li><strong>${esc(s.title)}</strong><p>${inline(s.body)}</p></li>`).join("")}</ol>`) : "")
        + (has(a.decisions) ? part("기술 선택 이유", `<div class="pair">${a.decisions.map((d) =>
          `<article><h4>${esc(d.title)}</h4>${terms([["선택", d.choice], ["대안", d.alternatives], ["이유", d.reason]])}</article>`).join("")}</div>`) : "")
        + (has(a.algorithms) ? part("핵심 알고리즘", a.algorithms.map((g) =>
          `<article class="algo"><h4>${esc(g.title)}</h4>${prose(g.body)}${g.code ? `<pre><code>${esc(g.code)}</code></pre>` : ""}</article>`).join("")) : "");
    },
    development(p) {
      const d = p.development || {};
      return (hasText(d.intro) ? prose(d.intro) : "")
        + (has(d.timeline) ? part("지금까지", `<ol class="timeline">${d.timeline.map((t) =>
          `<li><span>${esc(t.phase)}</span><div><h4>${esc(t.title)}</h4>${prose(t.body)}</div></li>`).join("")}</ol>`) : "")
        + (has(d.challenges) ? part("해결한 문제", `<div class="pair">${d.challenges.map((c) =>
          `<article>${terms([["문제", c.problem], ["접근", c.approach], ["결과", c.result]])}</article>`).join("")}</div>`) : "")
        + (has(d.abandoned) ? part("버린 접근법", `<ul class="stack">${d.abandoned.map((x) =>
          `<li><strong>${inline(x.approach)}</strong><p class="dim">${inline(x.why)}</p></li>`).join("")}</ul>`) : "")
        + (has(d.lessons) ? part("배운 점", bullets(d.lessons)) : "");
    },
    changelog(p) {
      const c = p.changelog || {}, road = c.roadmap || [];
      const TYPE = { added: "추가", changed: "변경", fixed: "수정", removed: "삭제" };
      const ROAD = [["next", "다음"], ["later", "나중에"], ["exploring", "검토 중"]].filter(([k]) => road.some((r) => r.status === k));
      return (has(c.releases) ? `<ol class="releases">${c.releases.map((r) => `<li>
          <div><strong>${esc(r.version)}</strong>${r.date ? `<time>${esc(r.date)}</time>` : ""}</div>
          <div><h3>${esc(r.title)}</h3><ul>${(r.changes || []).map((x) => `<li><span>${esc(TYPE[x.type] || x.type)}</span><span>${inline(x.text)}</span></li>`).join("")}</ul></div>
        </li>`).join("")}</ol>` : "")
        + (ROAD.length ? part("앞으로의 계획", `<ul class="stack">${ROAD.map(([k, label]) => road.filter((r) => r.status === k).map((r) =>
          `<li><strong>${label}</strong><div><p>${esc(r.title)}</p>${r.body ? `<p class="dim">${inline(r.body)}</p>` : ""}</div></li>`).join("")).join("")}</ul>`) : "");
    },
  };
  const EXTRAS = {
    // everything is on one page, so skip images the features section already shows
    gallery: (p, x) => {
      const shown = new Set((p.features || []).map((f) => f.media && f.media.src));
      const items = (x.items || []).filter((g) => !shown.has(g.src));
      return items.length ? `${x.intro ? prose(x.intro) : ""}<ul class="gallery">${items.map((g) => `<li>${figure(p, { ...g, type: "image" })}</li>`).join("")}</ul>` : "";
    },
    playground: (p, x) => {
      if (!hasText(x.src)) return "";
      const src = esc(C.media(p, x.src));
      return `${x.intro ? prose(x.intro) : ""}<iframe class="play" src="${src}" style="aspect-ratio:${esc(x.aspect || "16 / 10")}" title="${esc(x.title || p.name)}" allow="fullscreen; clipboard-write" loading="lazy"></iframe>
        <p class="note">${x.note ? `${inline(x.note)} ` : ""}<a class="link" href="${src}" target="_blank" rel="noopener">새 탭에서 열기</a></p>`;
    },
    downloads: (p, x) => (has(x.items) ? (x.intro ? prose(x.intro) : "") + linkRows(x.items.map((d) => [C.media(p, d.url), d.label, inline(d.note || "")])) : ""),
    notes: (p, x) => (x.sections || []).map((s) => part(s.heading, prose(s.body))).join(""),
  };

  // Reading order; keys double as section ids and as the old ?tab= values.
  const ORDER = ["overview", "features", "gallery", "playground", "architecture", "development", "runtime-limitations", "downloads", "changelog"];
  const TITLE = { overview: "개요", features: "기능", gallery: "화면", playground: "체험", architecture: "구조", development: "개발 과정", "runtime-limitations": "사용 조건", downloads: "내려받기", changelog: "변경 기록" };

  function sectionsOf(p) {
    const base = Object.keys(SECTIONS).map((key) => ({ key, title: TITLE[key], html: SECTIONS[key](p) }));
    const extra = (p.extras || []).filter((x) => EXTRAS[x.type]).map((x) => {
      const key = x.type === "notes" ? slug(x.title || x.type) : x.type;
      return { key, title: TITLE[key] || x.title, html: EXTRAS[x.type](p, x) };
    });
    const rank = (s) => (ORDER.includes(s.key) ? ORDER.indexOf(s.key) : ORDER.length);
    return [...base, ...extra].filter((s) => s.html).sort((a, b) => rank(a) - rank(b));
  }

  /* ---------- /projects/<id>/ ---------- */
  function detailView(p, site, all) {
    const cat = site.categories.find((c) => c.id === p.category);
    const fullName = hasText(p.fullName) && p.fullName.trim() !== String(p.name ?? "").trim() ? p.fullName.trim() : "";
    const github = p.githubVisibility === "public" && typeof p.github === "string"
      && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(p.github) ? p.github : "";
    const links = [...(p.links || [])].sort((a, b) => !!b.primary - !!a.primary);
    const facts = [C.status(p.status), cat && cat.name, p.version && `v${p.version}`, p.updated && `${p.updated} 업데이트`].filter(Boolean);
    const i = all.findIndex((x) => x.id === p.id), prev = all[i - 1], next = all[i + 1];
    const sections = sectionsOf(p);
    return `<div class="page">
        <header class="intro">
          <div class="intro__text">
            <h1 class="title">${esc(p.name)}</h1>
            ${fullName ? `<p class="dim">${esc(fullName)}</p>` : ""}
            <p class="intro__tagline">${esc(p.tagline)}</p>
            ${prose(p.summary)}
            ${links.length || github ? `<p class="actions">${links.map((l) =>
    `<a class="${l.primary ? "button" : "link"}" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join("")}${
    github ? `<a class="link" href="${esc(github)}" target="_blank" rel="noopener noreferrer">GitHub</a>` : ""}</p>` : ""}
            <p class="facts">${facts.map((f) => `<span>${esc(f)}</span>`).join("")}</p>
          </div>
          <div class="tile"${tileStyle(p)} aria-hidden="true">${tileInner(p, false)}</div>
        </header>
        <div class="detail">
          ${sections.length > 1 ? `<nav class="toc" aria-label="이 페이지의 내용"><ul>${sections.map((s) => `<li><a href="#${esc(s.key)}">${esc(s.title)}</a></li>`).join("")}</ul></nav>` : "<div></div>"}
          <div class="detail__body">
            ${sections.map((s) => `<section class="chapter" id="${esc(s.key)}"><h2>${esc(s.title)}</h2>${s.html}</section>`).join("\n            ")}
          </div>
        </div>
        <nav class="siblings" aria-label="다른 프로젝트">
          ${prev ? `<a href="${C.projectUrl(prev.id)}"><span>이전</span>${esc(prev.name)}</a>` : "<span></span>"}
          ${next ? `<a href="${C.projectUrl(next.id)}"><span>다음</span>${esc(next.name)}</a>` : ""}
        </nav>
      </div>`;
  }

  return { workItems, listView, detailView };
})();
