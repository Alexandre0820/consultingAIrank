// 站点导航增强：双语 logo（Praxis Advisory / 浅觉深知）+ 手机端汉堡菜单。
// 以渐进增强方式注入，所有页面只需引入本脚本，无需挨个改 HTML。
// 语言跟随 URL 的 ?lang=en 与已有的语言按钮；点击语言按钮时两处同logo同步。
(function () {
  "use strict";

  function currentLang() {
    return new URLSearchParams(window.location.search).get("lang") === "en" ? "en" : "zh";
  }

  // 根据页面相对层级算出 static 根路径（公司页在 static/companies/ 下）。
  function assetsBase() {
    var path = window.location.pathname;
    return /\/companies\/[^/]*\.html?$/.test(path) || /\/companies\/$/.test(path) ? "../" : "./";
  }

  function enhance() {
    var nav = document.querySelector(".site-nav");
    if (!nav || nav.dataset.navEnhanced) return;
    nav.dataset.navEnhanced = "1";
    var brand = nav.querySelector(".site-nav__brand");
    var right = nav.querySelector(".site-nav__right");
    if (!brand || !right) return;
    var base = assetsBase();
    var lang = currentLang();

    // 1) 用双语 logo 替换文字品牌名
    var logoWrap = document.createElement("span");
    logoWrap.className = "site-nav__logo";
    var logoEn = document.createElement("img");
    logoEn.className = "site-nav__logo-img";
    logoEn.src = base + "assets/logo-en.png";
    logoEn.alt = "Praxis Advisory";
    logoEn.dataset.logo = "en";
    var logoCn = document.createElement("img");
    logoCn.className = "site-nav__logo-img";
    logoCn.src = base + "assets/logo-cn.png";
    logoCn.alt = "浅觉深知";
    logoCn.dataset.logo = "zh";
    logoWrap.appendChild(logoEn);
    logoWrap.appendChild(logoCn);
    // 保留品牌名的可访问文本，但视觉上隐藏
    brand.textContent = "";
    brand.setAttribute("aria-label", "Praxis Advisory / 浅觉深知 · AI咨询行动榜");
    brand.appendChild(logoWrap);
    brand.classList.add("site-nav__brand--logo");

    // 2) 汉堡按钮（仅手机端显示，由 CSS 控制）
    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "site-nav__toggle";
    toggle.setAttribute("aria-label", "打开导航菜单");
    toggle.setAttribute("aria-expanded", "false");
    toggle.innerHTML = '<span></span><span></span><span></span>';
    nav.insertBefore(toggle, right);

    toggle.addEventListener("click", function () {
      var open = right.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "关闭导航菜单" : "打开导航菜单");
    });
    // 点击链接后自动收起菜单
    right.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () {
        right.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });

    // 3) logo 语言切换：读 URL + 监听页面上的语言按钮
    function applyLogo(l) {
      nav.querySelectorAll(".site-nav__logo-img").forEach(function (img) {
        img.classList.toggle("is-current", img.dataset.logo === l);
      });
    }
    applyLogo(lang);
    document.addEventListener("nav:languagechange", function (e) {
      applyLogo(e.detail === "en" ? "en" : "zh");
    });
    // 兼容：订阅常见的语言按钮 id（各页 id 不一致）
    ["langEn", "dcLangEn", "histLangEn", "dimLangEn"].forEach(function (id) {
      var btn = document.getElementById(id);
      if (btn) btn.addEventListener("click", function () { setTimeout(function () { applyLogo("en"); }, 0); });
    });
    ["langZh", "dcLangZh", "histLangZh", "dimLangZh"].forEach(function (id) {
      var btn = document.getElementById(id);
      if (btn) btn.addEventListener("click", function () { setTimeout(function () { applyLogo("zh"); }, 0); });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", enhance);
  } else {
    enhance();
  }
})();
