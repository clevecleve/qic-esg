/**
 * postprocess.js — Cheerio pass over crawled HTML
 *
 * - Removes header (.top-navigation-container)
 * - Removes footer (.retailer-footer-wrapper)
 * - Strips tracking scripts and React hydration JS
 * - Rewrites absolute qicre.com asset URLs to root-relative
 * - Cleans up breadcrumbs / internal links
 * - Injects minimal CSS fixes
 */

const cheerio = require('cheerio');
const fs = require('fs');
const path = require('path');

const DIST = path.join(__dirname, 'dist');

// All crawled ESG paths (relative to dist root)
const ESG_PATHS = [
  'ESG/ESG-overview',
  'ESG/Case-studies',
  'ESG/2025-Sustainability-Report',
  'ESG/2025-Sustainability-Report/Introduction',
  'ESG/2025-Sustainability-Report/Our-Approach',
  'ESG/2025-Sustainability-Report/Our-Progress',
  'ESG/2025-Sustainability-Report/Our-Performance',
  'ESG/2025-Sustainability-Report/Our-Governance',
  'ESG/2025-Sustainability-Report/Our-People',
  'ESG/2025-Sustainability-Report/Who-we-are',
  'ESG/2025-Sustainability-Report/GRI-Standards',
  'ESG/2025-Sustainability-Report/Important-information',
  'ESG/2025-Sustainability-Report/Case-studies-2025/Hungry-4-Success-Cafe-at-Eastland-VIC',
  'ESG/2025-Sustainability-Report/Case-studies-2025/Supporting-First-Nations-creatives',
  'ESG/2025-Sustainability-Report/Case-studies-2025/Sustainable-Commercial-Development',
  'ESG/2025-Sustainability-Report/Case-studies-2025/Watergardens-Community-Day',
  'ESG/2024-Sustainability-Report',
  'ESG/2024-Sustainability-Report/Introduction',
  'ESG/2024-Sustainability-Report/Our-Approach',
  'ESG/2024-Sustainability-Report/Our-Progress',
  'ESG/2024-Sustainability-Report/Our-Performance',
  'ESG/2024-Sustainability-Report/Our-Governance',
  'ESG/2024-Sustainability-Report/Our-People',
  'ESG/2024-Sustainability-Report/Who-we-are',
  'ESG/2024-Sustainability-Report/GRI-standards',
  'ESG/2024-Sustainability-Report/Important-Information',
  'ESG/2024-Sustainability-Report/Case-studies-2024/Delivering-new-social-and-affordable-homes-in-Queensland',
  'ESG/2024-Sustainability-Report/Case-studies-2024/Partnership-with-the-Australian-Sports-Commission',
  'ESG/2024-Sustainability-Report/Case-studies-2024/QIC-Real-Estates-Participation-in-Earth-Hour-2024',
  'ESG/2024-Sustainability-Report/Case-studies-2024/Werribee-Ward',
  'ESG/2023-ESG-report',
  'ESG/2023-ESG-report/Introduction',
  'ESG/2023-ESG-report/Our-Approach',
  'ESG/2023-ESG-report/Our-Progress',
  'ESG/2023-ESG-report/Our-Performance',
  'ESG/2023-ESG-report/Our-Governance',
  'ESG/2023-ESG-report/Our-People',
  'ESG/2023-ESG-report/Who-we-are',
  'ESG/2023-ESG-report/GRI-standards',
  'ESG/2023-ESG-report/Case-studies-2023/Grand-Central-CHAMPIONS-for-the-FUTURE-mural',
  'ESG/2023-ESG-report/Case-studies-2023/Jobs-Fair',
  'ESG/2023-ESG-report/Case-studies-2023/NAIDOC-Week-2022',
];

const PAGES = ESG_PATHS.map(p => ({ src: `${p}/index.html`, slug: `/${p}/` }));

// Known internal ESG page mappings (absolute -> root-relative)
const ESG_PAGES = Object.fromEntries(
  ESG_PATHS.map(p => [`https://qicre.com/${p}`, `/${p}/`])
);

// Domains to strip scripts/iframes from (tracking/analytics)
const TRACKING_SCRIPT_PATTERNS = [
  'google-analytics',
  'googletagmanager',
  'gtag',
  'facebook.net',
  'fbevents',
  'linkedin',
  'snap.licdn',
  'hotjar',
  'clarity.ms',
  'recaptcha',
  'gstatic.com',
  'doubleclick',
  'googlesyndication',
  'connect.facebook',
  'bat.bing',
  'analytics',
];

function shouldStripScript(src, content) {
  if (src) {
    for (const pattern of TRACKING_SCRIPT_PATTERNS) {
      if (src.includes(pattern)) return true;
    }
    // Strip the main React bundle (hydration not needed for static)
    if (src.includes('/dist/retailer/static/js/main.')) return true;
  }
  if (content) {
    // Strip inline tracking snippets
    for (const pattern of ['gtag(', 'fbq(', '_linkedin', 'dataLayer', 'HotJar', 'clarity(']) {
      if (content.includes(pattern)) return true;
    }
  }
  return false;
}

function rewriteUrl(url) {
  if (!url) return url;
  // Rewrite known ESG page URLs
  for (const [abs, rel] of Object.entries(ESG_PAGES)) {
    if (url === abs || url === abs + '/') return rel;
  }
  // Rewrite qicre.com asset paths to root-relative (assets live under /assets/)
  if (url.startsWith('https://qicre.com/')) {
    return '/assets' + url.replace('https://qicre.com', '');
  }
  if (url.startsWith('http://qicre.com/')) {
    return '/assets' + url.replace('http://qicre.com', '');
  }
  // React renders asset paths as root-relative /dist/... — prefix with /assets
  if (url.startsWith('/dist/')) {
    return '/assets' + url;
  }
  return url;
}

function processPage(pageDef) {
  const filePath = path.join(DIST, pageDef.src);
  if (!fs.existsSync(filePath)) {
    console.warn('File not found:', filePath);
    return;
  }

  const html = fs.readFileSync(filePath, 'utf8');
  const $ = cheerio.load(html, { decodeEntities: false });

  // ── Remove header ──────────────────────────────────────────────────────────
  $('.top-navigation-container').remove();

  // ── Remove breadcrumbs (they link back to pages we don't have) ─────────────
  // Keep breadcrumbs but strip links to non-ESG pages
  // Actually keep them as they reference ESG pages - just rewrite links below

  // ── Remove footer ──────────────────────────────────────────────────────────
  $('.retailer-footer-wrapper').remove();

  // ── Strip tracking/analytics scripts ──────────────────────────────────────
  $('script').each((_, el) => {
    const src = $(el).attr('src') || '';
    const content = $(el).html() || '';
    if (shouldStripScript(src, content)) {
      $(el).remove();
    }
  });

  // Strip noscript tags (usually tracking fallbacks)
  $('noscript').remove();

  // Strip all iframes (tracking pixels etc.)
  $('iframe').each((_, el) => {
    const src = $(el).attr('src') || '';
    for (const pattern of TRACKING_SCRIPT_PATTERNS) {
      if (src.includes(pattern)) {
        $(el).remove();
        return;
      }
    }
  });

  // Strip meta origin-trial tags
  $('meta[http-equiv="origin-trial"]').remove();

  // ── Rewrite all href and src attributes ────────────────────────────────────
  $('[href]').each((_, el) => {
    const orig = $(el).attr('href');
    const rewritten = rewriteUrl(orig);
    if (rewritten !== orig) $(el).attr('href', rewritten);
  });

  $('[src]').each((_, el) => {
    const orig = $(el).attr('src');
    const rewritten = rewriteUrl(orig);
    if (rewritten !== orig) $(el).attr('src', rewritten);
  });

  // ── Fix links that point to non-ESG pages (make them non-links or remove) ──
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') || '';
    // If it's an internal qicre.com link but not an ESG page we have, remove the link
    if (
      (href.startsWith('https://qicre.com/') || href.startsWith('/')) &&
      !href.startsWith('/ESG/') &&
      !href.startsWith('/-/') && // asset paths
      !href.startsWith('/dist/') && // asset paths
      !href.startsWith('mailto:') &&
      !href.startsWith('tel:') &&
      !href.startsWith('#') &&
      !href.startsWith('http') // external sites are fine
    ) {
      // Remove href but keep the element content
      $(el).removeAttr('href');
    }
  });

  // ── Remove Sitecore-specific data attributes ───────────────────────────────
  $('[data-sc-content-editable-id]').removeAttr('data-sc-content-editable-id');

  // ── Add a root-level index redirect for ESG-overview ──────────────────────
  // (handled separately)

  // ── Inject static fixes CSS ────────────────────────────────────────────────
  $('head').append('<link rel="stylesheet" href="/static-fixes.css">');

  // ── Set a clean title ─────────────────────────────────────────────────────
  // Keep original titles

  const output = $.html();
  fs.writeFileSync(filePath, output, 'utf8');
  console.log('Processed:', pageDef.src, `(${Math.round(output.length / 1024)}KB)`);
}

// Create a minimal static-fixes.css
const staticFixesCss = `
/* static-fixes.css — minimal overrides for QIC ESG static site */

/* Hide any elements that depend on live API data */
.search-overlay,
.notification-bar,
[class*="cookie-banner"],
[class*="cookie-notice"],
[id*="cookie"],
[class*="consent"] {
  display: none !important;
}

/* Ensure body has correct font loaded via the CSS bundle */
body {
  overflow-x: hidden;
}

/* Fix any position:fixed elements that reference unavailable JS */
.sticky-nav-placeholder {
  display: none;
}
`;

// Process all pages
console.log('Post-processing HTML files...\n');
for (const page of PAGES) {
  processPage(page);
}

// Write static-fixes.css to dist root
fs.writeFileSync(path.join(DIST, 'static-fixes.css'), staticFixesCss.trim(), 'utf8');
console.log('\nWrote static-fixes.css');

// Create dist/index.html that redirects to ESG-overview
const indexRedirect = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta http-equiv="refresh" content="0; url=/ESG/ESG-overview/">
  <title>QIC ESG</title>
</head>
<body>
  <a href="/ESG/ESG-overview/">ESG Overview</a>
</body>
</html>`;
fs.writeFileSync(path.join(DIST, 'index.html'), indexRedirect, 'utf8');
console.log('Wrote dist/index.html redirect');

console.log('\nDone!');
