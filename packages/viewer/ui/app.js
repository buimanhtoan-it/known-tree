/**
 * known-tree viewer SPA.
 *
 * State:
 *   tree   - {root, index}
 *   units  - id -> { id, type, parent, folder, explains_parent }
 *   selectedId
 *   graph  - {nodes, edges, layout}
 *   verify - {ok, errors}
 *
 * View tabs:
 *   tree   - text tree (left) + selected unit detail (right)
 *   graph  - layered SVG graph; clicking a node selects it
 *   verify - rule-by-rule report
 */
(function () {
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const state = {
    tree: null,
    units: new Map(),
    selectedId: null,
    graph: null,
    verify: null,
    search: "",
  };

  async function api(path) {
    const r = await fetch(path);
    if (!r.ok) throw new Error(`${path} -> ${r.status}`);
    return r.json();
  }

  async function reload() {
    const [tree, units, verify, graph, info] = await Promise.all([
      api("/api/tree"),
      api("/api/units"),
      api("/api/verify"),
      api("/api/graph"),
      api("/api/info").catch(() => null),
    ]);
    state.tree = tree;
    state.units = new Map(units.map((u) => [u.id, u]));
    state.verify = verify;
    state.graph = graph;
    if (info) $("#paperPath").textContent = `${info.unitsDir}`;

    if (state.selectedId && !state.units.has(state.selectedId)) {
      state.selectedId = null;
    }
    if (!state.selectedId && tree.root) {
      state.selectedId = tree.root.id;
    }
    renderAll();
  }

  function renderAll() {
    renderTree();
    renderDetail();
    renderGraph();
    renderVerify();
  }

  function renderTree() {
    const host = $("#treeView");
    if (!state.tree || !state.tree.root) {
      host.innerHTML = `<p class="hint">No units found.</p>`;
      return;
    }
    host.innerHTML = "";
    host.appendChild(renderNode(state.tree.root, 0));
  }

  function renderNode(node, depth) {
    const wrap = document.createElement("div");
    const el = document.createElement("div");
    el.className = "tree-node" + (node.id === state.selectedId ? " selected" : "");
    el.dataset.id = node.id;
    const hasChildren = node.children && node.children.length > 0;
    const toggle = document.createElement("span");
    toggle.className = "toggle";
    toggle.textContent = hasChildren ? "▾" : " ";
    el.appendChild(toggle);

    const tag = document.createElement("span");
    tag.className = "tag tag-" + node.type;
    tag.textContent = node.type;
    el.appendChild(tag);

    const lbl = document.createElement("span");
    lbl.textContent = node.id;
    el.appendChild(lbl);

    if (state.search && !matches(node, state.search)) {
      el.style.opacity = 0.35;
    }

    el.addEventListener("click", (e) => {
      e.stopPropagation();
      state.selectedId = node.id;
      renderAll();
    });

    wrap.appendChild(el);
    if (hasChildren) {
      const children = document.createElement("div");
      children.className = "tree-children";
      for (const c of node.children) children.appendChild(renderNode(c, depth + 1));
      wrap.appendChild(children);
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        children.style.display = children.style.display === "none" ? "" : "none";
        toggle.textContent = children.style.display === "none" ? "▸" : "▾";
      });
    }
    return wrap;
  }

  function matches(node, q) {
    q = q.toLowerCase();
    if (node.id.toLowerCase().includes(q)) return true;
    if (node.type.toLowerCase().includes(q)) return true;
    return node.children?.some((c) => matches(c, q)) ?? false;
  }

  async function renderDetail() {
    const host = $("#detail");
    if (!state.selectedId) {
      host.innerHTML = `<p class="hint">Select a unit on the left.</p>`;
      return;
    }
    const u = state.units.get(state.selectedId);
    if (!u) {
      host.innerHTML = `<p class="hint">unit ${state.selectedId} not found</p>`;
      return;
    }
    let full;
    try {
      full = await api(`/api/units/${encodeURIComponent(u.id)}`);
    } catch {
      full = null;
    }
    const body = full?.body_markdown ?? "";
    const eq = full?.equations_tex ?? "";
    const requires = full?.requires ?? [];
    const symbols = full?.defines_symbols ?? [];
    const cites = full?.cites ?? [];

    host.innerHTML = `
      <h1>${escape(u.id)}</h1>
      <div class="meta">
        <div class="k">type</div><div class="v"><span class="tag tag-${u.type}">${u.type}</span></div>
        <div class="k">parent</div><div class="v">${u.parent ? linkId(u.parent) : "<em>root</em>"}</div>
        <div class="k">explains parent</div><div class="v">${escape(u.explains_parent || "")}</div>
        <div class="k">requires</div><div class="v">${requires.map(linkId).join(" ") || "<em>none</em>"}</div>
        <div class="k">defines symbols</div><div class="v">${symbols.map((s) => `<code>${escape(s)}</code>`).join(" ") || "<em>none</em>"}</div>
        <div class="k">cites</div><div class="v">${cites.map((c) => `<code>${escape(c.key)}${c.external ? "*" : ""}</code>`).join(" ") || "<em>none</em>"}</div>
        <div class="k">folder</div><div class="v"><code>${escape(full?.folder ?? "")}</code></div>
      </div>
      <div class="body">${window.renderMarkdown(body)}</div>
      ${eq ? `<h3>equations.tex</h3><pre>${escape(eq)}</pre>` : ""}
    `;
    $$(".linkid").forEach((a) =>
      a.addEventListener("click", (e) => {
        e.preventDefault();
        state.selectedId = a.dataset.id;
        renderAll();
      })
    );

    const bodyEl = host.querySelector(".body");
    if (bodyEl) {
      typesetMathInBody(bodyEl);
    }
  }

  function linkId(id) {
    return `<a href="#" class="linkid" data-id="${escape(id)}"><code>${escape(id)}</code></a>`;
  }

  function escape(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /**
   * Typeset LaTeX in unit bodies after `renderMarkdown`: KaTeX auto-render
   * for \\(…\\), \\[…\\], $$…$$, then legacy .math blocks from $$ preprocessing.
   */
  function typesetMathInBody(root) {
    if (typeof renderMathInElement === "function") {
      renderMathInElement(root, {
        delimiters: [
          { left: "\\[", right: "\\]", display: true },
          { left: "\\(", right: "\\)", display: false },
          { left: "$$", right: "$$", display: true },
        ],
        ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code"],
        throwOnError: false,
        strict: false,
      });
    }
    if (typeof katex !== "undefined") {
      root.querySelectorAll(".math").forEach((el) => {
        if (el.querySelector(".katex")) return;
        const tex = el.textContent.trim();
        if (!tex) return;
        try {
          katex.render(tex, el, {
            displayMode: el.tagName === "DIV",
            throwOnError: false,
          });
        } catch (_) {
          /* keep fallback mono from markdown */
        }
      });
    }
  }

  function renderGraph() {
    const svg = $("#graph");
    svg.innerHTML = "";
    if (!state.graph || state.graph.nodes.length === 0) {
      svg.innerHTML =
        '<text x="40" y="40" fill="#8b949e">No graph available.</text>';
      return;
    }
    const NW = 160; // node width
    const NH = 28; // node height
    const PADX = 30;
    const PADY = 50;
    const layerSpacing = 90;
    const colSpacing = 200;

    const layout = state.graph.layout;
    const layerWidth = {};
    for (const id in layout) {
      const { layer, position } = layout[id];
      layerWidth[layer] = Math.max(layerWidth[layer] ?? 0, position + 1);
    }

    const xy = {};
    for (const id in layout) {
      const { layer, position } = layout[id];
      const totalInLayer = layerWidth[layer];
      const xCenter = PADX + (position + 0.5) * colSpacing;
      xy[id] = {
        x: xCenter,
        y: PADY + layer * layerSpacing,
        layer,
        totalInLayer,
      };
    }

    // Compute viewBox
    let maxX = 0,
      maxY = 0;
    for (const id in xy) {
      maxX = Math.max(maxX, xy[id].x);
      maxY = Math.max(maxY, xy[id].y);
    }
    const w = maxX + NW + PADX;
    const h = maxY + NH + PADY;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);

    // Edges
    const NS = "http://www.w3.org/2000/svg";
    for (const e of state.graph.edges) {
      const a = xy[e.from];
      const b = xy[e.to];
      if (!a || !b) continue;
      const path = document.createElementNS(NS, "path");
      const x1 = a.x;
      const y1 = a.y + NH / 2;
      const x2 = b.x;
      const y2 = b.y - NH / 2;
      const midY = (y1 + y2) / 2;
      path.setAttribute(
        "d",
        `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`
      );
      path.setAttribute(
        "class",
        e.kind === "parent" ? "edge-parent" : "edge-requires"
      );
      svg.appendChild(path);
    }

    // Nodes
    for (const n of state.graph.nodes) {
      const p = xy[n.id];
      if (!p) continue;
      const g = document.createElementNS(NS, "g");
      g.setAttribute("transform", `translate(${p.x - NW / 2} ${p.y - NH / 2})`);
      g.style.cursor = "pointer";
      g.addEventListener("click", () => {
        state.selectedId = n.id;
        renderAll();
      });
      const rect = document.createElementNS(NS, "rect");
      rect.setAttribute("class", "node-rect" + (n.id === state.selectedId ? " selected" : ""));
      rect.setAttribute("width", NW);
      rect.setAttribute("height", NH);
      g.appendChild(rect);
      const text = document.createElementNS(NS, "text");
      text.setAttribute("class", "node-label");
      text.setAttribute("x", 8);
      text.setAttribute("y", NH / 2 + 4);
      text.textContent = `${n.type.slice(0, 3)}: ${n.id}`.slice(0, 28);
      g.appendChild(text);
      svg.appendChild(g);
    }
  }

  function renderVerify() {
    const host = $("#verifyReport");
    if (!state.verify) {
      host.innerHTML = "";
      return;
    }
    if (state.verify.ok) {
      host.innerHTML = `<div class="banner-ok">VERIFY OK — ${
        state.verify.order?.length ?? 0
      } units, no rule violations.</div>`;
      return;
    }
    const rows = state.verify.errors
      .map(
        (e) => `<tr class="fail">
        <td class="rule">${escape(e.rule)}</td>
        <td>${escape(e.unitId ?? "—")}</td>
        <td>${escape(e.message)}</td>
      </tr>`
      )
      .join("");
    host.innerHTML = `
      <div class="banner-err">VERIFY FAILED — ${state.verify.errors.length} error(s).</div>
      <table>
        <thead><tr><th>rule</th><th>unit</th><th>message</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  function setupTabs() {
    $$(".viewBtn").forEach((btn) =>
      btn.addEventListener("click", () => {
        $$(".viewBtn").forEach((b) => b.classList.toggle("active", b === btn));
        const v = btn.dataset.view;
        $$(".pane").forEach((p) => p.classList.remove("active"));
        if (v === "tree") $("#treePane").classList.add("active");
        if (v === "graph") $("#graphPane").classList.add("active");
        if (v === "verify") $("#verifyPane").classList.add("active");
      })
    );
  }

  function setupSearch() {
    const input = $("#search");
    input.addEventListener("input", () => {
      state.search = input.value.trim();
      renderTree();
    });
  }

  function setupReload() {
    $("#reloadBtn").addEventListener("click", reload);
    setInterval(reload, 5000); // light polling so LLM writes show up
  }

  setupTabs();
  setupSearch();
  setupReload();
  reload().catch((e) => {
    document.body.innerHTML = `<pre style="color:#f85149;padding:20px">${e.stack || e.message}</pre>`;
  });
})();
