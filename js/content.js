/* FineDust Works — project content loader
   Project data lives in github.com/cheesedongjin/finedust-works-content and is fetched at
   runtime, so editing a JSON file there updates the site without redeploying it.
   `?content=local` reads /content/ instead — a git-ignored local clone of that repo,
   for previewing drafts before pushing them. */
window.FDContent = (() => {
  "use strict";

  const REMOTE = "https://raw.githubusercontent.com/cheesedongjin/finedust-works-content/main/";
  const LOCAL = "/content/";
  const forceLocal = new URLSearchParams(location.search).get("content") === "local";
  const SOURCES = forceLocal ? [LOCAL] : [REMOTE];

  let base = null;
  let sitePromise = null;
  const projectCache = new Map();

  async function fetchJSON(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return res.json();
  }

  /** site.json from the first source that answers; later files come from the same source. */
  function site() {
    if (!sitePromise) {
      sitePromise = (async () => {
        let lastErr;
        for (const src of SOURCES) {
          try {
            const data = await fetchJSON(src + "site.json");
            base = src;
            return data;
          } catch (e) { lastErr = e; }
        }
        throw lastErr;
      })();
    }
    return sitePromise;
  }

  /* A project can name a server that sleeps when idle (e.g. a free Render instance) in
     `wake`. Any page that lists the project sends it one request, so the server is
     starting up while the visitor reads, instead of after they click "play".
     At most once per URL per tab every 5 minutes; the response is ignored. */
  const WAKE_EVERY = 5 * 60 * 1000;
  const woken = new Set();
  function wake(p) {
    const url = p && p.wake;
    if (typeof url !== "string" || !/^https:\/\/\S+$/.test(url) || woken.has(url)) return;
    woken.add(url);
    try {
      const key = `fd-wake:${url}`;
      if (Date.now() - (Number(sessionStorage.getItem(key)) || 0) < WAKE_EVERY) return;
      sessionStorage.setItem(key, String(Date.now()));
    } catch (_) { /* storage unavailable: still wake once per page */ }
    fetch(url, { mode: "no-cors", cache: "no-store", credentials: "omit", keepalive: true }).catch(() => {});
  }

  async function project(id) {
    if (!/^[a-z0-9-]+$/.test(id || "")) throw new Error("bad id");
    if (!projectCache.has(id)) {
      projectCache.set(id, site()
        .then(() => fetchJSON(`${base}projects/${id}/project.json`))
        .then((p) => { wake(p); return p; }));
    }
    return projectCache.get(id);
  }

  /** Every listed project, in site.json order. Projects that fail to load are skipped. */
  async function projects() {
    const s = await site();
    const list = await Promise.all(s.projects.map((id) => project(id).catch(() => null)));
    return list.filter(Boolean);
  }

  /** Resolve a media path relative to the project folder. */
  function media(p, src) {
    if (!src) return "";
    if (/^(https?:)?\/\//.test(src) || src.startsWith("/") || src.startsWith("data:")) return src;
    return `${base || REMOTE}projects/${p.id}/${src}`;
  }

  /* ---------- tiny text format: **bold**, `code`, [link](url), blank line = paragraph ---------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  function inline(s) {
    return esc(s)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }
  function md(s) {
    return String(s ?? "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
      .map((p) => `<p>${inline(p).replace(/\n/g, "<br />")}</p>`).join("");
  }

  const STATUS = {
    idea: "구상",
    prototype: "시제품",
    "in-progress": "개발 중",
    beta: "베타",
    live: "공개",
    paused: "멈춤",
    archived: "보관",
  };
  const status = (key) => STATUS[key] || key || "";

  // Clean URLs: scripts/prerender.mjs writes a static page for each project at /projects/<id>/.
  const projectUrl = (id, tab) => `/projects/${encodeURIComponent(id)}/${tab ? `?tab=${encodeURIComponent(tab)}` : ""}`;

  /** Replace `el`'s content only when it differs from the prerendered snapshot, so an
      up-to-date page doesn't flash, reload its iframes or lose its scroll position.
      Returns whether it changed anything. */
  function swap(el, html, current = el.innerHTML) {
    const next = document.createElement("template");
    next.innerHTML = html;
    const norm = (s) => s.replace(/<!--[\s\S]*?-->/g, "").replace(/\s+/g, " ").replace(/> </g, "><").trim();
    if (norm(next.innerHTML) === norm(current)) return false;
    el.replaceChildren(next.content);
    return true;
  }

  return { site, project, projects, media, esc, inline, md, status, projectUrl, swap };
})();
