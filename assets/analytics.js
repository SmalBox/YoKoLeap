/* Optional first-party, best-effort website metrics. Never reads desktop accounts or learning data. */
(() => {
  "use strict";
  if (window.__lingoleapAnalyticsLoaded) return;
  window.__lingoleapAnalyticsLoaded = true;
  const script = document.currentScript;
  const configUrl = new URL("analytics-config.json", script?.src || new URL("assets/analytics.js", document.baseURI));
  const SESSION_KEY = "ll-web-session-v1",
    OPT_OUT = "ll_web_analytics_off";
  let config,
    allowed = false,
    viewed = false,
    memorySession,
    preference,
    pending = [],
    timer,
    generation = 0;
  const controllers = new Set();
  const tag = (value) => (typeof value === "string" && /^[a-zA-Z0-9_.-]{1,64}$/.test(value) ? value : "");
  const parameters = new URLSearchParams(location.search);
  function optedOut() {
    if (typeof preference === "boolean") return preference;
    try {
      return localStorage.getItem(OPT_OUT) === "1";
    } catch {
      return false;
    }
  }
  function browserPrivacy() {
    return (
      navigator.globalPrivacyControl === true ||
      ["1", "yes"].includes(navigator.doNotTrack) ||
      window.doNotTrack === "1"
    );
  }
  function permitted() {
    return !!config?.enabled && !browserPrivacy() && !optedOut() && parameters.get("ll_stats") !== "off";
  }
  function privacyUi() {
    const status = document.querySelector("[data-analytics-status]"),
      button = document.querySelector("[data-analytics-toggle]");
    if (status)
      status.textContent = browserPrivacy()
        ? "浏览器已请求不追踪，本站停止发送统计。"
        : optedOut() || parameters.get("ll_stats") === "off"
          ? "当前已关闭本站访问统计。"
          : config?.enabled
            ? "基础访问统计已启用，不与软件账号关联。"
            : "本站访问统计尚未启用。";
    if (button) {
      button.textContent = optedOut() ? "恢复本站统计" : "关闭本站统计";
      button.disabled = browserPrivacy() || parameters.get("ll_stats") === "off";
    }
  }
  const source = (() => {
    let referrer = "";
    try {
      const host = new URL(document.referrer).hostname;
      if (host !== location.hostname) referrer = host.slice(0, 253);
    } catch {
      /* No referrer is normal. */
    }
    return {
      channel: tag(parameters.get("ll_channel")),
      campaign: tag(parameters.get("ll_campaign")),
      utmSource: tag(parameters.get("utm_source")),
      utmMedium: tag(parameters.get("utm_medium")),
      utmCampaign: tag(parameters.get("utm_campaign")),
      referrer,
    };
  })();
  function device() {
    const ua = navigator.userAgent || "";
    const os = /Android/i.test(ua)
      ? "android"
      : /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
        ? "ios"
        : /Windows/i.test(ua)
          ? "windows"
          : /Macintosh|Mac OS X/i.test(ua)
            ? "macos"
            : /Linux/i.test(ua)
              ? "linux"
              : ua
                ? "other"
                : "unknown";
    return {
      device:
        (os === "ios" && /iPad|Macintosh/i.test(ua)) || (os === "android" && !/Mobile/i.test(ua))
          ? "tablet"
          : ["ios", "android"].includes(os)
            ? "mobile"
            : ua
              ? "desktop"
              : "unknown",
      os,
      browser: /Edg\//i.test(ua)
        ? "edge"
        : /Firefox|FxiOS/i.test(ua)
          ? "firefox"
          : /Chrome|CriOS/i.test(ua)
            ? "chrome"
            : /Safari/i.test(ua)
              ? "safari"
              : ua
                ? "other"
                : "unknown",
    };
  }
  function session() {
    const now = Date.now();
    let value = memorySession;
    try {
      value = JSON.parse(sessionStorage.getItem(SESSION_KEY)) || value;
    } catch {
      /* Fall back to a document-local session. */
    }
    if (
      !value ||
      typeof value.id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.id) ||
      !Number.isFinite(value.last) ||
      now - value.last >= 1800000 ||
      value.last > now
    )
      value = { id: crypto.randomUUID(), last: now };
    value.last = now;
    memorySession = value;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
    } catch {
      /* Storage is optional. */
    }
    return value.id;
  }
  async function send(payload, retry, epoch) {
    if (!allowed || !permitted() || generation !== epoch) return;
    const controller = new AbortController();
    controllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(config.endpoint, {
        method: "POST",
        mode: "cors",
        credentials: "omit",
        keepalive: true,
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (response.status >= 500) throw new Error("metrics unavailable");
    } catch {
      if (retry && allowed && generation === epoch && document.visibilityState === "visible")
        setTimeout(() => {
          void send(payload, false, epoch);
        }, 1000);
    } finally {
      clearTimeout(timeout);
      controllers.delete(controller);
    }
  }
  function flush() {
    clearTimeout(timer);
    timer = undefined;
    if (!allowed || !permitted()) {
      pending = [];
      return;
    }
    const events = pending.splice(0, 8);
    if (!events.length) return;
    const first = events[0],
      group = events.filter((e) => e.session === first.session);
    pending.unshift(...events.filter((e) => e.session !== first.session));
    const payload = {
      version: 1,
      site: config.site,
      session: first.session,
      source,
      ...device(),
      events: group.map((e) => e.event),
    };
    if (new TextEncoder().encode(JSON.stringify(payload)).length <= 8192) void send(payload, true, generation);
    if (pending.length) timer = setTimeout(flush, 250);
  }
  function track(event, immediate = false) {
    if (!allowed || !permitted() || pending.length >= 32) return;
    try {
      pending.push({ session: session(), event: { id: crypto.randomUUID(), path: location.pathname, ...event } });
    } catch {
      return;
    }
    if (immediate) flush();
    else if (!timer) timer = setTimeout(flush, 180);
  }
  function pageView() {
    if (!viewed && allowed && document.visibilityState === "visible") {
      viewed = true;
      track({ name: "page_view", target: "none", provider: "none", link: "none", position: "page" }, true);
    }
  }
  document.addEventListener("click", (event) => {
    const toggle = event.target instanceof Element && event.target.closest("[data-analytics-toggle]");
    if (toggle) {
      const restoring = optedOut();
      preference = !restoring;
      try {
        if (restoring) localStorage.removeItem(OPT_OUT);
        else localStorage.setItem(OPT_OUT, "1");
      } catch {
        /* Keep the in-memory preference for this document. */
      }
      allowed = restoring && permitted();
      generation++;
      pending = [];
      clearTimeout(timer);
      for (const controller of controllers) controller.abort();
      if (!allowed) {
        memorySession = undefined;
        try {
          sessionStorage.removeItem(SESSION_KEY);
        } catch {
          /* Optional storage. */
        }
      }
      privacyUi();
      if (!allowed && !optedOut() && !restoring) {
        toggle.textContent = "恢复本站统计";
        const status = document.querySelector("[data-analytics-status]");
        if (status) status.textContent = "当前页面已关闭访问统计。";
      }
      pageView();
      return;
    }
    const link = event.target instanceof Element && event.target.closest("a[data-analytics-event]");
    if (!link || event.defaultPrevented || !allowed) return;
    try {
      const url = new URL(link.href),
        name = link.dataset.analyticsEvent,
        position = link.dataset.analyticsPosition || "download";
      if (name === "download_section_click") {
        if (url.origin === location.origin && url.hash === "#download")
          track({ name, target: "none", provider: "none", link: "section", position });
        return;
      }
      if (name === "feedback_click" && url.hostname === "github.com" && url.pathname === "/SmalBox/YoKoLeap/issues") {
        track({ name, target: "github_issues", provider: "github", link: "external", position }, true);
        return;
      }
      if (
        name === "app_download_click" &&
        link.dataset.analyticsTarget === "windows" &&
        url.protocol === "https:" &&
        url.hostname === "apps.microsoft.com" &&
        url.pathname === "/detail/9P44Q1TQNX5B"
      ) {
        track({ name, target: "windows", provider: "microsoft", link: "external", position }, true);
        return;
      }
      const provider =
        url.hostname === "github.com"
          ? "github"
          : url.hostname === "cnb.cool"
            ? "cnb"
            : url.hostname === "huggingface.co"
              ? "huggingface"
              : "";
      if (
        name === "app_download_click" &&
        ["github", "cnb"].includes(provider) &&
        (provider === "github"
          ? url.pathname.startsWith("/SmalBox/YoKoLeap/releases")
          : url.pathname.startsWith("/DipSugar/YoKoLeap/-/releases"))
      )
        track(
          {
            name,
            target: link.dataset.analyticsTarget,
            provider,
            link: /\.zip$/i.test(url.pathname) ? "asset" : "release",
            position,
          },
          true,
        );
      if (name === "model_download_click" && provider) {
        const target = /Hy-MT2-1\.8B-Q8_0\.gguf$/.test(url.pathname)
          ? "q8"
          : /Hy-MT2-1\.8B-Q6_K\.gguf$/.test(url.pathname)
            ? "q6"
            : "";
        if (target) track({ name, target, provider, link: "asset", position }, true);
      }
      if (
        name === "community_click" &&
        ["wechat", "xiaohongshu"].includes(link.dataset.analyticsTarget) &&
        url.protocol === "https:"
      )
        track({ name, target: link.dataset.analyticsTarget, provider: "official", link: "external", position }, true);
    } catch {
      /* Metrics must not change navigation or download behavior. */
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
    else pageView();
  });
  window.addEventListener("pagehide", flush);
  privacyUi();
  void Promise.resolve()
    .then(() =>
      fetch(configUrl, {
        credentials: "omit",
        cache: "no-store",
        signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(3000) : undefined,
      }),
    )
    .then((response) => (response.ok ? response.json() : null))
    .then((value) => {
      if (!value || typeof value.enabled !== "boolean" || !/^[a-z][a-z0-9_-]{0,63}$/.test(value.site)) return;
      const endpoint = new URL(value.endpoint),
        local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
      if (
        value.origin !== location.origin ||
        ![value.path, value.path + "index.html"].includes(location.pathname) ||
        endpoint.username ||
        endpoint.password ||
        endpoint.search ||
        endpoint.hash ||
        (endpoint.protocol !== "https:" &&
          !(local && endpoint.protocol === "http:" && endpoint.origin === location.origin))
      )
        return;
      config = value;
      allowed = permitted();
      privacyUi();
      pageView();
    })
    .catch(() => {
      /* Website metrics are optional. */
    });
})();
