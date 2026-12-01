(() => {
  if (globalThis.__zenAllInOneSafeLoaded) return;
  globalThis.__zenAllInOneSafeLoaded = true;

  // --- 1. ONDA SU TOGGLE COMPACT MODE (ESCLUSO HOVER BORDO SINISTRO) ---
  const DURATION_MS = 450;
  let prevCompact = null;
  let hoveringLeft = false;
  let beforeRects = new Map();

  const easeWave = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

  function isCompact() {
    const r = document.documentElement;
    const v = r.getAttribute("zen-compact-mode");
    return v === "true" || (r.hasAttribute("zen-compact-mode") && v !== "false");
  }

  function trackedNodes() {
    return Array.from(
      document.querySelectorAll(
        "#sidebar-box, #zen-sidebar-main-wrapper, #nav-bar, #TabsToolbar, #nav-bar toolbarbutton, #TabsToolbar toolbarbutton, #PanelUI-button"
      )
    ).filter((el) => {
      if (el.closest && el.closest("#PersonalToolbar")) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  }

  function snap() {
    beforeRects.clear();
    for (const el of trackedNodes()) {
      const r = el.getBoundingClientRect();
      beforeRects.set(el, { x: r.left, y: r.top });
    }
  }

  function glide() {
    if (hoveringLeft || beforeRects.size === 0) return;
    const steps = 24;
    for (const el of trackedNodes()) {
      const prev = beforeRects.get(el);
      if (!prev) continue;
      const next = el.getBoundingClientRect();
      const dx = prev.x - next.left;
      const dy = prev.y - next.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;

      const frames = [];
      for (let i = 0; i <= steps; i++) {
        const p = i / steps;
        const rem = 1 - easeWave(p);
        frames.push({
          transform: `translate(${(dx * rem).toFixed(1)}px, ${(dy * rem).toFixed(1)}px)`,
          offset: p
        });
      }
      el.animate(frames, { duration: DURATION_MS, easing: "linear", fill: "none" });
    }
    beforeRects.clear();
  }

  window.addEventListener("mousedown", () => {
    if (!hoveringLeft) snap();
  }, true);

  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) && !hoveringLeft) snap();
  }, true);

  window.addEventListener("mousemove", (e) => {
    hoveringLeft = isCompact() && e.clientX <= 12;
  }, { passive: true, capture: true });

  new MutationObserver(() => {
    const now = isCompact();
    if (prevCompact === null) {
      prevCompact = now;
      return;
    }
    if (now !== prevCompact) {
      prevCompact = now;
      requestAnimationFrame(() => requestAnimationFrame(glide));
    }
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["zen-compact-mode"]
  });

  // --- 2. AMBIENT GLOW BARRA SUPERIORE + SIDEBAR FISSA ---
  function ensureDiv(parent, id) {
    if (!parent) return null;
    let div = document.getElementById(id);
    if (!div) {
      div = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      div.id = id;
      parent.insertBefore(div, parent.firstChild);
    }
    return div;
  }

  function sidebarIsFixed() {
    if (isCompact()) return false;
    const sb = document.getElementById("sidebar-box");
    if (!sb || sb.hidden || sb.getAttribute("collapsed") === "true") return false;
    const r = sb.getBoundingClientRect();
    const st = getComputedStyle(sb);
    return r.width > 40 && r.height > 80 && st.display !== "none" && st.visibility !== "hidden";
  }

  function updateGlow() {
    const t = Date.now() / 2400;
    const x1 = 22 + Math.round(Math.sin(t) * 14);
    const x2 = 78 - Math.round(Math.cos(t) * 14);
    const yMid = 50 + Math.round(Math.sin(t * 0.8) * 18);

    const topLayer = ensureDiv(document.getElementById("navigator-toolbox"), "zen-top-ambient-layer");
    if (topLayer) {
      topLayer.style.background = `
        radial-gradient(circle at ${x1}% 85%, rgba(135, 95, 210, 0.45), transparent 58%),
        radial-gradient(circle at ${x2}% 85%, rgba(65, 145, 215, 0.45), transparent 58%)
      `;
    }

    const sideLayer = ensureDiv(document.getElementById("sidebar-box"), "zen-sidebar-ambient-layer");
    if (sideLayer) {
      if (!sidebarIsFixed()) {
        sideLayer.style.opacity = "0";
      } else {
        sideLayer.style.opacity = "0.5";
        sideLayer.style.background = `
          radial-gradient(circle at 80% 15%, rgba(125, 100, 200, 0.38), transparent 60%),
          radial-gradient(circle at 85% ${yMid}%, rgba(75, 135, 210, 0.38), transparent 65%),
          radial-gradient(circle at 80% 88%, rgba(55, 170, 190, 0.38), transparent 60%)
        `;
      }
    }
  }

  const readyCheck = setInterval(() => {
    if (document.getElementById("navigator-toolbox")) {
      clearInterval(readyCheck);
      updateGlow();
      setInterval(updateGlow, 1500);
    }
  }, 500);
})();
