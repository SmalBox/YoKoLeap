// Silent first-party previews. Only an explicit play request creates a remote player.
(() => {
  const section = document.querySelector("#watch");
  if (!section) return;
  const find = selector => section.querySelector(selector);
  const all = selector => [...section.querySelectorAll(selector)];
  const films = {
    clipboard: {
      title: "历史剪贴板",
      wide: { bilibili: "BV1rDUNzWE3G", youtube: "5f1lQNs95KI", preview: "clipboard-wide" },
      tall: { bilibili: "BV1E9UNzHEvX", youtube: "D0MkWjjghY0", preview: "clipboard-tall" },
    },
    tour: { title: "语可跃全览", wide: { bilibili: "BV17jk1z7Efi", youtube: "S-dk_Wj8c0E", preview: "tour" } },
  };
  const providers = { bilibili: "Bilibili", youtube: "YouTube" };
  const filmButtons = all("[data-film]");
  const order = filmButtons.map(button => button.dataset.film);
  const formatButtons = all("[data-format]");
  const providerButtons = all("[data-video-provider]");
  const root = document.documentElement;
  const host = find(".promo-player");
  const stage = find(".promo-stage");
  const poster = find(".promo-poster");
  const full = find(".promo-full");
  const toggle = find("[data-preview-toggle]");
  const progress = find(".promo-progress");
  const status = find("#video-status");
  const link = find("#video-platform-link");
  const reload = find("[data-video-reload]");
  const help = find("#video-help");
  const portrait = matchMedia(find("source").media);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const key = "yokoleap.video.provider";
  let saved;
  try { saved = localStorage.getItem(key); } catch { /* Storage can be blocked. */ }
  const valid = value => Object.prototype.hasOwnProperty.call(providers, value);
  let manual = valid(saved);
  let provider = manual ? saved : root.lang.toLowerCase().startsWith("zh") ? "bilibili" : "youtube";
  let film = location.hash === "#watch-clipboard" ? "clipboard" : order[0];
  let format = "auto";
  let orientation;
  let started = false;
  let inView = false;
  let paused = Boolean(navigator.connection?.saveData);
  let rotate = location.hash !== "#watch-clipboard";
  let loadTimer;
  let request = 0;
  const activeSlide = () => find('[data-slide="' + film + '"]');
  const activeVideo = () => activeSlide().querySelector("video");
  const version = () => films[film][orientation];
  const autoFormat = () => portrait.matches ? "tall" : "wide";
  const desired = () => film === "tour" ? "wide" : format === "auto" ? autoFormat() : format;
  const staticMode = () => reduced.matches || ["paused", "reduced"].includes(root.dataset.siteMotion);
  const canPreview = () => !started && !paused && !staticMode() && inView && !document.hidden;
  const setPressed = (buttons, name, current) => {
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset[name] === current));
  };

  function update() {
    section.dataset.provider = provider;
    section.dataset.film = film;
    section.dataset.orientation = orientation;
    section.dataset.videoStarted = String(started);
    const platform = providers[provider];
    const title = films[film].title;
    const direction = orientation === "tall" ? "竖屏" : "横屏";
    setPressed(providerButtons, "videoProvider", provider);
    setPressed(filmButtons, "film", film);
    setPressed(formatButtons, "format", format);
    find(".promo-formats").hidden = film === "tour";
    find(".promo-wide-only").hidden = film !== "tour";
    find('[data-format="auto"]').textContent = format === "auto" ? "自动 · " + direction : "自动";
    find(".promo-landscape-note").hidden = film !== "tour";
    full.querySelector("span").textContent = started ? "返回预览" : "播放完整版";
    full.querySelector("use").setAttribute("href", started ? "#i-arrow" : "#i-play");
    full.setAttribute("aria-label", started ? "关闭播放器，返回预览" : "播放" + title + "完整版");
    poster.hidden = started;
    poster.setAttribute("aria-label", "播放" + title + "完整版");
    reload.hidden = !started;
    const { bilibili, youtube } = version();
    link.href = provider === "bilibili" ? "https://www.bilibili.com/video/" + bilibili + "/"
      : "https://www.youtube.com/" + (orientation === "tall" ? "shorts/" : "watch?v=") + youtube;
    link.textContent = "在 " + platform + " 打开观看";
    help.hidden = !started;
    help.textContent = provider === "youtube"
      ? "若提示登录或人机验证，可直接在 YouTube 继续观看。登录状态可能无法同步到网页内播放器。"
      : "如果没有自动播放，请点画面中的播放键。仍无法播放时，可切换播放源或在 Bilibili 打开观看。";
    status.textContent = started ? title + " · " + direction + " · " + platform : title + " · " + direction;
  }

  function previewControls() {
    toggle.hidden = started || staticMode();
    toggle.title = paused ? "继续预览" : "暂停预览";
    toggle.querySelector("span").textContent = toggle.title;
    progress.hidden = started || staticMode() || !inView || activeVideo().hidden;
    toggle.querySelector("use").setAttribute("href", paused ? "#i-play" : "#i-pause");
    section.dataset.preview = canPreview() ? "playing" : "still";
  }

  function syncPreview() {
    const ticket = ++request;
    const video = activeVideo();
    for (const other of all("video")) if (other !== video || !canPreview()) other.pause();
    previewControls();
    if (!canPreview()) return;
    const src = "assets/preview-" + version().preview + ".mp4";
    if (video.getAttribute("src") !== src) {
      video.hidden = true;
      video.src = src;
    }
    if (video.ended) video.currentTime = 0;
    video.muted = true;
    video.play().then(() => {
      if (request !== ticket) return;
      video.hidden = false;
      progress.hidden = false;
    }).catch(() => {
      if (request !== ticket) return;
      video.hidden = true;
      paused = true;
      previewControls();
    });
  }

  // Keep an active iframe intact on resize, focus changes and returning from sign-in.
  function mount() {
    clearTimeout(loadTimer);
    host.querySelector("iframe")?.remove();
    const iframe = document.createElement("iframe");
    iframe.title = "YoKoLeap 语可跃 · " + films[film].title + " · " + providers[provider];
    const { youtube, bilibili } = version();
    const source = new URL(provider === "youtube"
      ? "https://www.youtube.com/embed/" + youtube + "?autoplay=1&playsinline=1&rel=0"
      : "https://player.bilibili.com/player.html?bvid=" + bilibili + "&autoplay=1&danmaku=0");
    if (provider === "youtube") source.searchParams.set("origin", location.origin);
    iframe.src = source.href;
    iframe.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";

    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    host.setAttribute("aria-busy", "true");
    status.textContent = "正在打开 " + providers[provider] + " 播放器…";
    iframe.addEventListener("load", () => {
      if (host.querySelector("iframe") !== iframe) return;
      clearTimeout(loadTimer);
      host.setAttribute("aria-busy", "false");
      update();
    });
    host.append(iframe);
    iframe.focus({ preventScroll: true });
    loadTimer = setTimeout(() => {
      host.setAttribute("aria-busy", "false");
      status.textContent = "播放器加载较慢，可切换播放源或前往平台观看。";
    }, 12000);
  }

  function display(direction = 0) {
    const next = desired();
    if (orientation !== next) {
      orientation = next;
      progress.value = 0;
      activeVideo().hidden = true;
    }
    const cover = find("picture source");
    cover.media = format === "auto" ? portrait.media : format === "wide" ? "not all" : "all";
    for (const slide of all("[data-slide]")) {
      const selected = slide === activeSlide();
      slide.hidden = !selected || started;
      if (selected && direction && !started && !staticMode()) {
        slide.animate([{ transform: "translateX(" + direction * 100 + "%)" }, { transform: "translateX(0)" }],
          { duration: 330, easing: "cubic-bezier(.2,.72,.2,1)" });
      }
    }
    update();
    syncPreview();
    if (started) mount();
  }

  function select(next, direction, automatic = false) {
    if (!automatic) rotate = false;
    if (film === next) return;
    const previous = activeVideo();
    previous.pause();
    if (previous.readyState) previous.currentTime = 0;
    film = next;
    progress.value = 0;
    display(direction);
  }
  function step(delta, automatic = false) {
    const index = (order.indexOf(film) + delta + order.length) % order.length;
    select(order[index], delta, automatic);
  }

  for (const video of all("video")) {
    video.hidden = true;
    video.addEventListener("timeupdate", () => {
      if (video === activeVideo() && video.duration) progress.value = video.currentTime / video.duration;
    });
    video.addEventListener("ended", () => {
      if (video !== activeVideo() || !canPreview()) return;
      if (rotate && (document.activeElement === toggle || !section.contains(document.activeElement))) step(1, true);
      else syncPreview();
    });
  }
  function changeMode() {
    started = !started;
    rotate = false;
    if (!started) {
      clearTimeout(loadTimer);
      host.querySelector("iframe")?.remove();
      host.setAttribute("aria-busy", "false");
    }
    display();
  }
  poster.addEventListener("click", changeMode);
  full.addEventListener("click", changeMode);
  reload.addEventListener("click", () => { if (started) mount(); });
  toggle.addEventListener("click", () => {
    paused = !paused;
    if (!paused) rotate = true;
    syncPreview();
  });
  for (const button of filmButtons) button.addEventListener("click", () =>
    select(button.dataset.film, order.indexOf(button.dataset.film) - order.indexOf(film)));
  for (const button of all("[data-step]")) button.addEventListener("click", () => step(Number(button.dataset.step)));
  for (const button of formatButtons) button.addEventListener("click", () => {
    rotate = false;
    format = button.dataset.format;
    if (orientation === desired()) update();
    else display();
  });
  for (const button of providerButtons) button.addEventListener("click", () => {
    const next = button.dataset.videoProvider;
    if (!valid(next)) return;
    manual = true;
    rotate = false;
    try { localStorage.setItem(key, next); } catch { /* This visit still uses the selected platform. */ }
    if (provider === next) return;
    provider = next;
    update();
    if (started) mount();
  });
  section.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    step(event.key === "ArrowLeft" ? -1 : 1);
    if (!started) find('[data-film][aria-pressed="true"]').focus({ preventScroll: true });
  });

  // The playlist remains swipeable when the cross-origin player owns its own gestures.
  for (const area of all("[data-swipe]")) {
    let down;
    let ignoreClick = false;
    area.addEventListener("pointerdown", event => {
      ignoreClick = false;
      if (!event.isPrimary || event.button !== 0) { down = null; return; }
      down = { x: event.clientX, y: event.clientY, id: event.pointerId };
    });
    area.addEventListener("pointercancel", () => { down = null; });
    area.addEventListener("pointerup", event => {
      if (event.pointerId !== down?.id) return;
      const dx = event.clientX - down.x;
      const dy = event.clientY - down.y;
      down = null;
      if (Math.abs(dx) < 38 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      ignoreClick = true;
      step(dx < 0 ? 1 : -1);
    });
    area.addEventListener("click", event => {
      if (ignoreClick && event.detail) {
        event.preventDefault();
        event.stopPropagation();
        ignoreClick = false;
      }
    }, true);
    let distance = 0;
    let last = 0;
    let switched = false;
    area.addEventListener("wheel", event => {
      if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY) * 1.5) return;
      event.preventDefault();
      if (event.timeStamp - last > 220) { distance = 0; switched = false; }
      last = event.timeStamp;
      distance += event.deltaX;
      if (!switched && Math.abs(distance) > 52) {
        switched = true;
        step(Math.sign(distance));
      }
    }, { passive: false });
  }

  const openClipboard = () => {
    if (location.hash === "#watch-clipboard") select("clipboard", 1);
  };
  window.addEventListener("hashchange", openClipboard);
  document.querySelector(".clip-video")?.addEventListener("click", () => select("clipboard", 1));
  portrait.addEventListener("change", () => {
    if (!started && orientation !== desired()) display();
  });
  document.addEventListener("visibilitychange", syncPreview);
  reduced.addEventListener("change", syncPreview);
  new MutationObserver(syncPreview).observe(root, { attributes: true, attributeFilter: ["data-site-motion"] });
  for (const el of all("[data-video-ui]")) el.hidden = false;
  display();
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= 0.32;
      syncPreview();
    }, { threshold: [0, 0.32] }).observe(stage);
  } else {
    inView = true;
    paused = true;
    syncPreview();
  }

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
