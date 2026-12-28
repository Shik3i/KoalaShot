(() => {
  const { t } = globalThis.koalaShotLocale;
  if (globalThis.__koalaShotCaptureContentLoaded) {
    return;
  }
  globalThis.__koalaShotCaptureContentLoaded = true;

  const api = globalThis.browser || globalThis.chrome;
  const CAPTURE_PORT_PREFIX = "koalashot-capture:";
  const WATCHDOG_TIMEOUT_MS = 30_000;
  const PAINT_SETTLE_MS = 120;
  let activeSession = null;
  // Only scrolls of the captured root invalidate a frame. Unrelated scrollable
  // elements on the page (carousels, chat panes, code fields) must not abort a
  // capture whose pixels are unchanged.
  const markFrameChange = (event) => {
    const session = activeSession;
    if (!session) return;
    if (event.type === "scroll") {
      const target = event.target;
      if (session.targetElement) {
        if (target !== session.targetElement) return;
      } else if (target !== document && target !== document.documentElement && target !== document.body) {
        return;
      }
    }
    session.frameRevision++;
  };
  document.addEventListener("scroll", markFrameChange, { capture: true, passive: true });
  window.addEventListener("resize", markFrameChange, { passive: true });

  function send(port, message) {
    try {
      port.postMessage(message);
    } catch {
      // A disconnected popup is handled by onDisconnect and the watchdog.
    }
  }

  function wait(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }

  function nextAnimationFrame() {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 16);
      }
    });
  }

  async function waitForPaint() {
    await nextAnimationFrame();
    await nextAnimationFrame();
    await wait(PAINT_SETTLE_MS);
  }

  function isValidSessionId(value) {
    return typeof value === "string" && /^[A-Za-z0-9-]{16,128}$/.test(value);
  }

  function isValidMessage(message) {
    if (!message || typeof message !== "object" || !isValidSessionId(message.sessionId)) {
      return false;
    }
    if (!["start", "scroll", "restore", "ping"].includes(message.type)) {
      return false;
    }
    if (message.type === "start") {
      return message.target === undefined || ["page", "internal", "visible"].includes(message.target);
    }
    if (message.type !== "scroll") {
      return true;
    }
    return Number.isFinite(message.requestedY)
      && message.requestedY >= 0
      && message.requestedY <= 100_000_000
      && Number.isInteger(message.sectionIndex)
      && message.sectionIndex >= 0
      && Number.isInteger(message.sectionCount)
      && message.sectionCount > 0
      && message.sectionCount <= 100_000
      && typeof message.isFinal === "boolean";
  }

  // The viewport scrolls when the root's overflow (or, if that is visible, the
  // body's propagated overflow) allows it. Layouts that clip the viewport
  // (`html,body{overflow:hidden}`) must not be treated as a long document.
  function documentCanScroll() {
    const root = document.documentElement;
    const body = document.body;
    if (!root) return false;
    const rootOverflowY = getComputedStyle(root).overflowY;
    const bodyOverflowY = body ? getComputedStyle(body).overflowY : "visible";
    const viewportOverflowY = rootOverflowY === "visible" ? bodyOverflowY : rootOverflowY;
    if (viewportOverflowY === "hidden" || viewportOverflowY === "clip") {
      return false;
    }
    const scroller = document.scrollingElement || root;
    return (scroller.scrollHeight || 0) > window.innerHeight + 1;
  }

  function measurePage() {
    const root = document.documentElement;
    const body = document.body;
    const canScrollDocument = documentCanScroll();
    const scroller = document.scrollingElement || root;
    // Only the reachable document height counts. A clipped body (overflow:hidden)
    // can report a tall scrollHeight while the viewport cannot move at all.
    const documentHeight = canScrollDocument
      ? Math.max(window.innerHeight, scroller?.scrollHeight || 0)
      : Math.max(window.innerHeight || 0, 0);
    const widths = [
      root?.scrollWidth || 0,
      root?.offsetWidth || 0,
      body?.scrollWidth || 0,
      body?.offsetWidth || 0,
      window.innerWidth || 0,
    ];
    return {
      documentHeight,
      documentWidth: Math.max(...widths),
      viewportHeight: window.innerHeight,
      viewportWidth: window.innerWidth,
      scrollX: window.scrollX,
      scrollY: window.scrollY,
      canScrollDocument,
    };
  }

  function findInternalScrollArea(measurement) {
    // The body itself can be the scroll container (`html{overflow:hidden} body{overflow:auto}`).
    const elements = document.body ? [document.body, ...document.body.querySelectorAll("*")] : [];
    let best = null;
    let bestScore = 0;
    for (const element of elements) {
      if (!(element instanceof HTMLElement)) {
        continue;
      }
      if (element.scrollHeight - element.clientHeight < 100) {
        continue;
      }
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      if (style.visibility !== "visible" || style.display === "none"
        || rect.left < 0 || rect.top < 0 || rect.right > measurement.viewportWidth + 1
        || rect.bottom > measurement.viewportHeight + 1
        || Math.abs(rect.width - element.offsetWidth) > 1
        || Math.abs(rect.height - element.offsetHeight) > 1) {
        continue;
      }
      const scrollable = /(auto|scroll|overlay)/.test(style.overflowY);
      const sizeable = element.clientWidth >= measurement.viewportWidth * 0.5
        && element.clientHeight >= measurement.viewportHeight * 0.35;
      if (scrollable && sizeable) {
        const score = element.clientWidth * element.scrollHeight;
        if (score > bestScore) {
          best = element;
          bestScore = score;
        }
      }
    }
    return best;
  }

  function measureSession(session) {
    const screenViewportWidth = window.innerWidth;
    const screenViewportHeight = window.innerHeight;
    if (session.captureTarget === "visible") {
      return {
        documentHeight: screenViewportHeight,
        documentWidth: screenViewportWidth,
        viewportWidth: screenViewportWidth,
        viewportHeight: screenViewportHeight,
        screenViewportWidth,
        screenViewportHeight,
        captureRect: { left: 0, top: 0, width: screenViewportWidth, height: screenViewportHeight },
        scrollX: 0,
        scrollY: 0,
      };
    }
    if (session.captureTarget === "internal") {
      const target = session.targetElement;
      const rect = target.getBoundingClientRect();
      const style = getComputedStyle(target);
      const borderLeft = Number.parseFloat(style.borderLeftWidth) || 0;
      const borderTop = Number.parseFloat(style.borderTopWidth) || 0;
      const captureRect = {
        left: rect.left + borderLeft,
        top: rect.top + borderTop,
        width: target.clientWidth,
        height: target.clientHeight,
      };
      if (captureRect.left < 0 || captureRect.top < 0
        || captureRect.left + captureRect.width > screenViewportWidth + 1
        || captureRect.top + captureRect.height > screenViewportHeight + 1
        || captureRect.width <= 0 || captureRect.height <= 0) {
        throw new Error(t("ui_the_internal_scroll_area_must_be_fully_visible_in_the_browser_viewport"));
      }
      return {
        documentHeight: target.scrollHeight,
        documentWidth: target.scrollWidth,
        viewportWidth: target.clientWidth,
        viewportHeight: target.clientHeight,
        screenViewportWidth,
        screenViewportHeight,
        captureRect,
        scrollX: target.scrollLeft,
        scrollY: target.scrollTop,
      };
    }
    const page = measurePage();
    return {
      ...page,
      screenViewportWidth,
      screenViewportHeight,
      captureRect: { left: 0, top: 0, width: screenViewportWidth, height: screenViewportHeight },
    };
  }

  function recordStyle(element, property) {
    return {
      element,
      property,
      value: element.style.getPropertyValue(property),
      priority: element.style.getPropertyPriority(property),
    };
  }

  function restoreStyle(record) {
    if (!record) return;
    if (record.value) {
      record.element.style.setProperty(record.property, record.value, record.priority);
    } else {
      record.element.style.removeProperty(record.property);
    }
  }

  function classifyPositionedElement(element) {
    const style = getComputedStyle(element);
    if (style.position !== "fixed" && style.position !== "sticky") {
      return null;
    }
    const rect = element.getBoundingClientRect();
    const atTop = rect.top <= 8 || style.top !== "auto";
    const atBottom = rect.bottom >= window.innerHeight - 8 || style.bottom !== "auto";
    if (style.position === "sticky") {
      return "sticky";
    }
    return atTop ? "fixed-top" : atBottom ? "fixed-bottom" : "fixed-floating";
  }

  function collectPositionedElements() {
    const elements = [];
    for (const element of document.querySelectorAll("body *")) {
      if (!(element instanceof HTMLElement)) {
        continue;
      }
      const kind = classifyPositionedElement(element);
      if (kind) {
        elements.push({
          element,
          kind,
          visibility: recordStyle(element, "visibility"),
          layout: kind === "sticky" ? ["position", "top", "right", "bottom", "left"].map((property) => recordStyle(element, property)) : [],
        });
        if (kind === "sticky") {
          element.style.setProperty("position", "relative", "important");
          for (const property of ["top", "right", "bottom", "left"]) element.style.setProperty(property, "auto", "important");
        }
      }
    }
    return elements;
  }

  function setVisibility(item, visible) {
    if (visible) {
      restoreStyle(item.visibility);
      return;
    }
    item.element.style.setProperty("visibility", "hidden", "important");
  }

  function applySectionVisibility(session, sectionIndex, isFinal) {
    for (const item of session.positionedElements) {
      if (item.kind === "sticky") continue;
      const hidden = item.kind === "fixed-top"
        ? sectionIndex > 0
        : item.kind === "fixed-bottom"
          ? !isFinal
          : sectionIndex > 0;
      setVisibility(item, !hidden);
    }
  }

  const CAPTURE_STYLE_TEXT = [
    "html.koalashot-capturing { scrollbar-width: none !important; }",
    "html.koalashot-capturing::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }",
    "html.koalashot-capturing [data-koalashot-capture-target] { scrollbar-width: none !important; }",
    "html.koalashot-capturing [data-koalashot-capture-target]::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }",
    "html.koalashot-capturing, html.koalashot-capturing * { scroll-behavior: auto !important; }",
    "html.koalashot-capturing, html.koalashot-capturing * { scroll-snap-type: none !important; overflow-anchor: none !important; }",
    "html.koalashot-capturing *, html.koalashot-capturing *::before, html.koalashot-capturing *::after { animation-play-state: paused !important; transition: none !important; caret-color: transparent !important; }",
  ].join("\n");

  // Constructable style sheets bypass a page's `<style>` restrictions (CSP
  // `style-src`). Fall back to a <style> element only where unsupported.
  function createCaptureStyles() {
    try {
      const Sheet = globalThis.CSSStyleSheet;
      if (typeof Sheet === "function" && "adoptedStyleSheets" in document
        && typeof Sheet.prototype.replaceSync === "function") {
        const sheet = new Sheet();
        sheet.replaceSync(CAPTURE_STYLE_TEXT);
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
        return { remove() { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((item) => item !== sheet); } };
      }
    } catch {
      // Fall through to the element-based stylesheet.
    }
    const style = document.createElement("style");
    style.id = "koalashot-capture-styles";
    style.textContent = CAPTURE_STYLE_TEXT;
    (document.head || document.documentElement).appendChild(style);
    return style;
  }

  function restorePage(session) {
    if (!session || session.cleaned) {
      return;
    }
    session.cleaned = true;
    if (session.captureTarget === "visible") return;
    for (const item of session.positionedElements || []) {
      restoreStyle(item.visibility);
      item.layout.forEach(restoreStyle);
    }
    if (session.targetElement) {
      if (session.targetAttributeValue === null) {
        session.targetElement.removeAttribute("data-koalashot-capture-target");
      } else {
        session.targetElement.setAttribute("data-koalashot-capture-target", session.targetAttributeValue);
      }
      restoreStyle(session.targetScrollBehavior);
      restoreStyle(session.targetScrollbarWidth);
      try {
        session.targetElement.scrollTo({ left: session.scrollX, top: session.scrollY, behavior: "auto" });
      } catch {
        session.targetElement.scrollLeft = session.scrollX;
        session.targetElement.scrollTop = session.scrollY;
      }
    } else {
      try {
        window.scrollTo(session.scrollX, session.scrollY);
      } catch {
        // Navigation may have made restoring the old position impossible.
      }
    }
    try {
      session.styleElement?.remove();
    } catch {
      // A page that replaced adoptedStyleSheets or removed the node needs no cleanup.
    }
    if (document.documentElement) {
      if (!session.captureClassWasPresent) {
        document.documentElement.classList.remove("koalashot-capturing");
      }
      restoreStyle(session.rootScrollBehavior);
    }
    if (document.body) {
      restoreStyle(session.bodyScrollBehavior);
      restoreStyle(session.bodyPaddingRight);
    }
  }

  function clearActiveSession(session) {
    if (activeSession === session) {
      activeSession = null;
    }
  }

  function isCurrentSession(session, port, sessionId) {
    return activeSession === session
      && session.port === port
      && session.sessionId === sessionId
      && !session.cleaned;
  }

  async function startSession(port, message) {
    if (activeSession) {
      restorePage(activeSession);
      clearActiveSession(activeSession);
    }
    const before = measurePage();
    let captureTarget = ["internal", "visible"].includes(message.target) ? message.target : "page";
    let internalScrollArea = null;
    if (captureTarget === "internal") {
      internalScrollArea = findInternalScrollArea(before);
    } else if (captureTarget === "page" && !before.canScrollDocument) {
      // The viewport cannot scroll. A body that is itself the scroll container
      // is captured as an internal area; a page with only an inner scroll area
      // keeps the visible-area fallback with its explicit retry action; a
      // clipped or short page is captured as one visible viewport.
      const candidate = findInternalScrollArea(before);
      if (candidate === document.body) {
        internalScrollArea = candidate;
        captureTarget = "internal";
      } else if (candidate) {
        captureTarget = "visible";
      }
    }
    if (captureTarget === "internal" && !internalScrollArea) {
      send(port, { ok: false, sessionId: message.sessionId, error: "internal-scroll", message: t("ui_no_scrollable_internal_area_was_found_on_this_page") });
      return;
    }

    const root = document.documentElement;
    const body = document.body;
    // Read the scrollbar gutter before the scrollbar is hidden: afterwards
    // innerWidth - clientWidth is always 0 and the compensation would be lost.
    const pageGutter = captureTarget === "page" && root
      ? Math.max(0, window.innerWidth - root.clientWidth)
      : 0;
    const session = {
      sessionId: message.sessionId,
      port,
      captureTarget,
      targetElement: internalScrollArea,
      pageGutter,
      scrollX: captureTarget === "internal" ? internalScrollArea.scrollLeft : before.scrollX,
      scrollY: captureTarget === "internal" ? internalScrollArea.scrollTop : before.scrollY,
      captureClassWasPresent: root?.classList.contains("koalashot-capturing") || false,
      rootScrollBehavior: root ? recordStyle(root, "scroll-behavior") : null,
      bodyScrollBehavior: body ? recordStyle(body, "scroll-behavior") : null,
      bodyPaddingRight: body ? recordStyle(body, "padding-right") : null,
      targetScrollBehavior: internalScrollArea ? recordStyle(internalScrollArea, "scroll-behavior") : null,
      targetScrollbarWidth: internalScrollArea ? recordStyle(internalScrollArea, "scrollbar-width") : null,
      targetAttributeValue: internalScrollArea?.getAttribute("data-koalashot-capture-target") ?? null,
      positionedElements: [],
      styleElement: null,
      cleaned: false,
      lastMessageAt: Date.now(),
      frameRevision: 0,
    };
    activeSession = session;

    try {
      if (root && captureTarget !== "visible") {
        root.classList.add("koalashot-capturing");
        root.style.setProperty("scroll-behavior", "auto", "important");
      }
      if (internalScrollArea) {
        internalScrollArea.setAttribute("data-koalashot-capture-target", "true");
        internalScrollArea.style.setProperty("scroll-behavior", "auto", "important");
        internalScrollArea.style.setProperty("scrollbar-width", "none", "important");
      }
      if (body && captureTarget !== "visible") {
        body.style.setProperty("scroll-behavior", "auto", "important");
        if (captureTarget === "page" && session.pageGutter > 0) {
          const currentPadding = Number.parseFloat(getComputedStyle(body).paddingRight) || 0;
          body.style.setProperty("padding-right", `${currentPadding + session.pageGutter}px`, "important");
        }
      }
      if (captureTarget !== "visible") {
        session.styleElement = createCaptureStyles();
        session.positionedElements = collectPositionedElements();
      }
      const after = measureSession(session);
      send(port, {
        ok: true,
        sessionId: message.sessionId,
        type: "ready",
        pageUrl: location.href,
        pageTitle: document.title,
        documentHeight: after.documentHeight,
        documentWidth: after.documentWidth,
        viewportWidth: after.viewportWidth,
        viewportHeight: after.viewportHeight,
        scrollX: after.scrollX,
        scrollY: after.scrollY,
        screenViewportWidth: after.screenViewportWidth,
        screenViewportHeight: after.screenViewportHeight,
        captureRect: after.captureRect,
        captureTarget,
      });
    } catch (error) {
      restorePage(session);
      clearActiveSession(session);
      send(port, { ok: false, sessionId: message.sessionId, error: "start-failed", message: error instanceof Error ? error.message : t("ui_capture_setup_failed") });
    }
  }

  async function scrollSession(port, message) {
    const session = activeSession;
    if (!session || !isCurrentSession(session, port, message.sessionId)) {
      send(port, { ok: false, sessionId: message.sessionId, error: "stale-session", message: t("ui_the_capture_session_is_no_longer_active") });
      return;
    }
    session.lastMessageAt = Date.now();
    try {
      if (session.targetElement) {
        session.targetElement.scrollTo({ left: 0, top: message.requestedY, behavior: "auto" });
      } else if (session.captureTarget !== "visible") {
        window.scrollTo({ left: 0, top: message.requestedY, behavior: "auto" });
      }
      await waitForPaint();
      if (!isCurrentSession(session, port, message.sessionId)) {
        send(port, { ok: false, sessionId: message.sessionId, error: "stale-session", message: t("ui_the_capture_session_is_no_longer_active") });
        return;
      }
      applySectionVisibility(session, message.sectionIndex, message.isFinal);
      await waitForPaint();
      if (!isCurrentSession(session, port, message.sessionId)) {
        send(port, { ok: false, sessionId: message.sessionId, error: "stale-session", message: t("ui_the_capture_session_is_no_longer_active") });
        return;
      }
      const after = measureSession(session);
      send(port, {
        ok: true,
        sessionId: message.sessionId,
        type: "scrolled",
        frameRevision: session.frameRevision,
        actualX: after.scrollX,
        actualY: after.scrollY,
        maxScrollY: Math.max(0, after.documentHeight - after.viewportHeight),
        documentHeight: after.documentHeight,
        viewportWidth: after.viewportWidth,
        documentWidth: after.documentWidth,
        viewportHeight: after.viewportHeight,
        screenViewportWidth: after.screenViewportWidth,
        screenViewportHeight: after.screenViewportHeight,
        captureRect: after.captureRect,
        pageUrl: location.href,
      });
    } catch (error) {
      send(port, { ok: false, sessionId: message.sessionId, error: "scroll-failed", message: error instanceof Error ? error.message : t("ui_could_not_scroll_the_page") });
    }
  }

  function restoreSession(port, message) {
    const session = activeSession;
    if (!session || session.port !== port || session.sessionId !== message.sessionId) {
      send(port, { ok: true, sessionId: message.sessionId, type: "restored" });
      return;
    }
    session.lastMessageAt = Date.now();
    restorePage(session);
    clearActiveSession(session);
    send(port, { ok: true, sessionId: message.sessionId, type: "restored" });
  }

  function handleDisconnect(port) {
    if (activeSession?.port === port) {
      restorePage(activeSession);
      clearActiveSession(activeSession);
    }
  }

  function handlePort(port) {
    if (typeof port.name !== "string" || !port.name.startsWith(CAPTURE_PORT_PREFIX)) {
      return;
    }
    port.onMessage.addListener((message) => {
      if (!isValidMessage(message) || message.sessionId !== port.name.slice(CAPTURE_PORT_PREFIX.length)) {
        send(port, { ok: false, error: "invalid-message", message: t("ui_invalid_capture_message") });
        return;
      }
      if (message.type === "start") {
        void startSession(port, message);
      } else if (message.type === "scroll") {
        void scrollSession(port, message);
      } else if (message.type === "restore") {
        restoreSession(port, message);
      } else if (message.type === "ping") {
        const session = activeSession;
        if (!session || !isCurrentSession(session, port, message.sessionId)) {
          send(port, { ok: false, sessionId: message.sessionId, error: "stale-session", message: t("ui_the_capture_session_ended_capture_the_page_again") });
          return;
        }
        session.lastMessageAt = Date.now();
        try {
          const measurement = measureSession(session);
          send(port, { ok: true, sessionId: message.sessionId, type: "pong", ...measurement,
            actualX: measurement.scrollX, actualY: measurement.scrollY, pageUrl: location.href, frameRevision: session.frameRevision });
        } catch (error) {
          send(port, { ok: false, sessionId: message.sessionId, error: "measurement-failed", message: error.message });
        }
      }
    });
    port.onDisconnect.addListener(() => handleDisconnect(port));
  }

  api.runtime.onConnect.addListener(handlePort);
  setInterval(() => {
    if (activeSession && Date.now() - activeSession.lastMessageAt > WATCHDOG_TIMEOUT_MS) {
      restorePage(activeSession);
      clearActiveSession(activeSession);
    }
  }, 2_000);
})();
