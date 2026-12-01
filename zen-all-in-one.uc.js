(() => {
  if (globalThis.__zenFluidAmbientWaveLoaded) return;
  globalThis.__zenFluidAmbientWaveLoaded = true;

  // =========================================================================
  // 1. ONDA SU TOGGLE COMPACT MODE (SOLO TOGGLE, ESCLUSO HOVER BORDO SINISTRO)
  // =========================================================================
  const TOGGLE_DURATION_MS = 460;
  let prevCompact = null;
  let hoveringLeftEdge = false;
  let capturedRects = new Map();

  const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

  function isCompactModeActive() {
    const root = document.documentElement;
    const val = root.getAttribute("zen-compact-mode");
    if (val === "true") return true;
    if (val === "false") return false;
    return root.hasAttribute("zen-compact-mode");
  }

  function getMovableTargets() {
    const selectors = [
      "#sidebar-box",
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
    capturedRects.clear();
    for (const el of getMovableTargets()) {
      const r = el.getBoundingClientRect();
      capturedRects.set(el, { x: r.left, y: r.top });
    }
  }

  function playWaveGlide() {
    if (hoveringLeftEdge || capturedRects.size === 0) return;

    const steps = 30;
    for (const el of getMovableTargets()) {
      const prev = capturedRects.get(el);
      if (!prev) continue;

      const next = el.getBoundingClientRect();
      const dx = prev.x - next.left;
      const dy = prev.y - next.top;

      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;

      const keyframes = [];
      for (let i = 0; i <= steps; i++) {
        const p = i / steps;
        const inv = 1 - easeInOutSine(p);
        keyframes.push({
          transform: `translate(${(dx * inv).toFixed(1)}px, ${(dy * inv).toFixed(1)}px)`,
          offset: p
        });
      }

      el.animate(keyframes, {
        duration: TOGGLE_DURATION_MS,
        easing: "linear",
        fill: "none"
      });
    }

    capturedRects.clear();
  }

  window.addEventListener("mousedown", () => {
    if (!hoveringLeftEdge) captureBeforeToggle();
  }, true);

  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) && !hoveringLeftEdge) {
      captureBeforeToggle();
    }
  }, true);

  window.addEventListener("mousemove", (e) => {
    hoveringLeftEdge = isCompactModeActive() && e.clientX <= 12;
  }, { passive: true, capture: true });

  const compactObserver = new MutationObserver(() => {
    const now = isCompactModeActive();
    if (prevCompact === null) {
      prevCompact = now;
      return;
    }
    if (now !== prevCompact) {
      prevCompact = now;
      requestAnimationFrame(() => {
        requestAnimationFrame(playWaveGlide);
      });
    }
  });

  compactObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["zen-compact-mode"]
  });

  // =========================================================================
  // 2. AMBIENT GLOW IN QUASI TEMPO REALE CON DELAY E VELOCITÀ LENTA/FLUIDA
  // =========================================================================
  const SAMPLE_EVERY_MS = 350; // Campionamento frequente ma leggero
  const LAG_FACTOR = 0.022;    // Valore basso = delay evidente e velocità lenta e fluida

  // Stato corrente (smussato con ritardo) vs obiettivo (campionato)
  const current = {
    c1: [125, 92, 205],
    c2: [62, 142, 212],
    c3: [58, 172, 188],
    posA: 24,
    posB: 76,
    posY: 50
  };

  const target = {
    c1: [125, 92, 205],
    c2: [62, 142, 212],
    c3: [58, 172, 188],
    posA: 24,
    posB: 76,
    posY: 50
  };

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(curr, tgt, t) {
    return [
      lerp(curr[0], tgt[0], t),
      lerp(curr[1], tgt[1], t),
      lerp(curr[2], tgt[2], t)
    ];
  }

  function ensureOverlay(parent, id) {
    if (!parent) return null;
    let layer = document.getElementById(id);
    if (!layer) {
      layer = document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      layer.id = id;
      parent.insertBefore(layer, parent.firstChild);
    }
    return layer;
  }

  function isSidebarFixedAndVisible() {
    if (isCompactModeActive()) return false;
    const sb = document.getElementById("sidebar-box");
    if (!sb || sb.hidden || sb.getAttribute("collapsed") === "true") return false;
    const r = sb.getBoundingClientRect();
    const st = getComputedStyle(sb);
    return r.width > 40 && r.height > 80 && st.display !== "none" && st.visibility !== "hidden";
  }

  // Campiona colori in modo sicuro dalla favicon della scheda attiva (con fallback)
  function sampleActiveTabColors() {
    try {
      const tab = globalThis.gBrowser?.selectedTab;
      const iconUrl = tab?.getAttribute("image");
      if (!iconUrl || !iconUrl.startsWith("http")) return null;

      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = iconUrl;

      // Se non è già in cache, usa il fallback senza bloccare
      if (!img.complete || img.naturalWidth === 0) return null;

      const canvas = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      canvas.width = 8;
      canvas.height = 8;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;

      ctx.drawImage(img, 0, 0, 8, 8);
      const data = ctx.getImageData(0, 0, 8, 8).data;

      let rSum = 0, gSum = 0, bSum = 0, n = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 40) continue;
        rSum += data[i];
        gSum += data[i + 1];
        bSum += data[i + 2];
        n++;
      }
      if (!n) return null;

      const base = [Math.round(rSum / n), Math.round(gSum / n), Math.round(bSum / n)];
      const warm = [
        Math.min(255, Math.round(base[0] * 1.12 + 15)),
        Math.min(255, Math.round(base[1] * 0.95)),
        Math.min(255, Math.round(base[2] * 1.08 + 10))
      ];
      const cool = [
        Math.min(255, Math.round(base[0] * 0.85)),
        Math.min(255, Math.round(base[1] * 1.08 + 12)),
        Math.min(255, Math.round(base[2] * 1.15 + 15))
      ];

      return { base, warm, cool };
    } catch {
      return null;
    }
  }

  function refreshTargets() {
    const sampled = sampleActiveTabColors();
    if (sampled) {
      target.c1 = sampled.warm;
      target.c2 = sampled.base;
      target.c3 = sampled.cool;
    } else {
      const wave = Date.now() / 5200;
      target.c1 = [
        125 + Math.round(Math.sin(wave) * 35),
        90 + Math.round(Math.cos(wave * 0.7) * 25),
        195 + Math.round(Math.sin(wave * 0.5) * 30)
      ];
      target.c2 = [
        65 + Math.round(Math.cos(wave * 0.8) * 25),
        140 + Math.round(Math.sin(wave) * 35),
        205 + Math.round(Math.cos(wave * 0.6) * 25)
      ];
      target.c3 = [
        60 + Math.round(Math.sin(wave * 0.9) * 20),
        165 + Math.round(Math.cos(wave) * 30),
        185 + Math.round(Math.sin(wave * 0.7) * 25)
      ];
    }

    // Movimento lento a onda delle sorgenti luminose
    const slowPhase = Date.now() / 6500;
    target.posA = 22 + Math.sin(slowPhase) * 14;
    target.posB = 78 - Math.cos(slowPhase) * 14;
    target.posY = 50 + Math.sin(slowPhase * 0.75) * 22;
  }

  function stepAnimation() {
    // Applica il delay / inerzia a ogni frame
    current.c1 = lerpRgb(current.c1, target.c1, LAG_FACTOR);
    current.c2 = lerpRgb(current.c2, target.c2, LAG_FACTOR);
    current.c3 = lerpRgb(current.c3, target.c3, LAG_FACTOR);
    current.posA = lerp(current.posA, target.posA, LAG_FACTOR * 1.2);
    current.posB = lerp(current.posB, target.posB, LAG_FACTOR * 1.2);
    current.posY = lerp(current.posY, target.posY, LAG_FACTOR * 1.2);

    const [r1, g1, b1] = current.c1.map(Math.round);
    const [r2, g2, b2] = current.c2.map(Math.round);
    const [r3, g3, b3] = current.c3.map(Math.round);

    const topLayer = ensureOverlay(document.getElementById("navigator-toolbox"), "zen-ambient-top");
    if (topLayer) {
      topLayer.style.background = `
        radial-gradient(circle at ${current.posA.toFixed(1)}% 85%, rgba(${r1}, ${g1}, ${b1}, 0.45), transparent 58%),
        radial-gradient(circle at ${current.posB.toFixed(1)}% 85%, rgba(${r2}, ${g2}, ${b2}, 0.45), transparent 58%)
      `;
    }

    const sideLayer = ensureOverlay(document.getElementById("sidebar-box"), "zen-ambient-sidebar");
    if (sideLayer) {
      if (!isSidebarFixedAndVisible()) {
        sideLayer.style.opacity = "0";
      } else {
        sideLayer.style.opacity = "0.48";
        sideLayer.style.background = `
          radial-gradient(circle at 80% 15%, rgba(${r1}, ${g1}, ${b1}, 0.38), transparent 60%),
          radial-gradient(circle at 85% ${current.posY.toFixed(1)}%, rgba(${r2}, ${g2}, ${b2}, 0.38), transparent 65%),
          radial-gradient(circle at 80% 88%, rgba(${r3}, ${g3}, ${b3}, 0.38), transparent 60%)
        `;
      }
    }

    requestAnimationFrame(stepAnimation);
  }

  const boot = setInterval(() => {
    if (document.getElementById("navigator-toolbox")) {
      clearInterval(boot);
      refreshTargets();
      setInterval(refreshTargets, SAMPLE_EVERY_MS);
      requestAnimationFrame(stepAnimation);
    }
  }, 400);
})();
