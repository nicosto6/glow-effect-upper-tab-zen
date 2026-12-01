(() => {
  if (globalThis.__zenFluidTopbarSidebarLoaded) return;
  globalThis.__zenFluidTopbarSidebarLoaded = true;

  const TOGGLE_DURATION_MS = 450;
  const GLOW_INTERVAL_MS = 1500;

  let lastCompactState = null;
  let pointerNearLeftEdge = false;
  let capturedPositions = new Map();

  // Curva a onda (easeInOutSine): avvio dolce, centro fluido, chiusura morbida
  const waveEase = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

  function isCompactMode() {
    const root = document.documentElement;
    const attr = root.getAttribute("zen-compact-mode");
    return attr === "true" || (root.hasAttribute("zen-compact-mode") && attr !== "false");
  }

  function getTrackedElements() {
    const query = [
      "#sidebar-box",
      "#nav-bar",
      "#TabsToolbar",
      "#nav-bar toolbarbutton",
      "#TabsToolbar toolbarbutton",
      "#PanelUI-button"
    ].join(",");

    return Array.from(document.querySelectorAll(query)).filter((el) => {
      if (el.closest && el.closest("#PersonalToolbar")) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  }

  function captureSnapshot() {
    capturedPositions.clear();
    for (const el of getTrackedElements()) {
      const rect = el.getBoundingClientRect();
      capturedPositions.set(el, { x: rect.left, y: rect.top });
    }
  }

  function runToggleWave() {
    if (pointerNearLeftEdge || capturedPositions.size === 0) return;

    const steps = 28;
    for (const el of getTrackedElements()) {
      const prev = capturedPositions.get(el);
      if (!prev) continue;

      const next = el.getBoundingClientRect();
      const dx = prev.x - next.left;
      const dy = prev.y - next.top;

      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;

      const keyframes = [];
      for (let i = 0; i <= steps; i++) {
        const p = i / steps;
        const remaining = 1 - waveEase(p);
        keyframes.push({
          transform: `translate(${(dx * remaining).toFixed(1)}px, ${(dy * remaining).toFixed(1)}px)`,
          offset: p
        });
      }

      el.animate(keyframes, {
        duration: TOGGLE_DURATION_MS,
        easing: "linear",
        fill: "none"
      });
    }

    capturedPositions.clear();
  }

  // Cattura le coordinate prima di un click o di una scorciatoia
  window.addEventListener("mousedown", () => {
    if (!pointerNearLeftEdge) captureSnapshot();
  }, true);

  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) && !pointerNearLeftEdge) {
      captureSnapshot();
    }
  }, true);

  // Evita l'animazione quando richiami la barra col cursore sul bordo sinistro
  window.addEventListener("mousemove", (e) => {
    pointerNearLeftEdge = isCompactMode() && e.clientX <= 12;
  }, { passive: true, capture: true });

  const rootObserver = new MutationObserver(() => {
    const current = isCompactMode();
    if (lastCompactState === null) {
      lastCompactState = current;
      return;
    }
    if (current !== lastCompactState) {
      lastCompactState = current;
      requestAnimationFrame(() => {
        requestAnimationFrame(runToggleWave);
      });
    }
  });

  rootObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["zen-compact-mode"]
  });

  // --- AMBIENT GLOW: BARRA SUPERIORE + BARRA LATERALE FISSA ---
  function ensureGlowLayer(parent, id) {
    if (!parent) return null;
    let layer = document.getElementById(id);
    if (!layer) {
      layer = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      layer.id = id;
      parent.insertBefore(layer, parent.firstChild);
    }
    return layer;
  }

  function isFixedSidebar() {
    if (isCompactMode()) return false;
    const sidebar = document.getElementById("sidebar-box");
    if (!sidebar || sidebar.hidden || sidebar.getAttribute("collapsed") === "true") {
      return false;
    }
    const rect = sidebar.getBoundingClientRect();
    const style = getComputedStyle(sidebar);
    return rect.width > 40 && rect.height > 80 && style.display !== "none" && style.visibility !== "hidden";
  }

  function updateAmbientGlow() {
    const phase = Date.now() / 2400;
    const xLeft = 24 + Math.round(Math.sin(phase) * 12);
    const xRight = 76 - Math.round(Math.cos(phase) * 12);
    const yMid = 50 + Math.round(Math.sin(phase * 0.8) * 18);

    const topLayer = ensureGlowLayer(document.getElementById("navigator-toolbox"), "zen-top-ambient-glow");
    if (topLayer) {
      topLayer.style.background = `
        radial-gradient(circle at ${xLeft}% 85%, rgba(135, 95, 210, 0.42), transparent 58%),
        radial-gradient(circle at ${xRight}% 85%, rgba(65, 145, 215, 0.42), transparent 58%)
      `;
    }

    const sidebarLayer = ensureGlowLayer(document.getElementById("sidebar-box"), "zen-sidebar-ambient-glow");
    if (sidebarLayer) {
      if (!isFixedSidebar()) {
        sidebarLayer.style.opacity = "0";
      } else {
        sidebarLayer.style.opacity = "0.45";
        sidebarLayer.style.background = `
          radial-gradient(circle at 80% 15%, rgba(125, 100, 200, 0.36), transparent 60%),
          radial-gradient(circle at 85% ${yMid}%, rgba(75, 135, 210, 0.36), transparent 65%),
          radial-gradient(circle at 80% 88%, rgba(55, 170, 190, 0.36), transparent 60%)
        `;
      }
    }
  }

  const startTimer = setInterval(() => {
    if (document.getElementById("navigator-toolbox")) {
      clearInterval(startTimer);
      updateAmbientGlow();
      setInterval(updateAmbientGlow, GLOW_INTERVAL_MS);
    }
  }, 500);
})();
