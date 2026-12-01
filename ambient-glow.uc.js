
/* ==========================================================
   ZEN AMBIENT GLOW
   YouTube-inspired ambient lighting

   Zen Browser: 1.24.3b
   Firefox: 160.0.1
   Sine Mod

   Version: 1.0.1
   ========================================================== */

(() => {
  "use strict";

  const KEY = "__ZEN_AMBIENT_GLOW__";

  // Prevent duplicate instances
  if (window[KEY]) {
    window[KEY].stop();
  }

  // ========================================================
  // CONFIGURATION
  // ========================================================

  const CONFIG = {
    enabled: true,

    // Sampling frequency
    sampleInterval: 450,

    // Snapshot resolution
    snapshotScale: 0.25,

    // Sampling dimensions
    topSampleWidth: 96,
    topSampleHeight: 6,

    sideSampleWidth: 6,
    sideSampleHeight: 96,

    // Percentage of page edge to sample
    topSampleDepth: 0.025,
    sideSampleDepth: 0.025,

    // Color interpolation
    smoothing: 0.18,

    // Appearance
    opacity: 0.72,
    blur: 38,
    transition: 1800,

    // Sidebar
    sidebarEnabled: true,

    // Diagnostics
    debug: false
  };

  const ROOT = document.documentElement;

  let timer = null;
  let observer = null;

  let topTarget = null;
  let sidebarTarget = null;

  let topColors = null;
  let sideColors = null;

  let running = false;
  let destroyed = false;
  let capturing = false;

  let captureErrorLogged = false;

  // ========================================================
  // CANVAS
  // ========================================================

  const topCanvas = document.createElement("canvas");

  topCanvas.width = CONFIG.topSampleWidth;
  topCanvas.height = CONFIG.topSampleHeight;

  const topContext = topCanvas.getContext("2d", {
    willReadFrequently: true
  });

  const sideCanvas = document.createElement("canvas");

  sideCanvas.width = CONFIG.sideSampleWidth;
  sideCanvas.height = CONFIG.sideSampleHeight;

  const sideContext = sideCanvas.getContext("2d", {
    willReadFrequently: true
  });

  // ========================================================
  // UTILITIES
  // ========================================================

  function log(...args) {
    if (CONFIG.debug) {
      console.log("[Zen Ambient Glow]", ...args);
    }
  }

  function clamp(value) {
    return Math.max(0, Math.min(255, value));
  }

  function makeColor(r, g, b) {
    return {
      r: clamp(r),
      g: clamp(g),
      b: clamp(b)
    };
  }

  function colorToCSS(color) {
    return `rgb(
      ${Math.round(color.r)}
      ${Math.round(color.g)}
      ${Math.round(color.b)}
    )`;
  }

  function blendColor(current, target, amount) {
    if (!current) {
      return { ...target };
    }

    return makeColor(
      current.r + (target.r - current.r) * amount,
      current.g + (target.g - current.g) * amount,
      current.b + (target.b - current.b) * amount
    );
  }

  function smoothColors(current, target) {
    if (!target) return current;

    if (!current) {
      return target.map(color => ({ ...color }));
    }

    return current.map((color, index) =>
      blendColor(
        color,
        target[index],
        CONFIG.smoothing
      )
    );
  }

  function setColors(colors, names, prefix) {
    if (!colors) return;

    colors.forEach((color, index) => {
      ROOT.style.setProperty(
        `--ambient-${prefix}-${names[index]}`,
        colorToCSS(color)
      );
    });
  }

  // ========================================================
  // ACTIVE BROWSER
  // ========================================================

  function getActiveBrowser() {
    try {
      const browser = gBrowser.selectedBrowser;

      if (!browser || !browser.isConnected) {
        return null;
      }

      return browser;
    } catch (error) {
      log("Browser detection failed", error);
      return null;
    }
  }

  // ========================================================
  // PAGE SNAPSHOT
  // ========================================================

  async function capturePage(browser) {
    try {
      const browsingContext = browser.browsingContext;

      if (!browsingContext) {
        return null;
      }

      const windowGlobal =
        browsingContext.currentWindowGlobal;

      if (!windowGlobal ||
          typeof windowGlobal.drawSnapshot !== "function") {
        throw new Error(
          "WindowGlobalParent.drawSnapshot unavailable"
        );
      }

      // Firefox privileged snapshot API.
      // Capture the visible viewport, including its
      // currently rendered content and fixed elements.

      const bitmap = await windowGlobal.drawSnapshot(
        null,
        CONFIG.snapshotScale,
        "#000000",
        { drawView: true }
      );

      return bitmap || null;

    } catch (error) {
      if (!captureErrorLogged) {
        console.warn(
          "[Zen Ambient Glow] Snapshot unavailable:",
          error
        );

        captureErrorLogged = true;
      }

      return null;
    }
  }

  // ========================================================
  // SAMPLE PAGE EDGES
  // ========================================================

  function sampleTop(bitmap) {
    try {
      const width = bitmap.width;

      const depth = Math.max(
        1,
        Math.round(bitmap.height * CONFIG.topSampleDepth)
      );

      topContext.clearRect(
        0,
        0,
        topCanvas.width,
        topCanvas.height
      );

      topContext.drawImage(
        bitmap,
        0,
        0,
        width,
        depth,
        0,
        0,
        topCanvas.width,
        topCanvas.height
      );

      return extractColors(
        topContext.getImageData(
          0,
          0,
          topCanvas.width,
          topCanvas.height
        ),
        true
      );

    } catch (error) {
      log("Top sampling failed", error);
      return null;
    }
  }

  function sampleSidebar(bitmap, rightSide) {
    try {
      const width = bitmap.width;
      const height = bitmap.height;

      const depth = Math.max(
        1,
        Math.round(width * CONFIG.sideSampleDepth)
      );

      const sourceX = rightSide
        ? width - depth
        : 0;

      sideContext.clearRect(
        0,
        0,
        sideCanvas.width,
        sideCanvas.height
      );

      sideContext.drawImage(
        bitmap,
        sourceX,
        0,
        depth,
        height,
        0,
        0,
        sideCanvas.width,
        sideCanvas.height
      );

      return extractColors(
        sideContext.getImageData(
          0,
          0,
          sideCanvas.width,
          sideCanvas.height
        ),
        false
      );

    } catch (error) {
      log("Sidebar sampling failed", error);
      return null;
    }
  }

  // ========================================================
  // COLOR EXTRACTION
  // ========================================================

  function extractColors(imageData, horizontal) {
    const { data, width, height } = imageData;

    const result = [];

    const axisLength = horizontal
      ? width
      : height;

    for (let section = 0; section < 3; section++) {
      const start = Math.floor(
        section * axisLength / 3
      );

      const end = Math.floor(
        (section + 1) * axisLength / 3
      );

      let r = 0;
      let g = 0;
      let b = 0;
      let total = 0;

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const position = horizontal ? x : y;

          if (position < start || position >= end) {
            continue;
          }

          const index = (y * width + x) * 4;

          const alpha = data[index + 3] / 255;

          r += data[index] * alpha;
          g += data[index + 1] * alpha;
          b += data[index + 2] * alpha;

          total++;
        }
      }

      result.push(
        total > 0
          ? makeColor(
              r / total,
              g / total,
              b / total
            )
          : makeColor(0, 0, 0)
      );
    }

    return result;
  }

  // ========================================================
  // TOOLBAR
  // ========================================================

  function setupTopToolbar() {
    const toolbar = document.getElementById(
      "navigator-toolbox"
    );

    if (!toolbar) return;

    if (topTarget !== toolbar) {
      if (topTarget) {
        topTarget.classList.remove(
          "ambient-glow-target"
        );
      }

      topTarget = toolbar;

      topTarget.classList.add(
        "ambient-glow-target"
      );
    }
  }

  // ========================================================
  // SIDEBAR DETECTION
  // ========================================================

  function isSidebarPinned() {
    const expanded =
      ROOT.getAttribute("zen-sidebar-expanded") === "true";

    if (!expanded) return false;

    const toolbox = document.getElementById(
      "navigator-toolbox"
    );

    if (!toolbox) return false;

    // Ignore temporary hover expansion.
    if (
      toolbox.hasAttribute("zen-has-hover") ||
      toolbox.hasAttribute("zen-user-show")
    ) {
      return false;
    }

    return true;
  }

  function findSidebar() {
    const selectors = [
      "#zen-tabs-wrapper",
      "#TabsToolbar",
      "#tabbrowser-tabs",
      "#zen-sidebar",
      "#zen-sidebar-container",
      "#zen-sidebar-panel",
      "#zen-sidebar-main"
    ];

    for (const selector of selectors) {
      const element = document.querySelector(selector);

      if (!element || !element.isConnected) {
        continue;
      }

      const rect = element.getBoundingClientRect();

      // Must be a genuinely vertical surface.
      if (
        rect.width < 1 ||
        rect.height < 1 ||
        rect.height < rect.width * 1.25 ||
        rect.height < window.innerHeight * 0.35 ||
        rect.width > window.innerWidth * 0.5
      ) {
        continue;
      }

      return element;
    }

    return null;
  }

  function setupSidebar() {
    if (!CONFIG.sidebarEnabled || !isSidebarPinned()) {
      removeSidebar();
      return;
    }

    const sidebar = findSidebar();

    if (!sidebar) {
      removeSidebar();
      return;
    }

    if (sidebarTarget !== sidebar) {
      removeSidebar();

      sidebarTarget = sidebar;

      sidebarTarget.classList.add(
        "ambient-glow-sidebar-target"
      );
    }

    const rect = sidebar.getBoundingClientRect();

    const rightSide =
      rect.left > window.innerWidth / 2;

    sidebarTarget.classList.toggle(
      "ambient-glow-right",
      rightSide
    );
  }

  function removeSidebar() {
    if (!sidebarTarget) return;

    sidebarTarget.classList.remove(
      "ambient-glow-sidebar-target",
      "ambient-glow-right"
    );

    sidebarTarget = null;
  }

  // ========================================================
  // MAIN SAMPLING LOOP
  // ========================================================

  async function update() {
    if (
      !running ||
      destroyed ||
      !CONFIG.enabled ||
      capturing
    ) {
      return;
    }

    capturing = true;

    let bitmap = null;

    try {
      setupTopToolbar();
      setupSidebar();

      const browser = getActiveBrowser();

      if (!browser) return;

      bitmap = await capturePage(browser);

      if (!bitmap || destroyed || !running) {
        return;
      }

      // TOP TOOLBAR

      const newTop = sampleTop(bitmap);

      if (newTop) {
        topColors = smoothColors(
          topColors,
          newTop
        );

        setColors(
          topColors,
          ["left", "center", "right"],
          "top"
        );
      }

      // SIDEBAR

      if (
        sidebarTarget &&
        isSidebarPinned()
      ) {
        const rect =
          sidebarTarget.getBoundingClientRect();

        const rightSide =
          rect.left > window.innerWidth / 2;

        const newSide = sampleSidebar(
          bitmap,
          rightSide
        );

        if (newSide) {
          sideColors = smoothColors(
            sideColors,
            newSide
          );

          setColors(
            sideColors,
            ["top", "center", "bottom"],
            "side"
          );
        }
      }

    } catch (error) {
      log("Update failed", error);

    } finally {
      if (bitmap && typeof bitmap.close === "function") {
        bitmap.close();
      }

      capturing = false;
    }
  }

  // ========================================================
  // INITIALIZATION
  // ========================================================

  function applyConfiguration() {
    ROOT.style.setProperty(
      "--ambient-glow-opacity",
      CONFIG.opacity
    );

    ROOT.style.setProperty(
      "--ambient-glow-blur",
      `${CONFIG.blur}px`
    );

    ROOT.style.setProperty(
      "--ambient-glow-speed",
      `${CONFIG.transition}ms`
    );
  }

  function start() {
    if (running || destroyed) return;

    running = true;

    topColors = null;
    sideColors = null;

    applyConfiguration();

    setupTopToolbar();
    setupSidebar();

    update();

    timer = window.setInterval(
      update,
      CONFIG.sampleInterval
    );

    observer = new MutationObserver(() => {
      setupTopToolbar();
      setupSidebar();
    });

    observer.observe(ROOT, {
      attributes: true,
      childList: true,
      subtree: true,
      attributeFilter: [
        "zen-sidebar-expanded",
        "zen-has-hover",
        "zen-user-show",
        "class"
      ]
    });

    window.addEventListener(
      "resize",
      update
    );

    log("Started successfully");
  }

  // ========================================================
  // CLEANUP
  // ========================================================

  function stop() {
    running = false;

    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }

    if (observer) {
      observer.disconnect();
      observer = null;
    }

    window.removeEventListener(
      "resize",
      update
    );

    if (topTarget) {
      topTarget.classList.remove(
        "ambient-glow-target"
      );

      topTarget = null;
    }

    removeSidebar();

    const variables = [
      "--ambient-glow-opacity",
      "--ambient-glow-blur",
      "--ambient-glow-speed",

      "--ambient-top-left",
      "--ambient-top-center",
      "--ambient-top-right",

      "--ambient-side-top",
      "--ambient-side-center",
      "--ambient-side-bottom"
    ];

    for (const variable of variables) {
      ROOT.style.removeProperty(variable);
    }

    log("Stopped");
  }

  // ========================================================
  // PUBLIC API
  // ========================================================

  const API = {
    start,
    stop,

    configure(options = {}) {
      Object.assign(CONFIG, options);

      applyConfiguration();

      if (
        options.enabled !== undefined &&
        options.enabled
      ) {
        if (!running) start();
      }

      if (
        options.enabled !== undefined &&
        !options.enabled
      ) {
        stop();
      }

      if (
        options.sidebarEnabled !== undefined
      ) {
        setupSidebar();
      }

      if (
        options.sampleInterval !== undefined &&
        running
      ) {
        window.clearInterval(timer);

        timer = window.setInterval(
          update,
          CONFIG.sampleInterval
        );
      }
    },

    getConfig() {
      return { ...CONFIG };
    },

    refresh() {
      update();
    }
  };

  window[KEY] = API;

  // ========================================================
  // START
  // ========================================================

  if (document.readyState === "loading") {
    window.addEventListener(
      "DOMContentLoaded",
      start,
      { once: true }
    );
  } else {
    start();
  }

  // ========================================================
  // UNLOAD
  // ========================================================

  window.addEventListener(
    "unload",
    () => {
      destroyed = true;
      stop();

      if (window[KEY] === API) {
        delete window[KEY];
      }
    },
    { once: true }
  );

})();
