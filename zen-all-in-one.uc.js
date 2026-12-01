(() => {
  if (globalThis.__zenAllInOneModLoaded) return;
  globalThis.__zenAllInOneModLoaded = true;

  // --- PARTE 1: ONDA COMPACT MODE (SOLO TOGGLE, NO HOVER) ---
  const TOGGLE_DURATION_MS = 450;
  let lastCompactState = null;
  let isHoveringLeftEdge = false;
  let layoutSnapshot = new Map();

  const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

  function isCompactActive() {
    const root = document.documentElement;
    const val = root.getAttribute("zen-compact-mode");
    return val === "true" || (root.hasAttribute("zen-compact-mode") && val !== "false");
  }

  function getMovableTargets() {
    const selectors = [
      "#sidebar-box",
      "#zen-sidebar-main-wrapper",
      "#nav-bar",
      "#TabsToolbar",
      "#nav-bar toolbarbutton",
      "#TabsToolbar toolbarbutton",
      "#PanelUI-button"
    ];
    return Array.from(document.querySelectorAll(selectors.join(","))).filter((el) => {
      if (el.closest && el.closest("#PersonalToolbar")) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  }

  function captureBeforeToggle() {
    layoutSnapshot.clear();
    for (const el of getMovableTargets()) {
      const r = el.getBoundingClientRect();
      layoutSnapshot.set(el, { x: r.left, y: r.top });
    }
  }

  function playCompactWave() {
    if (isHoveringLeftEdge || layoutSnapshot.size === 0) return;

    const steps = 28;
    const targets = getMovableTargets();

    for (const el of targets) {
      const prev = layoutSnapshot.get(el);
      if (!prev) continue;

      const next = el.getBoundingClientRect();
      const dx = prev.x - next.left;
      const dy = prev.y - next.top;

      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;

      const frames = [];
      for (let i = 0; i <= steps; i++) {
        const p = i / steps;
        const inv = 1 - easeInOutSine(p);
        frames.push({
          transform: `translate(${(dx * inv).toFixed(1)}px, ${(dy * inv).toFixed(1)}px)`,
          offset: p
        });
      }

      el.animate(frames, {
        duration: TOGGLE_DURATION_MS,
        easing: "linear",
        fill: "none"
      });
    }

    layoutSnapshot.clear();
  }

  window.addEventListener("mousedown", () => {
    if (!isHoveringLeftEdge) captureBeforeToggle();
  }, true);

  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) && !isHoveringLeftEdge) {
      captureBeforeToggle();
    }
  }, true);

  window.addEventListener("mousemove", (e) => {
    isHoveringLeftEdge = isCompactActive() && e.clientX <= 12;
  }, { passive: true, capture: true });

  const compactObserver = new MutationObserver(() => {
    const now = isCompactActive();
    if (lastCompactState === null) {
      lastCompactState = now;
      return;
    }
    if (now !== lastCompactState) {
      lastCompactState = now;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => playCompactWave());
      });
    }
  });

  compactObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["zen-compact-mode"]
  });

  // --- PARTE 2: AMBIENT GLOW FASCIA SUPERIORE ---
  const TOP_LAYER_ID = "zen-top-ambient-layer";
  const AMBIENT_INTERVAL_MS = 1400;

  function ensureTopLayer() {
    const toolbox = document.getElementById("navigator-toolbox");
    if (!toolbox) return null;

    let layer = document.getElementById(TOP_LAYER_ID);
    if (!layer) {
      layer = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      layer.id = TOP_LAYER_ID;
      toolbox.insertBefore(layer, toolbox.firstChild);
    }
    return layer;
  }

  function sampleActiveBrowserData() {
    try {
      const browser = globalThis.gBrowser?.selectedBrowser;
      if (!browser?.contentWindow) return null;

      const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      canvas.width = 12;
      canvas.height = 24;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;

      ctx.drawWindow(browser.contentWindow, 0, 0, 240, 480, "transparent");
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

      const avgBand = (yStart, yEnd, xStart = 0, xEnd = canvas.width) => {
        let r = 0, g = 0, b = 0, count = 0;
        for (let y = yStart; y < yEnd; y++) {
          for (let x = xStart; x < xEnd; x++) {
            const idx = (y * canvas.width + x) * 4;
            const a = data[idx + 3];
            if (a < 30) continue;
            r += data[idx];
            g += data[idx + 1];
            b += data[idx + 2];
            count++;
          }
        }
        return count
          ? `rgba(${Math.round(r / count)}, ${Math.round(g / count)}, ${Math.round(b / count)}, 0.62)`
          : null;
      };

      return {
        topLeft: avgBand(0, 8, 0, 6),
        topRight: avgBand(0, 8, 6, 12),
        bandTop: avgBand(0, 8, 0, 12),
        bandMid: avgBand(8, 16, 0, 12),
        bandBot: avgBand(16, 24, 0, 12)
      };
    } catch {
      return null;
    }
  }

  // --- PARTE 3: AMBIENT GLOW BARRA LATERALE (SOLO QUANDO FISSA LATERALMENTE) ---
  const SIDEBAR_LAYER_ID = "zen-sidebar-ambient-layer";

  function isSidebarFixed() {
    if (isCompactActive()) return false;
    const sidebarBox = document.getElementById("sidebar-box");
    if (!sidebarBox) return false;
    if (sidebarBox.hidden || sidebarBox.getAttribute("collapsed") === "true") return false;
    if (sidebarBox.hasAttribute("zen-floating-sidebar")) return false;

    const rect = sidebarBox.getBoundingClientRect();
    const style = getComputedStyle(sidebarBox);
    return rect.width > 40 && rect.height > 80 && style.display !== "none" && style.visibility !== "hidden";
  }

  function ensureSidebarLayer() {
    const sidebarBox = document.getElementById("sidebar-box");
    if (!sidebarBox) return null;

    let layer = document.getElementById(SIDEBAR_LAYER_ID);
    if (!layer) {
      layer = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      layer.id = SIDEBAR_LAYER_ID;
      sidebarBox.insertBefore(layer, sidebarBox.firstChild);
    }
    return layer;
  }

  function updateAmbientEffects(sampled) {
    const shiftX = 25 + Math.round(Math.sin(Date.now() / 2200) * 15);
    const shiftY = 50 + Math.round(Math.cos(Date.now() / 2500) * 18);

    const topLayer = ensureTopLayer();
    if (topLayer) {
      const left = sampled?.topLeft || "rgba(130, 90, 190, 0.42)";
      const right = sampled?.topRight || "rgba(60, 140, 200, 0.42)";
      topLayer.style.background = `
        radial-gradient(circle at ${shiftX}% 85%, ${left}, transparent 55%),
        radial-gradient(circle at ${100 - shiftX}% 85%, ${right}, transparent 55%)
      `;
    }

    const sidebarLayer = ensureSidebarLayer();
    if (sidebarLayer) {
      if (!isSidebarFixed()) {
        sidebarLayer.style.opacity = "0";
        return;
      }
      sidebarLayer.style.opacity = "0.5";
      const cTop = sampled?.bandTop || "rgba(120, 95, 195, 0.36)";
      const cMid = sampled?.bandMid || "rgba(75, 130, 205, 0.36)";
      const cBot = sampled?.bandBot || "rgba(55, 165, 185, 0.36)";

      sidebarLayer.style.background = `
        radial-gradient(circle at 80% 15%, ${cTop}, transparent 60%),
        radial-gradient(circle at 85% ${shiftY}%, ${cMid}, transparent 65%),
        radial-gradient(circle at 80% 88%, ${cBot}, transparent 60%)
      `;
    }
  }

  function tickAmbient() {
    const sampled = sampleActiveBrowserData();
    updateAmbientEffects(sampled);
  }

  const bootTimer = setInterval(() => {
    if (document.getElementById("navigator-toolbox")) {
      clearInterval(bootTimer);
      tickAmbient();
      setInterval(tickAmbient, AMBIENT_INTERVAL_MS);
    }
  }, 500);
})();
