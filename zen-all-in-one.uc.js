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

  // --- PARTE 2: AMBIENT GLOW SOLO NELLA FASCIA SUPERIORE ---
  const LAYER_ID = "zen-top-ambient-layer";
  const AMBIENT_INTERVAL_MS = 1400;

  function ensureAmbientLayer() {
    const toolbox = document.getElementById("navigator-toolbox");
    if (!toolbox) return null;

    let layer = document.getElementById(LAYER_ID);
    if (!layer) {
      layer = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      layer.id = LAYER_ID;
      toolbox.insertBefore(layer, toolbox.firstChild);
    }
    return layer;
  }

  function samplePageColors() {
    try {
      const browser = globalThis.gBrowser?.selectedBrowser;
      if (!browser?.contentWindow) return null;

      const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      canvas.width = 24;
      canvas.height = 12;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;

      ctx.drawWindow(browser.contentWindow, 0, 0, 320, 180, "transparent");
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

      let r1 = 0, g1 = 0, b1 = 0, c1 = 0;
      let r2 = 0, g2 = 0, b2 = 0, c2 = 0;

      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const idx = (y * canvas.width + x) * 4;
          const a = data[idx + 3];
          if (a < 30) continue;
          const r = data[idx], g = data[idx + 1], b = data[idx + 2];
          if (x < canvas.width / 2) {
            r1 += r; g1 += g; b1 += b; c1++;
          } else {
            r2 += r; g2 += g; b2 += b; c2++;
          }
        }
      }

      return {
        left: c1 ? `rgba(${Math.round(r1/c1)}, ${Math.round(g1/c1)}, ${Math.round(b1/c1)}, 0.65)` : null,
        right: c2 ? `rgba(${Math.round(r2/c2)}, ${Math.round(g2/c2)}, ${Math.round(b2/c2)}, 0.65)` : null
      };
    } catch {
      return null;
    }
  }

  function updateAmbientGlow() {
    const layer = ensureAmbientLayer();
    if (!layer) return;

    const colors = samplePageColors();
    const left = colors?.left || "rgba(130, 90, 190, 0.42)";
    const right = colors?.right || "rgba(60, 140, 200, 0.42)";
    const shiftX = 25 + Math.round(Math.sin(Date.now() / 2200) * 15);

    layer.style.background = `
      radial-gradient(circle at ${shiftX}% 85%, ${left}, transparent 55%),
      radial-gradient(circle at ${100 - shiftX}% 85%, ${right}, transparent 55%)
    `;
  }

  const bootTimer = setInterval(() => {
    if (document.getElementById("navigator-toolbox")) {
      clearInterval(bootTimer);
      updateAmbientGlow();
      setInterval(updateAmbientGlow, AMBIENT_INTERVAL_MS);
    }
  }, 500);
})();
