/* Click-to-load official players. Manual choice always wins over a delayed IP recommendation. */
(() => {
  const section = document.querySelector("#watch");
  if (!section) return;
  const providers = {
    bilibili: { label: "Bilibili", page: "https://www.bilibili.com/video/BV17jk1z7Efi/", embed: "https://player.bilibili.com/player.html?bvid=BV17jk1z7Efi&autoplay=1&danmaku=0" },
    youtube: { label: "YouTube", page: "https://www.youtube.com/watch?v=S-dk_Wj8c0E", embed: "https://www.youtube.com/embed/S-dk_Wj8c0E?autoplay=1&playsinline=1&rel=0" },
  };
  const key = "yokoleap.video.provider";
  let saved;
  try { saved = localStorage.getItem(key); } catch { /* Storage can be blocked. */ }
  const valid = value => Object.prototype.hasOwnProperty.call(providers, value);
  let manual = valid(saved);
  let provider = manual ? saved : document.documentElement.lang.toLowerCase().startsWith("zh") ? "bilibili" : "youtube";
  let started = false;
  let loadTimer;
  const host = section.querySelector(".promo-player");
  const poster = section.querySelector(".promo-poster");
  const status = section.querySelector("#video-status");
  const link = section.querySelector("#video-platform-link");
  const reload = section.querySelector("[data-video-reload]");
  const help = section.querySelector("#video-help");
  const buttons = [...section.querySelectorAll("[data-video-provider]")];
  const update = () => {
    section.dataset.provider = provider;
    section.dataset.videoStarted = String(started);
    reload.hidden = !started;
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.videoProvider === provider));
    link.href = providers[provider].page;
    link.textContent = `在 ${providers[provider].label} 打开观看`;
    help.textContent = provider === "youtube"
      ? "若提示登录或人机验证，可直接在 YouTube 继续观看；登录状态可能无法同步到网页内播放器。"
      : "播放遇到问题？可重新加载、切换播放源，或在 Bilibili 打开观看。";
    status.textContent = started ? `当前播放器：${providers[provider].label}` : `点击封面观看 · ${providers[provider].label}`;
  };
  const mount = () => {
    clearTimeout(loadTimer);
    host.querySelector("iframe")?.remove();
    const iframe = document.createElement("iframe");
    iframe.title = `YoKoLeap 语可跃宣传片 · ${providers[provider].label}`;
    const source = new URL(providers[provider].embed);
    if (provider === "youtube") source.searchParams.set("origin", location.origin);
    iframe.src = source.href;
    iframe.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    host.setAttribute("aria-busy", "true");
    status.textContent = `正在打开 ${providers[provider].label} 播放器…`;
    iframe.addEventListener("load", () => {
      if (host.querySelector("iframe") !== iframe) return;
      clearTimeout(loadTimer);
      host.setAttribute("aria-busy", "false");
      // A cross-origin load event is not proof that media playback succeeded.
      update();
    });
    host.append(iframe);
    poster.hidden = true;
    iframe.focus();
    loadTimer = setTimeout(() => {
      host.setAttribute("aria-busy", "false");
      status.textContent = "播放器加载较慢，可切换播放源或前往平台观看。";
    }, 12000);
  };
  poster.hidden = false;
  poster.addEventListener("click", () => {
    started = true;
    update();
    mount();
  });
  // A third-party sign-in popup has no callback we can trust. Retry only on
  // an explicit click; returning to this tab must not interrupt a playing video.
  reload.addEventListener("click", () => { if (started) mount(); });
  for (const button of buttons) button.addEventListener("click", () => {
    const next = button.dataset.videoProvider;
    if (!valid(next)) return;
    manual = true;
    try { localStorage.setItem(key, next); } catch { /* Choice still applies to this visit. */ }
    if (provider === next) return;
    provider = next;
    update();
    if (started) mount();
  });
  update();
  if (!manual) void (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch("https://yokoleap.aibox.nl/api/v1/public/video-preference", { signal: controller.signal, credentials: "omit", cache: "no-store", referrerPolicy: "strict-origin-when-cross-origin" });
      if (!response.ok) return;
      const value = await response.json();
      if (value.version !== 1 || !valid(value.provider) || manual || started) return;
      provider = value.provider;
      update();
    } catch { /* The video and download links remain usable without the account service. */ }
    finally { clearTimeout(timer); }
  })();
})();
