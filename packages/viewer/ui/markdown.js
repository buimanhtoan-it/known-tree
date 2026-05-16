/**
 * Tiny markdown renderer. Intentionally minimal: enough for node.md bodies
 * which are <= 300 words and have a small vocabulary of constructs.
 *
 * Supports:
 *   # / ## / ###       headings
 *   **bold**, *italic*, `code`
 *   ```fenced``` code blocks (no language highlighting)
 *   - / * / 1. lists
 *   $$display math$$  -> legacy boxed block; KaTeX typesets .math blocks in app.js
 *   $inline math$     -> rendered as <code> (use \\( … \\) for real inline math)
 *   LaTeX \\( … \\), \\[ … \\]  -> left in HTML text; KaTeX auto-render in app.js
 *   paragraphs (blank-line separated)
 *
 * Safe-by-default: input is HTML-escaped before any markdown rules apply.
 */
(function () {
  function escape(s) {
    return s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function inline(s) {
    s = s.replace(/\$\$([^$]+?)\$\$/g, (_, m) => `<span class="math">${escape(m).trim()}</span>`);
    s = s.replace(/\$([^$\n]+?)\$/g, (_, m) => `<code>${escape(m)}</code>`);
    s = s.replace(/`([^`]+)`/g, (_, m) => `<code>${escape(m)}</code>`);
    s = s.replace(/\*\*([^*]+)\*\*/g, (_, m) => `<strong>${m}</strong>`);
    s = s.replace(/(^|[^*])\*([^*]+)\*/g, (_, p, m) => `${p}<em>${m}</em>`);
    return s;
  }

  function render(src) {
    src = escape(src);
    const lines = src.split(/\r?\n/);
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      // Fenced code
      if (/^```/.test(line)) {
        i++;
        const code = [];
        while (i < lines.length && !/^```/.test(lines[i])) {
          code.push(lines[i]);
          i++;
        }
        i++;
        out.push(`<pre>${code.join("\n")}</pre>`);
        continue;
      }
      // Display math block
      if (/^\$\$/.test(line)) {
        // already escaped to &quot; etc.; allow multi-line
        if (line.length > 2 && /\$\$\s*$/.test(line)) {
          out.push(
            `<div class="math">${line.replace(/^\$\$|\$\$$/g, "").trim()}</div>`
          );
          i++;
          continue;
        }
        i++;
        const math = [];
        while (i < lines.length && !/\$\$/.test(lines[i])) {
          math.push(lines[i]);
          i++;
        }
        i++;
        out.push(`<div class="math">${math.join("\n")}</div>`);
        continue;
      }
      // Heading
      const h = line.match(/^(#{1,6})\s+(.+?)\s*$/);
      if (h) {
        const lvl = h[1].length;
        out.push(`<h${lvl}>${inline(h[2])}</h${lvl}>`);
        i++;
        continue;
      }
      // Unordered list
      if (/^\s*[-*]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push(`<li>${inline(lines[i].replace(/^\s*[-*]\s+/, ""))}</li>`);
          i++;
        }
        out.push(`<ul>${items.join("")}</ul>`);
        continue;
      }
      // Ordered list
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(`<li>${inline(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
          i++;
        }
        out.push(`<ol>${items.join("")}</ol>`);
        continue;
      }
      // Blank line
      if (/^\s*$/.test(line)) {
        i++;
        continue;
      }
      // Paragraph (collect until blank)
      const para = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^#/.test(lines[i]) && !/^```/.test(lines[i])) {
        para.push(lines[i]);
        i++;
      }
      out.push(`<p>${inline(para.join(" "))}</p>`);
    }
    return out.join("\n");
  }

  window.renderMarkdown = render;
})();
