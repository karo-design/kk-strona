# Audyt legacy — karolinakielar.com

Baseline produkcyjnej strony **static HTML na GitHub Pages**, zmierzony **2 grudnia 2026**.
Używać jako punkt odniesienia przy porównaniu z nową wersją Next.js na produkcji.

Oryginał PDF: [legacy-audit/Audyt-karolinakielar.com.pdf](./legacy-audit/Audyt-karolinakielar.com.pdf)

Surowe raporty:

| Plik | Co to |
|------|--------|
| [legacy-audit/lh-summary.json](./legacy-audit/lh-summary.json) | skrót Lighthouse mobile (home) |
| [legacy-audit/lh-mobile.json](./legacy-audit/lh-mobile.json) | pełny Lighthouse 12.4.0, mobile, home |
| [legacy-audit/lh-desktop.json](./legacy-audit/lh-desktop.json) | pełny Lighthouse 12.4.0, desktop, home |
| [legacy-audit/link-crawl.txt](./legacy-audit/link-crawl.txt) | crawl 46 URL-i, wszystkie 200 |

PageSpeed Insights API wtedy nie zadziałało (quota 429) — jedyny twardy baseline to Lighthouse z tych plików.

## Stan hostingu (wtedy)

- Hosting: GitHub Pages
- DNS: Netlify
- Domena: `karolinakielar.com`
- Stack: static HTML/CSS/JS, EN + PL

## Lighthouse — home `https://karolinakielar.com/`

Pomiary: 2.12.2026, Lighthouse 12.4.0.

| Metryka | Mobile | Desktop |
|---------|--------|---------|
| Performance | **78** | **81** |
| Accessibility | 94 | 94 |
| Best Practices | 100 | 100 |
| SEO | 100 | 100 |
| FCP | 1.8 s | 1.2 s |
| LCP | **4.0 s** | 2.9 s |
| TBT | 30 ms | 0 ms |
| CLS | 0 | 0 |
| Speed Index | 8.6 s | 1.3 s |
| TTI | 2.4 s | 2.9 s |
| Waga strony | ~774 KiB | ~774 KiB |

Mobile throttling: DevTools. Desktop: simulate.

## Status z PDF

### Źle

- URL-e z `.html` (linki `about.html` / `index.html`)
- LCP ~4.0 s; `logos.svg` ~364 KB; brak responsywnych obrazów
- Kontrast CTA „Try KARO LAB.” 3.58:1 (poniżej WCAG AA 4.5:1)

### Średnio

- Security headers / SSL Labs: **B**; brak HSTS i innych headerów
- Stack pod rozwój: static HTML OK, dalej lepiej Next.js + Vercel
- Hierarchia nagłówków H1→H3
- SEO extras: brak JSON-LD; hreflang/twitter meta niepełne

### Dobrze

- Design / treści EN+PL
- Accessibility baza (skip link, ARIA, reduced-motion, dialog LAB)
- Privacy / Umami, fonty lokalne
- SEO baza: meta, canonical, sitemap, 404, OG 1200×630
- Linki wewnętrzne: 0 broken (46/46 OK)

## Lighthouse a11y — co spadło

- `color-contrast`
- `heading-order`

## Lighthouse perf — opportunities (mobile)

- Properly size images: ~260 KiB
- Defer offscreen images: ~131 KiB

## Acceptance z audytu (prod)

- URL bez `.html`
- Privacy = Vercel
- Performance wyraźnie **> 78**
- LCP bliżej **2.5 s**
- A11y / SEO bez regresji

## Jak porównywać po wrzuceniu Nexta na prod

1. Zostaw ten baseline.
2. Odpal Lighthouse mobile na żywym `https://karolinakielar.com/` (i PL / about / case, jeśli trzeba).
3. Porównuj Perf, LCP, CLS, TBT, Speed Index — nie tylko score.
4. Nie zestawiaj tych liczb z `audit-results/` na localhost — to inny environment.
