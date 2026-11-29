// 渲染榜单解读 PPT:slides.html / slides-en.html → PDF + 逐页 PNG。
// 用法:node scripts/render-deck.js [snapshot]   (默认取 research/deck/ 下最新目录)
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const ROOT = path.resolve(__dirname, "..");
const snapshots = fs.readdirSync(path.join(ROOT, "research", "deck")).filter((d) => d.startsWith("20")).sort().reverse();
const snapshot = process.argv[2] || snapshots[0];
const DIR = path.join(ROOT, "research", "deck", snapshot);

(async () => {
  const browser = await chromium.launch();
  fs.mkdirSync(path.join(DIR, "pages"), { recursive: true });
  for (const [file, pdf] of [["slides.html", "AI咨询行动榜_第21期_榜单与判断.pdf"], ["slides-en.html", "AI_Consulting_Action_Index_Issue21_EN.pdf"]]) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.goto("file://" + path.join(DIR, file), { waitUntil: "networkidle" });
    await p.waitForTimeout(1500);
    const n = await p.locator(".slide").count();
    const tag = file.includes("-en") ? "en" : "cn";
    for (let i = 0; i < n; i++) {
      await p.locator(".slide").nth(i).screenshot({ path: path.join(DIR, "pages", `${String(i + 1).padStart(2, "0")}-${tag}.png`) });
    }
    await p.pdf({ path: path.join(DIR, pdf), width: "1280px", height: "720px", printBackground: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
    console.log(`${file}: ${n} 页 → ${pdf}(${Math.round(fs.statSync(path.join(DIR, pdf)).size / 1024)}KB) | JS 错误 ${errors.length}`);
    await p.close();
  }
  await browser.close();
})();
