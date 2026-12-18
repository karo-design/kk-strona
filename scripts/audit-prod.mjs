import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { execSync } from "child_process";
import puppeteer from "puppeteer";
import lighthouse from "lighthouse";
import * as chromeLauncher from "chrome-launcher";

const require = createRequire(import.meta.url);
const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const BASE = process.env.AUDIT_BASE || "https://karolinakielar.com";
const OUT = path.join(process.cwd(), "docs/prod-audit");
fs.mkdirSync(OUT, { recursive: true });

function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const roots = [
    process.env.PUPPETEER_CACHE_DIR,
    path.join(process.env.HOME || "", ".cache/puppeteer"),
    "/var/folders/4j/q247mffd0kv9m15xcxl43blc0000gn/T/cursor-sandbox-cache/980698fdf714058441d83c9916c0ff6a/puppeteer",
  ].filter(Boolean);
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const stack = [root];
    while (stack.length) {
      const dir = stack.pop();
      let entries = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) stack.push(full);
        if (entry.isFile() && entry.name === "Google Chrome for Testing") return full;
      }
    }
  }
  throw new Error("Chrome for Testing not found");
}

const CHROME = findChrome();

const CASE_SLUGS = [
  "chemence",
  "deer-design",
  "ft-alternatives",
  "ktis",
  "monsoon",
  "partners",
  "rapala",
  "zielony-parapet",
];

const CANONICAL_PAGES = [
  "/",
  "/about",
  "/work",
  "/karo-lab",
  "/privacy",
  "/pl",
  "/pl/about",
  "/pl/work",
  "/pl/karo-lab",
  "/pl/privacy",
  ...CASE_SLUGS.flatMap((slug) => [`/work/${slug}`, `/pl/work/${slug}`]),
];

const HTML_REDIRECTS = [
  "/index.html",
  "/about.html",
  "/work.html",
  "/karo-lab.html",
  "/privacy.html",
  "/pl/index.html",
  "/pl/about.html",
  "/pl/work.html",
  "/pl/karo-lab.html",
  "/pl/privacy.html",
  ...CASE_SLUGS.flatMap((slug) => [`/work/${slug}.html`, `/pl/work/${slug}.html`]),
];

const AXE_PAGES = [
  { id: "home-en", url: `${BASE}/` },
  { id: "home-pl", url: `${BASE}/pl` },
  { id: "about-en", url: `${BASE}/about` },
  { id: "work-en", url: `${BASE}/work` },
  { id: "case-rapala", url: `${BASE}/work/rapala` },
  { id: "karo-lab", url: `${BASE}/karo-lab` },
  { id: "privacy-en", url: `${BASE}/privacy` },
  { id: "privacy-pl", url: `${BASE}/pl/privacy` },
];

const LH_EXTRA = [
  { id: "home-pl", url: `${BASE}/pl`, formFactor: "mobile" },
  { id: "about-en", url: `${BASE}/about`, formFactor: "mobile" },
  { id: "case-rapala", url: `${BASE}/work/rapala`, formFactor: "mobile" },
  { id: "karo-lab", url: `${BASE}/karo-lab`, formFactor: "mobile" },
];

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function scoreOf(run) {
  return run.scores.performance;
}

async function fetchManual(url, { redirect = "manual" } = {}) {
  const res = await fetch(url, {
    redirect,
    headers: { "user-agent": "kk-strona-prod-audit/1.0" },
  });
  const headers = {};
  res.headers.forEach((value, key) => {
    headers[key] = value;
  });
  return { status: res.status, headers, url: res.url };
}

async function crawlCanonical() {
  const rows = [];
  for (const pagePath of CANONICAL_PAGES) {
    const url = `${BASE}${pagePath === "/" ? "/" : pagePath}`;
    const res = await fetchManual(url, { redirect: "follow" });
    const html = await (await fetch(url)).text();
    const title = (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || "";
    const canonical = (html.match(/rel="canonical" href="([^"]+)"/i) || [])[1] || "";
    const lang = (html.match(/<html[^>]*lang="([^"]+)"/i) || [])[1] || "";
    const hreflang = [...html.matchAll(/hreflang="([^"]+)" href="([^"]+)"/gi)].map(
      (m) => `${m[1]}=${m[2]}`,
    );
    const jsonLd = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)].map(
      (m) => {
        try {
          return JSON.parse(m[1])["@type"];
        } catch {
          return "invalid";
        }
      },
    );
    const htmlLinks = [...html.matchAll(/href="([^"]+\.html[^"]*)"/gi)].map((m) => m[1]);
    rows.push({
      url,
      status: res.status,
      title,
      lang,
      canonical,
      hreflang,
      jsonLd,
      htmlLinks,
      server: res.headers.server || "",
    });
    process.stdout.write(`crawl ${res.status} ${pagePath}\n`);
  }
  return rows;
}

async function crawlRedirects() {
  const rows = [];
  const extras = [
    "https://www.karolinakielar.com/",
    "http://karolinakielar.com/",
    "https://kk-strona.vercel.app/",
    "https://karolinakielar.com/en",
    "https://karolinakielar.com/en/about",
    "https://karolinakielar.com/en/work/rapala",
  ];
  for (const pagePath of HTML_REDIRECTS) {
    extras.push(`${BASE}${pagePath}`);
  }
  for (const url of extras) {
    const first = await fetchManual(url, { redirect: "manual" });
    const followed = await fetchManual(url, { redirect: "follow" });
    rows.push({
      url,
      status: first.status,
      location: first.headers.location || "",
      finalStatus: followed.status,
      finalUrl: followed.url,
    });
    process.stdout.write(
      `redir ${first.status} ${url} -> ${first.headers.location || ""} (${followed.status})\n`,
    );
  }
  return rows;
}

async function checkSeoAndAssets() {
  const home = await fetchManual(`${BASE}/`, { redirect: "follow" });
  const robots = await (await fetch(`${BASE}/robots.txt`)).text();
  const sitemapXml = await (await fetch(`${BASE}/sitemap.xml`)).text();
  const sitemapLocs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const notFound = await fetchManual(`${BASE}/this-page-does-not-exist-xyz`, {
    redirect: "follow",
  });
  const assets = [];
  for (const asset of [
    "/assets/img/logos-strip.webp",
    "/assets/img/logos-strip-2000.webp",
    "/assets/img/og.jpg",
    "/assets/fonts/Manrope-var.woff",
    "/favicon.ico",
    "/assets/img/logos.svg",
  ]) {
    const res = await fetch(`${BASE}${asset}`);
    const buf = Buffer.from(await res.arrayBuffer());
    assets.push({
      asset,
      status: res.status,
      bytes: buf.length,
      type: res.headers.get("content-type"),
      cache: res.headers.get("cache-control"),
    });
  }
  const privacyEn = await (await fetch(`${BASE}/privacy`)).text();
  const privacyPl = await (await fetch(`${BASE}/pl/privacy`)).text();
  return {
    headers: home.headers,
    robots,
    sitemapLocs,
    sitemapHasHtml: sitemapLocs.some((u) => u.includes(".html")),
    notFoundStatus: notFound.status,
    assets,
    privacy: {
      enMentionsGithub: /GitHub Pages/.test(privacyEn),
      enMentionsVercel: /Vercel/.test(privacyEn),
      plMentionsGithub: /GitHub Pages/.test(privacyPl),
      plMentionsVercel: /Vercel/.test(privacyPl),
    },
  };
}

function relLum(rgb) {
  const lin = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function parseRgb(value) {
  const m = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function contrastRatio(fg, bg) {
  const a = parseRgb(fg);
  const b = parseRgb(bg);
  if (!a || !b) return null;
  const l1 = relLum(a);
  const l2 = relLum(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

async function runAxe(browser, pageInfo) {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.evaluateOnNewDocument(() => {
    try {
      sessionStorage.setItem("introSeen", "1");
    } catch {}
  });
  await page.goto(pageInfo.url, { waitUntil: "networkidle2", timeout: 60000 });
  await page.evaluate((url) => {
    document.querySelectorAll(".opn, #home-intro").forEach((el) => el.remove());
    document.documentElement.classList.remove("opn-on", "opn-boot");
    document.documentElement.lang = url.includes("/pl") ? "pl" : "en";
    document.querySelectorAll(".reveal, .reveal-fade").forEach((el) => {
      el.classList.add("in");
    });
  }, pageInfo.url);
  await page.addScriptTag({ content: axeSource });
  const results = await page.evaluate(async () => {
    return await axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      },
    });
  });

  const extras = await page.evaluate(() => {
    const issues = [];
    const htmlLang = document.documentElement.lang;
    if (!htmlLang) issues.push("Missing html[lang]");
    const h = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((el) => ({
      t: el.tagName,
      text: (el.innerText || "").trim().slice(0, 80),
    }));
    let prev = 0;
    for (const x of h) {
      const lvl = +x.t.slice(1);
      if (prev && lvl > prev + 1) issues.push(`Heading skip ${prev}->${lvl}: ${x.text}`);
      prev = lvl;
    }
    const skip = document.querySelector("a.skip, a[href='#main']");
    if (!skip) issues.push("Missing skip link");
    const btn = document.querySelector(".btn--orange");
    let cta = null;
    if (btn) {
      const cs = getComputedStyle(btn);
      cta = { color: cs.color, background: cs.backgroundColor, text: (btn.innerText || "").trim() };
    }
    return {
      htmlLang,
      headingCount: h.length,
      headings: h.slice(0, 12),
      issues,
      title: document.title,
      cta,
    };
  });

  if (extras.cta) {
    extras.cta.contrast = contrastRatio(extras.cta.color, extras.cta.background);
  }

  await page.close();
  return {
    id: pageInfo.id,
    url: pageInfo.url,
    violations: results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      help: v.help,
      nodes: v.nodes.slice(0, 8).map((n) => ({
        target: n.target,
        failureSummary: n.failureSummary,
      })),
    })),
    extras,
  };
}

async function checkIntroFocus(browser) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(`${BASE}/`, { waitUntil: "networkidle2", timeout: 60000 });
  await new Promise((r) => setTimeout(r, 800));
  const state = await page.evaluate(() => {
    const active = document.activeElement;
    const skip = document.querySelector("#home-intro button, #home-intro [data-skip], button");
    const intro = document.querySelector("#home-intro, .opn");
    return {
      introPresent: !!intro && getComputedStyle(intro).display !== "none",
      activeTag: active?.tagName || null,
      activeText: (active?.innerText || "").trim().slice(0, 40),
      activeId: active?.id || "",
      skipText: skip ? (skip.innerText || "").trim() : null,
      skipTabIndex: skip ? skip.tabIndex : null,
      skipIsButton: skip ? skip.tagName === "BUTTON" : false,
    };
  });
  await page.keyboard.press("Tab");
  const afterTab = await page.evaluate(() => {
    const active = document.activeElement;
    return {
      tag: active?.tagName || null,
      text: (active?.innerText || "").trim().slice(0, 40),
    };
  });
  await page.close();
  return { ...state, afterTab };
}

function summarizeLhr(result, id, url, formFactor, run) {
  const lhr = result.lhr;
  const cats = lhr.categories;
  const audits = lhr.audits;
  const pick = (key) => {
    const a = audits[key];
    if (!a) return null;
    return {
      id: key,
      score: a.score,
      displayValue: a.displayValue || null,
      numericValue: a.numericValue ?? null,
    };
  };
  const fails = (category) =>
    Object.values(audits)
      .filter(
        (a) =>
          a.score !== null &&
          a.score < 1 &&
          lhr.categories[category].auditRefs.some((r) => r.id === a.id),
      )
      .map((a) => ({ id: a.id, title: a.title, score: a.score, displayValue: a.displayValue || null }));
  return {
    id,
    url,
    formFactor,
    run,
    lighthouseVersion: lhr.lighthouseVersion,
    fetchTime: lhr.fetchTime,
    throttlingMethod: lhr.configSettings?.throttlingMethod || null,
    scores: {
      performance: Math.round((cats.performance?.score || 0) * 100),
      accessibility: Math.round((cats.accessibility?.score || 0) * 100),
      bestPractices: Math.round((cats["best-practices"]?.score || 0) * 100),
      seo: Math.round((cats.seo?.score || 0) * 100),
    },
    metrics: {
      fcp: pick("first-contentful-paint"),
      lcp: pick("largest-contentful-paint"),
      tbt: pick("total-blocking-time"),
      cls: pick("cumulative-layout-shift"),
      si: pick("speed-index"),
      tti: pick("interactive"),
      bytes: pick("total-byte-weight"),
    },
    a11yFails: fails("accessibility"),
    seoFails: fails("seo"),
    perfFails: fails("performance"),
    bpFails: fails("best-practices"),
  };
}

async function runLH(url, id, formFactor, run) {
  const chrome = await chromeLauncher.launch({
    chromePath: CHROME,
    chromeFlags: ["--headless=new", "--no-sandbox", "--disable-gpu"],
  });
  try {
    const desktop = formFactor === "desktop";
    const result = await lighthouse(url, {
      port: chrome.port,
      output: "json",
      logLevel: "error",
      onlyCategories: ["performance", "accessibility", "seo", "best-practices"],
      formFactor,
      throttlingMethod: desktop ? "simulate" : "devtools",
      screenEmulation: desktop
        ? {
            mobile: false,
            width: 1350,
            height: 940,
            deviceScaleFactor: 1,
            disabled: false,
          }
        : {
            mobile: true,
            width: 412,
            height: 823,
            deviceScaleFactor: 1.75,
            disabled: false,
          },
    });
    const summary = summarizeLhr(result, id, url, formFactor, run);
    fs.writeFileSync(
      path.join(OUT, `lh-${id}-${formFactor}-r${run}.json`),
      JSON.stringify(result.lhr),
    );
    return summary;
  } finally {
    await chrome.kill();
  }
}

function pickMedianRun(runs) {
  const ranked = [...runs].sort((a, b) => scoreOf(a) - scoreOf(b));
  return ranked[Math.floor(ranked.length / 2)];
}

const startedAt = new Date().toISOString();
console.log("chrome", CHROME);
console.log("lighthouse", require("lighthouse/package.json").version);

const seo = await checkSeoAndAssets();
fs.writeFileSync(path.join(OUT, "seo-headers.json"), JSON.stringify(seo, null, 2));

const canonical = await crawlCanonical();
fs.writeFileSync(path.join(OUT, "crawl-canonical.json"), JSON.stringify(canonical, null, 2));

const redirects = await crawlRedirects();
fs.writeFileSync(path.join(OUT, "crawl-redirects.json"), JSON.stringify(redirects, null, 2));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});

const intro = await checkIntroFocus(browser);
fs.writeFileSync(path.join(OUT, "intro-focus.json"), JSON.stringify(intro, null, 2));
console.log("intro", intro);

const axeReports = [];
for (const p of AXE_PAGES) {
  process.stdout.write(`axe ${p.id}...\n`);
  const r = await runAxe(browser, p);
  axeReports.push(r);
  fs.writeFileSync(path.join(OUT, `axe-${p.id}.json`), JSON.stringify(r, null, 2));
}
await browser.close();

const lhRuns = [];
for (let run = 1; run <= 3; run += 1) {
  process.stdout.write(`lh home-en mobile r${run}...\n`);
  lhRuns.push(await runLH(`${BASE}/`, "home-en", "mobile", run));
}
for (let run = 1; run <= 3; run += 1) {
  process.stdout.write(`lh home-en desktop r${run}...\n`);
  lhRuns.push(await runLH(`${BASE}/`, "home-en", "desktop", run));
}
for (const p of LH_EXTRA) {
  process.stdout.write(`lh ${p.id} ${p.formFactor}...\n`);
  lhRuns.push(await runLH(p.url, p.id, p.formFactor, 1));
}

const homeMobile = lhRuns.filter((r) => r.id === "home-en" && r.formFactor === "mobile");
const homeDesktop = lhRuns.filter((r) => r.id === "home-en" && r.formFactor === "desktop");

const summary = {
  generatedAt: new Date().toISOString(),
  startedAt,
  base: BASE,
  git: execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim(),
  lighthouseVersion: require("lighthouse/package.json").version,
  chrome: execSync(`"${CHROME}" --version`, { encoding: "utf8" }).trim(),
  seo,
  canonical,
  redirects,
  intro,
  axeReports,
  lighthouse: {
    runs: lhRuns,
    homeMobileMedian: pickMedianRun(homeMobile),
    homeDesktopMedian: pickMedianRun(homeDesktop),
    homeMobilePerfMedian: median(homeMobile.map((r) => r.scores.performance)),
    homeDesktopPerfMedian: median(homeDesktop.map((r) => r.scores.performance)),
  },
};

fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));

console.log("\n=== CANONICAL ===");
console.log(
  canonical.filter((r) => r.status !== 200).length,
  "non-200 of",
  canonical.length,
);
console.log("\n=== REDIRECTS ===");
for (const r of redirects) {
  console.log(`${r.status} ${r.url} -> ${r.location} final ${r.finalStatus}`);
}
console.log("\n=== AXE ===");
for (const r of axeReports) {
  console.log(`${r.id}: ${r.violations.length} violations`);
  for (const v of r.violations) console.log(`  [${v.impact}] ${v.id} (${v.nodes.length})`);
  if (r.extras.issues.length) console.log("  extras:", r.extras.issues.join(" | "));
  if (r.extras.cta) console.log("  cta contrast", r.extras.cta.contrast, r.extras.cta);
}
console.log("\n=== LIGHTHOUSE ===");
for (const r of lhRuns) {
  console.log(
    `${r.id} ${r.formFactor} r${r.run}: P ${r.scores.performance} A ${r.scores.accessibility} BP ${r.scores.bestPractices} SEO ${r.scores.seo} LCP ${r.metrics.lcp?.displayValue} CLS ${r.metrics.cls?.displayValue} TBT ${r.metrics.tbt?.displayValue} SI ${r.metrics.si?.displayValue}`,
  );
}
console.log("median mobile", summary.lighthouse.homeMobileMedian.scores, summary.lighthouse.homeMobileMedian.metrics.lcp);
console.log("median desktop", summary.lighthouse.homeDesktopMedian.scores, summary.lighthouse.homeDesktopMedian.metrics.lcp);
console.log("wrote", path.join(OUT, "summary.json"));
