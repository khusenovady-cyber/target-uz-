(function () {
  "use strict";
  var C = window.SITE_CONFIG || {};
  document.documentElement.classList.remove("no-js");

  function valid(v) {
    return v && v !== "USERNAME";
  }

  /* ---------- Telegram va Instagram havolalari ---------- */
  var tgUrl = valid(C.telegramUsername) ? "https://t.me/" + C.telegramUsername : "#";
  var igUrl = valid(C.instagramUsername) ? "https://instagram.com/" + C.instagramUsername : "#";
  document.querySelectorAll("[data-tg]").forEach(function (a) {
    a.href = tgUrl;
    a.target = "_blank";
    a.rel = "noopener";
  });
  document.querySelectorAll("[data-ig]").forEach(function (a) {
    a.href = igUrl;
    a.target = "_blank";
    a.rel = "noopener";
  });

  /* ---------- Google Analytics 4 ---------- */
  var hasGa = !!C.ga4Id;
  if (hasGa) {
    var g = document.createElement("script");
    g.async = true;
    g.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(C.ga4Id);
    document.head.appendChild(g);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", C.ga4Id);
  }

  // phone_click
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-phone]");
    if (!a || !hasGa) return;
    window.gtag("event", "phone_click", { placement: a.getAttribute("data-phone") || "unknown" });
  });

  // telegram_click
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-tg]");
    if (!a || !hasGa) return;
    window.gtag("event", "telegram_click", { placement: a.getAttribute("data-tg") || "unknown" });
  });

  /* ---------- Lid formalari (chek-list va ariza) ---------- */
  Array.prototype.forEach.call(document.querySelectorAll("form[data-lead]"), function (form) {
    var type = form.getAttribute("data-lead");
    var msg = form.querySelector(".form-msg");
    var btn = form.querySelector("button[type=submit]");
    var el = function (n) { return form.elements.namedItem(n); };
    var phone = el("phone");
    phone.addEventListener("focus", function () {
      if (!phone.value) phone.value = "+998 ";
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.textContent = "";
      msg.classList.remove("err");
      var name = el("name").value.trim();
      var digits = phone.value.replace(/\D/g, "");
      var project = el("project") ? el("project").value.trim() : "";
      var budget = el("budget") ? el("budget").value.trim() : "";
      if (name.length < 2) return fail("Ismingizni yozing");
      if (digits.length < 9 || digits.length > 15) return fail("Telefon raqamni toʻgʻri yozing");
      if (el("project") && project.length < 2) return fail("Loyiha nomini yozing");
      if (el("budget") && !budget) return fail("Budjetni yozing");
      if (!el("agree").checked) return fail("Roziligingizni belgilang");

      var label = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Yuborilmoqda…";

      fetch((C.apiBase || "/api") + "/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: type,
          name: name,
          phone: phone.value.trim(),
          project: project,
          budget: budget,
          website: el("website").value, // honeypot
          utm: location.search.slice(0, 300)
        })
      })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function () {
          if (hasGa) window.gtag("event", "generate_lead", { lead_source: type });
          form.classList.add("sent");
          form.reset();
        })
        .catch(function () { fail("Yuborib boʻlmadi. Qayta urinib koʻring yoki Telegramʼga yozing."); })
        .finally(function () { btn.disabled = false; btn.textContent = label; });
    });

    function fail(t) {
      msg.textContent = t;
      msg.classList.add("err");
    }
  });

  /* ---------- Header va reveal animatsiya ---------- */
  var header = document.querySelector(".header");
  function onScroll() {
    if (header) header.classList.toggle("scrolled", window.scrollY > 8);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* Mobil pastki tugma: hero ekrandan chiqqanda ko'rinadi */
  var mbar = document.querySelector(".mbar"), hero = document.getElementById("top");
  if (mbar) {
    if (hero && "IntersectionObserver" in window) {
      new IntersectionObserver(function (en) {
        mbar.classList.toggle("show", !en[0].isIntersecting);
      }).observe(hero);
    } else {
      mbar.classList.add("show");
    }
  }

  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Tugmalar: iOS bosilish + to'lqin (ripple) effekti */
  if (!reduce) {
    document.addEventListener("pointerdown", function (e) {
      var b = e.target.closest && e.target.closest(".btn");
      if (!b) return;
      var r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2;
      var rip = document.createElement("span");
      rip.className = "rip";
      rip.style.width = rip.style.height = d + "px";
      rip.style.left = (e.clientX - r.left - d / 2) + "px";
      rip.style.top = (e.clientY - r.top - d / 2) + "px";
      b.appendChild(rip);
      setTimeout(function () { rip.remove(); }, 650);
    });
  }

  /* Ketma-ket paydo bo'lish (stagger) */
  document.querySelectorAll("[data-stagger]").forEach(function (g) {
    Array.prototype.forEach.call(g.children, function (c, i) {
      c.style.transitionDelay = (i * 90) + "ms";
    });
  });

  /* Scroll: progress chizig'i va hero parallax */
  var prog = document.createElement("span");
  prog.className = "progress";
  if (header) header.appendChild(prog);
  var heroEls = document.querySelectorAll(".hero .bigword, .hero .arch img");
  var ticking = false;
  function onFrame() {
    ticking = false;
    var y = window.scrollY, h = document.documentElement.scrollHeight - innerHeight;
    prog.style.transform = "scaleX(" + (h > 0 ? Math.min(y / h, 1) : 0) + ")";
    if (!reduce && y < innerHeight) {
      var k = y / innerHeight;
      heroEls.forEach(function (el, i) {
        if (y > 0) {
          el.style.transform = "translateY(" + (y * (i === 0 ? 0.35 : 0.08)) + "px)";
          if (i === 0) el.style.opacity = String(Math.max(1 - k * 1.5, 0));
        } else if (y === 0) {
          el.style.transform = "";
          el.style.opacity = "";
        }
      });
    }
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onFrame); }
  }, { passive: true });
  onFrame();

  var rvEls = document.querySelectorAll(".rv");
  if ("IntersectionObserver" in window && !reduce) {
    var rvObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("in");
          rvObs.unobserve(en.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    rvEls.forEach(function (el) { rvObs.observe(el); });
  } else {
    rvEls.forEach(function (el) { el.classList.add("in"); });
  }

  var y = document.getElementById("year");
  if (y) y.textContent = new Date().getFullYear();
})();
