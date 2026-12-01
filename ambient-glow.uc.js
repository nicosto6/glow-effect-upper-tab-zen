
/* ==========================================================
   ZEN AMBIENT GLOW
   YouTube-inspired ambient lighting for Zen Browser

   Target:
   Zen Browser 1.24.3b
   Firefox 160.0.1
   Sine Mod Manager

   Version: 1.0.0
   ========================================================== */

(() => {
  "use strict";

  const GLOBAL_KEY = "__ZEN_AMBIENT_GLOW__";

  // Avoid duplicate initialization.
  if (window[GLOBAL_KEY]) {
    return;
  }

  const CONFIG = {
    enabled: true,

    // Sampling
    sampleInterval: 450,
    sampleWidth: 48,
    sampleHeight: 6,
    sampleDepth: 24,

    // Sidebar sampling
    sideSampleWidth: 6,
    sideSampleHeight: 48,
    sideSampleDepth: 24,

    // Temporal smoothing
    smoothing: 0.18,

    // Glow intensity
    opacity: 0.72,

    // CSS blur
    blur: 38,

    // Transition duration
    transition: 1800,

    // Debugging
    debug: false
  };

  const ROOT = document.documentElement;

  let interval = null;
  let observer = null;

  let topTarget = null;
  let sidebarTarget = null;

  let topOverlay = null;
  let sidebarOverlay = null;

  let topColors = null;
  let sideColors = null;

  let running = false;
  let destroyed = false;

  const COLOR_NAMES = [
    "left",
    "center",
    "right"
  ];

  const SIDE_COLOR_NAMES = [
    "top",
    "center",
    "bottom"
  ];

  // --------------------------------------------------------
  // UTILITIES
  // --------------------------------------------------------

  function log(...args) {
    if (CONFIG.debug) {
      console.log("[Ambient Glow]", ...args);
    }
  }

  function clamp(value, min = 0, max = 255) {
    return Math.max(min, Math.min(max, value));
  }

  function makeColor(r, g, b) {
    return {
      r: clamp(r),
      g: clamp(g),
      b: clamp(b)
    };
  }

  function blendColor(current, target, amount) {
    if (!current) {
      return target;
    }

    return makeColor(
      current.r + (target.r - current.r) * amount,
      current.g + (target.g - current.g) * amount,
      current.b + (target.b - current.b) * amount
    );
  }

  function colorToCSS(color) {
    if (!color) {
      return "rgba(0, 0, 0, 0)";
    }

    return `rgb(
      ${Math.round(color.r)}
      ${Math.round(color.g)}
      ${Math.round(color.b)}
    )`;
  }

  function createInitialColors() {
    return [
      makeColor(0, 0, 0),
      makeColor(0, 0, 0),
      makeColor(0, 0, 0)
    ];
  }

  // --------------------------------------------------------
  // FIND ACTIVE BROWSER
  // --------------------------------------------------------

  function getActiveBrowser() {
    try {
      const browser = gBrowser.selectedBrowser;

      if (!browser) {
        return null;
      }

      if (!browser.isConnected) {
        return null;
      }

      return browser;
    } catch (error) {
      log("Unable to find active browser", error);
      return null;
    }
  }

  // --------------------------------------------------------
  // CREATE SAMPLE CANVAS
  // --------------------------------------------------------

  function createCanvas(width, height) {
    const canvas = document.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "canvas"
    );

    canvas.width = width;
    canvas.height = height;

    return canvas;
  }

  const topCanvas = createCanvas(
    CONFIG.sampleWidth,
    CONFIG.sampleHeight
  );

  const sideCanvas = createCanvas(
    CONFIG.sideSampleWidth,
    CONFIG.sideSampleHeight
  );

  const topContext = topCanvas.getContext("2d", {
    willReadFrequently: true
  });

  const sideContext = sideCanvas.getContext("2d", {
    willReadFrequently: true
  });

  // --------------------------------------------------------
  // PIXEL SAMPLING
  // --------------------------------------------------------

  function captureStrip(
    browser,
    canvas,
    context,
    width,
    height,
    horizontal
  ) {
    try {
      const content = browser.contentWindow;

      if (!content || !content.document) {
        return null;
      }

      const viewportWidth = content.innerWidth;
      const viewportHeight = content.innerHeight;

      if (!viewportWidth || !viewportHeight) {
        return null;
      }

      const depth = horizontal
        ? Math.min(CONFIG.sampleDepth, viewportHeight)
        : Math.min(CONFIG.sideSampleDepth, viewportWidth);

      const sourceWidth = horizontal
        ? viewportWidth
        : depth;

      const sourceHeight = horizontal
        ? depth
        : viewportHeight;

      canvas.width = width;
      canvas.height = height;

      context.setTransform(
        width / sourceWidth,
        0,
        0,
        height / sourceHeight,
        0,
        0
      );

      // Draw only the visible page strip.
      // This avoids capturing the entire browser window.

      context.drawWindow(
        content,
        content.scrollX,
        content.scrollY,
        sourceWidth,
        sourceHeight,
        "rgb(0,0,0)"
      );

      return context.getImageData(
        0,
        0,
        width,
        height
      );

    } catch (error) {
      log("Pixel capture failed", error);
      return null;
    }
  }

  // --------------------------------------------------------
  // COLOR EXTRACTION
  // --------------------------------------------------------

  function extractColors(imageData, horizontal) {
    if (!imageData) {
      return null;
    }

    const { data, width, height } = imageData;

    const result = [];

    for (let section = 0; section < 3; section++) {
      const start = Math.floor(section * width / 3);
      const end = Math.floor((section + 1) * width / 3);

      let r = 0;
      let g = 0;
      let b = 0;

      let total = 0;

      for (let y = 0; y < height; y++) {
        for (let x = start; x < end; x++) {
          const index = (y * width + x) * 4;

          const alpha = data[index + 3] / 255;

          r += data[index] * alpha;
          g += data[index + 1] * alpha;
          b += data[index + 2] * alpha;

          total += 1;
        }
      }

      if (total === 0) {
        result.push(makeColor(0, 0, 0));
        continue;
      }

      result.push(
        makeColor(
          r / total,
          g / total,
          b / total
        )
      );
    }

    return result;
  }

  // --------------------------------------------------------
  // UPDATE COLORS
  // --------------------------------------------------------

  function updateColorVariables(colors, names, prefix) {
    if (!colors) {
      return;
    }

    colors.forEach((color, index) => {
      const variable = `--ambient-${prefix}-${names[index]}`;

      ROOT.style.setProperty(
        variable,
        colorToCSS(color)
      );
    });
  }

  function smoothColors(current, target) {
    if (!target) {
      return current;
    }

    if (!current) {
      return target;
    }

    return current.map((color, index) =>
      blendColor(
        color,
        target[index],
        CONFIG.smoothing
      )
    );
  }

  // --------------------------------------------------------
  // TOP TOOLBAR
  // --------------------------------------------------------

  function findTopToolbar() {
    return document.getElementById("navigator-toolbox");
  }

  function createOverlay(parent, id) {
    if (!parent) {
      return null;
    }

    let overlay = parent.querySelector(
      `:scope > #${id}`
    );

    if (overlay) {
      return overlay;
    }

    overlay = document.createXULElement
      ? document.createXULElement("box")
      : document.createElement("div");

    overlay.id = id;
    overlay.setAttribute("class", "ambient-glow-overlay");

    parent.insertBefore(
      overlay,
      parent.firstChild
    );

    return overlay;
  }

  function setupTopToolbar() {
    const toolbar = findTopToolbar();

    if (!toolbar) {
      return;
    }

    if (topTarget !== toolbar) {
      if (topTarget) {
        topTarget.classList.remove("ambient-glow-target");
      }

      topTarget = toolbar;

      topTarget.classList.add("ambient-glow-target");
    }

    topOverlay = createOverlay(
      toolbar,
      "ambient-glow-top"
    );
  }

  // --------------------------------------------------------
  // SIDEBAR DETECTION
  // --------------------------------------------------------

  function findSidebar() {
    const selectors = [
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

      if (
        rect.width < 1 ||
        rect.height < 1 ||
        rect.width > window.innerWidth * 0.5
      ) {
        continue;
      }

      return element;
    }

    return null;
  }

  function isSidebarPinned() {
    const toolbox = findTopToolbar();

    if (!toolbox) {
      return false;
    }

    const expanded =
      toolbox.getAttribute("zen-sidebar-expanded") === "true";

    const temporaryHover =
      toolbox.hasAttribute("zen-has-hover") ||
      toolbox.hasAttribute("zen-user-show");

    const temporaryClass =
      toolbox.classList.contains("zen-hover");

    return expanded && !temporaryHover && !temporaryClass;
  }

  function setupSidebar() {
    const sidebar = findSidebar();

    if (!sidebar || !isSidebarPinned()) {
      if (sidebarTarget) {
        sidebarTarget.classList.remove(
          "ambient-glow-sidebar-target",
          "ambient-glow-right"
        );
      }

      sidebarTarget = null;
      sidebarOverlay = null;

      return;
    }

    if (sidebarTarget !== sidebar) {
      if (sidebarTarget) {
        sidebarTarget.classList.remove(
          "ambient-glow-sidebar-target",
          "ambient-glow-right"
        );
      }

      sidebarTarget = sidebar;

      sidebarTarget.classList.add(
        "ambient-glow-sidebar-target"
      );
    }

    const rect = sidebar.getBoundingClientRect();

    const isRight = rect.left > window.innerWidth / 2;

    sidebarTarget.classList.toggle(
      "ambient-glow-right",
      isRight
    );

    sidebarOverlay = createOverlay(
      sidebar,
      "ambient-glow-sidebar"
    );
  }

  // --------------------------------------------------------
  // SAMPLING ENGINE
  // --------------------------------------------------------

  function sampleTop(browser) {
    const image = captureStrip(
      browser,
      topCanvas,
      topContext,
      CONFIG.sampleWidth,
      CONFIG.sampleHeight,
      true
    );

    return extractColors(image, true);
  }

  function sampleSidebar(browser) {
    const image = captureStrip(
      browser,
      sideCanvas,
      sideContext,
      CONFIG.sideSampleWidth,
      CONFIG.sideSampleHeight,
      false
    );

    return extractColors(image, false);
  }

  // --------------------------------------------------------
  // MAIN UPDATE
  // --------------------------------------------------------

  function update() {
    if (!CONFIG.enabled || destroyed) {
      return;
    }

    setupTopToolbar();
    setupSidebar();

    const browser = getActiveBrowser();

    if (!browser) {
      return;
    }

    // Top toolbar is always active.
    const newTopColors = sampleTop(browser);

    if (newTopColors) {
      topColors = smoothColors(
        topColors,
        newTopColors
      );

      updateColorVariables(
        topColors,
        COLOR_NAMES,
        "top"
      );
    }

    // Sidebar only when permanently expanded.
    if (sidebarTarget && isSidebarPinned()) {
      const newSideColors = sampleSidebar(browser);

      if (newSideColors) {
        sideColors = smoothColors(
          sideColors,
          newSideColors
        );

        updateColorVariables(
          sideColors,
          SIDE_COLOR_NAMES,
          "side"
        );
      }
    }
  }

  // --------------------------------------------------------
  // INITIALIZATION
  // --------------------------------------------------------

  function start() {
    if (running || destroyed) {
      return;
    }

    running = true;

    topColors = createInitialColors();
    sideColors = createInitialColors();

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

    setupTopToolbar();
    setupSidebar();

    // Initial capture.
    update();

    interval = window.setInterval(
      update,
      CONFIG.sampleInterval
    );

    observer = new MutationObserver(() => {
      setupTopToolbar();
      setupSidebar();
    });

    observer.observe(document.documentElement, {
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

    log("Ambient Glow initialized");
  }

  // --------------------------------------------------------
  // CLEANUP
  // --------------------------------------------------------

  function stop() {
    if (!running) {
      return;
    }

    running = false;

    if (interval) {
      window.clearInterval(interval);
      interval = null;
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
    }

    if (sidebarTarget) {
      sidebarTarget.classList.remove(
        "ambient-glow-sidebar-target",
        "ambient-glow-right"
      );
    }

    if (topOverlay) {
      topOverlay.remove();
    }

    if (sidebarOverlay) {
      sidebarOverlay.remove();
    }

    for (const name of COLOR_NAMES) {
      ROOT.style.removeProperty(
        `--ambient-top-${name}`
      );
    }

    for (const name of SIDE_COLOR_NAMES) {
      ROOT.style.removeProperty(
        `--ambient-side-${name}`
      );
    }

    ROOT.style.removeProperty(
      "--ambient-glow-opacity"
    );

    ROOT.style.removeProperty(
      "--ambient-glow-blur"
    );

    ROOT.style.removeProperty(
      "--ambient-glow-speed"
    );

    log("Ambient Glow stopped");
  }

  // --------------------------------------------------------
  // PUBLIC API
  // --------------------------------------------------------

  window[GLOBAL_KEY] = {
    start,
    stop,

    configure(options = {}) {
      Object.assign(CONFIG, options);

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
    },

    getConfig() {
      return { ...CONFIG };
    }
  };

  // --------------------------------------------------------
  // START
  // --------------------------------------------------------

  if (document.readyState === "loading") {
    window.addEventListener(
      "load",
      start,
      { once: true }
    );
  } else {
    start();
  }

  // Sine unload support.
  window.addEventListener(
    "unload",
    () => {
      destroyed = true;
      stop();
      delete window[GLOBAL_KEY];
    },
    { once: true }
  );

})();
