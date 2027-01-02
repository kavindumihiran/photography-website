// Loaded in <head> so it is ready before the first paint. Every page works without it.
(() => {
  const root = document.documentElement;
  root.classList.add("js");

  const slugOf = (url) => (url && new URL(url).pathname.match(/\/photo\/([^/]+)\/$/)?.[1]) || null;
  const here = () => slugOf(location.href);

  // ---- The tile grows into the photo, and shrinks back ----

  // The element that should move when travelling between this page and `url`.
  // Photo to photo returns nothing: those simply cross-fade.
  function traveller(url) {
    const there = slugOf(url);
    if (here()) {
      const holder = document.querySelector(".holder");
      return there || holder?.classList.contains("turned") ? null : holder;
    }
    const tile = there && document.querySelector(`[data-photo="${there}"] img`);
    if (!tile) return null;
    const box = tile.getBoundingClientRect();
    return box.bottom > 0 && box.top < innerHeight ? tile : null;
  }

  function nameDuring(transition, url) {
    const el = transition && traveller(url);
    if (!el) return;
    el.style.viewTransitionName = "photo";
    const done = () => { el.style.viewTransitionName = ""; };
    transition.finished.then(done, done);
  }

  // A browser may drop a transition (a hidden tab, a fast second click); the page still opens
  for (const kind of ["pageswap", "pagereveal"]) addEventListener(kind, (e) => e.viewTransition?.ready.catch(() => {}));

  // ---- Through the lens ----

  // Between the front page and the gallery, the page is seen through an opening
  // with nine sides, like the aperture it came out of. camera.js does the rest.
  const front = new URL("../", document.currentScript.src).href;
  const pageOf = (url) => (url || "").split(/[?#]/)[0].replace(front, "/");
  const wide = () => matchMedia("((min-width: 44rem) or (orientation: landscape))").matches;
  function opening(radius, turn) {
    const middle = innerHeight * 0.48;
    return `polygon(${Array.from({ length: 9 }, (_, i) => {
      const a = turn + (i * 2 * Math.PI) / 9;
      return `${innerWidth / 2 + radius * Math.cos(a)}px ${middle + radius * Math.sin(a)}px`;
    })})`;
  }
  function through(transition, from, to) {
    const key = `${pageOf(from)}>${pageOf(to)}`;
    const way = { "/>/gallery/": "in", "/gallery/>/": "out", "/>/about/": "screen", "/about/>/": "screen" }[key];
    if (!transition || !way) return;
    root.dataset.way = way;
    const done = () => { delete root.dataset.way; };
    transition.finished.then(done, done);
    if (way === "screen") return;
    // Starts as the narrowest aperture, five times enlarged, exactly over its blades
    const unit = wide() ? Math.min(innerWidth * 0.23, innerHeight * 0.32) : Math.min(innerWidth * 0.45, innerHeight * 0.195);
    const steps = [opening(unit * 0.71, -0.03), opening(Math.hypot(innerWidth, innerHeight), 0.8)];
    transition.ready.then(() => root.animate(
      { clipPath: way === "in" ? steps : steps.reverse() },
      { duration: way === "in" ? 900 : 650, easing: way === "in" ? "cubic-bezier(0.6, 0, 0.3, 1)" : "cubic-bezier(0.3, 0, 0.3, 1)",
        fill: "both", pseudoElement: `::view-transition-${way === "in" ? "new" : "old"}(root)` }), () => {});
  }
  addEventListener("pagereveal", (e) => through(e.viewTransition, window.navigation?.activation?.from?.url, location.href));

  addEventListener("pageswap", (e) => nameDuring(e.viewTransition, e.activation?.entry?.url));
  addEventListener("pagereveal", (e) => nameDuring(e.viewTransition, window.navigation?.activation?.from?.url));

  document.addEventListener("DOMContentLoaded", () => {
    if (!here()) return;

    const holder = document.querySelector(".holder");
    const front = holder.querySelector(".front");
    const back = holder.querySelector(".back");
    const button = document.querySelector(".turn");
    const close = document.querySelector(".close");

    // ---- Turning the print over ----

    function turn(over) {
      holder.classList.toggle("turned", over);
      back.inert = !over;
      front.inert = over;
      button.textContent = over ? "Turn back" : "Turn over";
    }
    if (back) {
      turn(location.hash === "#words"); // a paper slip opens the photo turned over
      back.setAttribute("aria-live", "polite");
      holder.classList.add("can-turn");
      const toggle = () => turn(!holder.classList.contains("turned"));
      button.addEventListener("click", toggle);
      holder.addEventListener("click", () => {
        if (getSelection().isCollapsed) toggle(); // selecting the words is not a turn
      });
    }

    // ---- Moving around ----

    // Stepping between photos replaces the history entry, so Back (and Close)
    // always returns to the feed exactly where it was left.
    const step = (rel) => {
      const link = document.querySelector(`.label [rel="${rel}"]`);
      if (link) location.replace(link.href);
    };
    const leave = () => {
      if (sessionStorage.getItem("from-feed") && history.length > 1) history.back();
      else location.href = close.href;
    };
    const plain = (e) => !(e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

    for (const link of document.querySelectorAll(".label nav a")) {
      link.addEventListener("click", (e) => {
        if (plain(e)) { e.preventDefault(); step(link.rel); }
      });
    }
    close.addEventListener("click", (e) => {
      if (plain(e)) { e.preventDefault(); leave(); }
    });
    addEventListener("keydown", (e) => {
      if (!plain(e)) return;
      if (e.key === "ArrowLeft") step("prev");
      else if (e.key === "ArrowRight") step("next");
      else if (e.key === "Escape") leave();
    });

    let start = null;
    addEventListener("touchstart", (e) => {
      const zoomed = (window.visualViewport?.scale ?? 1) > 1.05;
      start = e.touches.length === 1 && !zoomed ? e.touches[0] : null;
    }, { passive: true });
    addEventListener("touchend", (e) => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.clientX;
      const dy = e.changedTouches[0].clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? "next" : "prev");
    }, { passive: true });
  });

  // Remember that the photo was opened from a feed in this tab.
  addEventListener("click", (e) => {
    if (e.target.closest?.(".wall a")) sessionStorage.setItem("from-feed", "1");
  });
  addEventListener("pageshow", () => {
    if (!here()) sessionStorage.removeItem("from-feed");
  });
})();
