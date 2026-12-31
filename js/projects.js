/* FineDust Works — /projects/ (index) and /projects/<id>/ (project page).
   Markup comes from render.js; this file loads the live content and adds behaviour. */
(() => {
  "use strict";
  const C = window.FDContent, R = window.FDRender;
  const root = document.getElementById("projects");
  const params = new URLSearchParams(location.search);

  function setMeta(title, desc, path) {
    document.title = title;
    document.querySelector('meta[name="description"]').setAttribute("content", desc);
    document.querySelector('link[rel="canonical"]').setAttribute("href", `https://finedustworks.com${path}`);
  }

  function fail(msg) {
    root.innerHTML = `<div class="page"><h1 class="title">${msg}</h1><p class="lost"><a class="link" href="/projects/">모든 프로젝트 보기</a></p></div>`;
  }

  /* ---------- index ---------- */
  function wireFilter() {
    const buttons = [...root.querySelectorAll(".filter button")];
    const apply = (cat) => {
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cat === cat)));
      root.querySelectorAll(".work").forEach((w) => { w.hidden = !!cat && w.dataset.cat !== cat; });
    };
    buttons.forEach((b) => b.addEventListener("click", () => {
      apply(b.dataset.cat);
      const u = new URL(location.href);
      if (b.dataset.cat) u.searchParams.set("category", b.dataset.cat); else u.searchParams.delete("category");
      history.replaceState(null, "", u);
    }));
    const want = params.get("category");
    if (buttons.some((b) => b.dataset.cat === want)) apply(want);
  }

  async function renderList() {
    const [site, list] = await Promise.all([C.site(), C.projects()]);
    if (!list.length) throw new Error("no projects");
    if (C.swap(root, R.listView(site, list), snapshot)) wireFilter();
  }

  /* ---------- architecture diagram: connectors between the HTML boxes ---------- */
  function wireDiagram(el) {
    const svg = el.querySelector(".diagram__wires");
    const edges = JSON.parse(el.dataset.edges || "[]");
    const NS = "http://www.w3.org/2000/svg";
    function draw() {
      svg.querySelectorAll("g").forEach((g) => g.remove());
      const box = el.getBoundingClientRect();
      svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
      const rect = (id) => {
        const n = el.querySelector(`[data-node="${CSS.escape(id)}"]`);
        if (!n) return null;
        const r = n.getBoundingClientRect();
        return { l: r.left - box.left, r: r.right - box.left, t: r.top - box.top, b: r.bottom - box.top, cx: r.left - box.left + r.width / 2, cy: r.top - box.top + r.height / 2 };
      };
      edges.forEach(([from, to, label]) => {
        const a = rect(from), b = rect(to);
        if (!a || !b) return;
        let d, lx, ly, side = false;
        if (a.r + 6 < b.l) { // left → right
          const k = (b.l - a.r) / 2;
          d = `M${a.r} ${a.cy} C${a.r + k} ${a.cy} ${b.l - k} ${b.cy} ${b.l} ${b.cy}`;
          lx = (a.r + b.l) / 2; ly = (a.cy + b.cy) / 2;
        } else if (b.r + 6 < a.l) { // right → left
          const k = (a.l - b.r) / 2;
          d = `M${a.l} ${a.cy} C${a.l - k} ${a.cy} ${b.r + k} ${b.cy} ${b.r} ${b.cy}`;
          lx = (a.l + b.r) / 2; ly = (a.cy + b.cy) / 2;
        } else if (Math.abs(a.cy - b.cy) < (a.b - a.t) * 1.8 && Math.abs(a.cx - b.cx) < 8) { // stacked neighbours
          const down = b.t > a.b;
          d = down ? `M${a.cx} ${a.b} L${b.cx} ${b.t}` : `M${a.cx} ${a.t} L${b.cx} ${b.b}`;
          lx = a.cx + 8; ly = (down ? (a.b + b.t) / 2 : (b.b + a.t) / 2) + 9; side = true;
        } else { // same column, far apart: loop round the right-hand side
          const x = Math.max(a.r, b.r);
          const bulge = Math.min(46, 14 + Math.abs(a.cy - b.cy) * 0.12);
          d = `M${a.r} ${a.cy} C${x + bulge} ${a.cy} ${x + bulge} ${b.cy} ${b.r} ${b.cy}`;
          lx = x + bulge * 0.75 + 6; ly = (a.cy + b.cy) / 2 + 9; side = true;
        }
        const g = document.createElementNS(NS, "g");
        g.dataset.from = from; g.dataset.to = to;
        const path = document.createElementNS(NS, "path");
        path.setAttribute("d", d); path.setAttribute("marker-end", "url(#arrow)");
        g.appendChild(path);
        if (label) {
          const t = document.createElementNS(NS, "text");
          t.setAttribute("x", lx); t.setAttribute("y", ly - 6); t.setAttribute("text-anchor", side ? "start" : "middle");
          t.textContent = label;
          g.appendChild(t);
        }
        svg.appendChild(g);
      });
    }
    draw();
    new ResizeObserver(draw).observe(el);
    // hovering a node lights up its connections
    el.addEventListener("pointerover", (e) => {
      const n = e.target.closest(".diagram__node");
      const id = n && n.dataset.node;
      el.classList.toggle("is-focus", !!id);
      svg.querySelectorAll("g").forEach((g) => g.classList.toggle("is-on", !!id && (g.dataset.from === id || g.dataset.to === id)));
    });
    el.addEventListener("pointerleave", () => el.classList.remove("is-focus"));
  }

  /* ---------- lightbox: images of one section form a set ---------- */
  function wireLightbox() {
    let dlg, img, cap, items = [], i = 0;
    function show(n) {
      i = (n + items.length) % items.length;
      const from = items[i].querySelector("img");
      img.src = from.src; img.alt = from.alt;
      cap.textContent = items[i].closest("figure").querySelector("figcaption")?.textContent || "";
    }
    function build() {
      dlg = document.createElement("dialog");
      dlg.className = "lightbox";
      dlg.innerHTML = `<figure><img alt="" /><figcaption></figcaption></figure>
        <div class="lightbox__bar"><button type="button" data-step="-1">이전</button><button type="button" data-step="1">다음</button><button type="button" data-close>닫기</button></div>`;
      document.body.appendChild(dlg);
      img = dlg.querySelector("img"); cap = dlg.querySelector("figcaption");
      dlg.addEventListener("click", (e) => {
        const step = e.target.closest("[data-step]");
        if (step) show(i + Number(step.dataset.step));
        else if (e.target.closest("[data-close]") || !e.target.closest("img, figcaption")) dlg.close();
      });
      dlg.addEventListener("keydown", (e) => {
        if (items.length < 2) return;
        if (e.key === "ArrowLeft") show(i - 1);
        if (e.key === "ArrowRight") show(i + 1);
      });
      dlg.addEventListener("close", () => { document.body.style.overflow = ""; });
    }
    root.addEventListener("click", (e) => {
      const btn = e.target.closest(".zoom");
      if (!btn) return;
      if (!dlg) build();
      items = [...btn.closest(".chapter").querySelectorAll(".zoom")];
      dlg.classList.toggle("is-single", items.length < 2);
      show(items.indexOf(btn));
      dlg.showModal();
      document.body.style.overflow = "hidden";
    });
  }

  /* ---------- table of contents: mark the section being read ---------- */
  function wireToc() {
    const links = new Map([...root.querySelectorAll(".toc a")].map((a) => [a.getAttribute("href").slice(1), a]));
    const spy = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a, key) => { if (key === e.target.id) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
    }), { rootMargin: "-20% 0px -75% 0px" });
    root.querySelectorAll(".chapter").forEach((s) => { if (links.has(s.id)) spy.observe(s); });
  }

  function wireDetail() {
    root.querySelectorAll(".diagram").forEach(wireDiagram);
    wireToc();
    // old links used ?tab=<section>
    const target = document.getElementById(params.get("tab") || decodeURIComponent(location.hash.slice(1)));
    if (target && target.classList.contains("chapter") && window.scrollY < 10) target.scrollIntoView({ behavior: "instant" });
  }

  async function renderDetail(id) {
    const [site, p, all] = await Promise.all([C.site(), C.project(id), C.projects()]);
    if (!site.projects.includes(id)) throw new Error(`unlisted project: ${id}`);
    if (C.swap(root, R.detailView(p, site, all), snapshot)) wireDetail();
    setMeta(`${p.name} — FineDust Works`, `${p.name}: ${p.tagline}`, C.projectUrl(id));
  }

  // /projects/<id>/ is the canonical address; /projects/?id=<id> still works for old links
  // and for projects added to the content repo before the next prerender run.
  const pathId = (location.pathname.match(/^\/projects\/([a-z0-9-]+)\/?$/) || [])[1];
  const id = pathId || params.get("id");

  // The prerendered page works right away; the live content only replaces it if it differs,
  // and if it can't be fetched the snapshot stays.
  const prerendered = pathId ? !!root.querySelector(".detail") : !id && !!root.querySelector(".works");
  const snapshot = root.innerHTML;
  wireLightbox();
  if (id && !prerendered) root.replaceChildren(); // ?id= lands on the index page: don't flash the list
  else if (prerendered) (id ? wireDetail : wireFilter)();
  (id ? renderDetail(id) : renderList()).catch((e) => {
    console.error(e);
    if (!prerendered) fail(id ? "프로젝트를 찾을 수 없습니다." : "프로젝트를 불러오지 못했습니다.");
  });
})();
