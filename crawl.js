/**
 * crawl.js — Playwright-based static site capture for QIC ESG pages
 *
 * Output: dist/ESG/<page-slug>/index.html + dist/assets/...
 */

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { URL } = require('url');

const BASE_URL = 'https://qicre.com';
const PAGES = [
  // Top-level
  '/ESG/ESG-overview',
  '/ESG/Case-studies',

  // 2025 Sustainability Report
  '/ESG/2025-Sustainability-Report',
  '/ESG/2025-Sustainability-Report/Introduction',
  '/ESG/2025-Sustainability-Report/Our-Approach',
  '/ESG/2025-Sustainability-Report/Our-Progress',
  '/ESG/2025-Sustainability-Report/Our-Performance',
  '/ESG/2025-Sustainability-Report/Our-Governance',
  '/ESG/2025-Sustainability-Report/Our-People',
  '/ESG/2025-Sustainability-Report/Who-we-are',
  '/ESG/2025-Sustainability-Report/GRI-Standards',
  '/ESG/2025-Sustainability-Report/Important-information',
  '/ESG/2025-Sustainability-Report/Case-studies-2025/Hungry-4-Success-Cafe-at-Eastland-VIC',
  '/ESG/2025-Sustainability-Report/Case-studies-2025/Supporting-First-Nations-creatives',
  '/ESG/2025-Sustainability-Report/Case-studies-2025/Sustainable-Commercial-Development',
  '/ESG/2025-Sustainability-Report/Case-studies-2025/Watergardens-Community-Day',

  // 2024 Sustainability Report
  '/ESG/2024-Sustainability-Report',
  '/ESG/2024-Sustainability-Report/Introduction',
  '/ESG/2024-Sustainability-Report/Our-Approach',
  '/ESG/2024-Sustainability-Report/Our-Progress',
  '/ESG/2024-Sustainability-Report/Our-Performance',
  '/ESG/2024-Sustainability-Report/Our-Governance',
  '/ESG/2024-Sustainability-Report/Our-People',
  '/ESG/2024-Sustainability-Report/Who-we-are',
  '/ESG/2024-Sustainability-Report/GRI-standards',
  '/ESG/2024-Sustainability-Report/Important-Information',
  '/ESG/2024-Sustainability-Report/Case-studies-2024/Delivering-new-social-and-affordable-homes-in-Queensland',
  '/ESG/2024-Sustainability-Report/Case-studies-2024/Partnership-with-the-Australian-Sports-Commission',
  '/ESG/2024-Sustainability-Report/Case-studies-2024/QIC-Real-Estates-Participation-in-Earth-Hour-2024',
  '/ESG/2024-Sustainability-Report/Case-studies-2024/Werribee-Ward',

  // 2023 ESG Report
  '/ESG/2023-ESG-report',
  '/ESG/2023-ESG-report/Introduction',
  '/ESG/2023-ESG-report/Our-Approach',
  '/ESG/2023-ESG-report/Our-Progress',
  '/ESG/2023-ESG-report/Our-Performance',
  '/ESG/2023-ESG-report/Our-Governance',
  '/ESG/2023-ESG-report/Our-People',
  '/ESG/2023-ESG-report/Who-we-are',
  '/ESG/2023-ESG-report/GRI-standards',
  '/ESG/2023-ESG-report/Case-studies-2023/Grand-Central-CHAMPIONS-for-the-FUTURE-mural',
  '/ESG/2023-ESG-report/Case-studies-2023/Jobs-Fair',
  '/ESG/2023-ESG-report/Case-studies-2023/NAIDOC-Week-2022',
];
const DIST = path.join(__dirname, 'dist');

// Track downloaded assets to avoid duplicates
const downloadedAssets = new Set();
const assetMap = {}; // original URL -> local path (relative to dist/)

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function urlToLocalPath(urlStr) {
  try {
    const u = new URL(urlStr);
    // Strip query/hash, keep pathname
    let p = u.pathname;
    // Remove leading slash
    if (p.startsWith('/')) p = p.slice(1);
    // If no extension, treat as directory index
    const ext = path.extname(p);
    if (!ext) p = p + '/index.html';
    return path.join(DIST, 'assets', p);
  } catch {
    return null;
  }
}

function urlToRootRelative(urlStr, resourceType) {
  try {
    const u = new URL(urlStr);
    if (u.hostname !== 'qicre.com') {
      // External asset — keep as-is (CDN images etc)
      return urlStr;
    }
    let p = u.pathname;
    const ext = path.extname(p);
    if (!ext) {
      p = '/assets' + p + '/index.html';
    } else {
      p = '/assets' + p;
    }
    return p;
  } catch {
    return urlStr;
  }
}

async function downloadAsset(urlStr) {
  if (downloadedAssets.has(urlStr)) return;
  downloadedAssets.add(urlStr);

  try {
    const u = new URL(urlStr);
    if (u.hostname !== 'qicre.com') return; // skip external

    const localPath = urlToLocalPath(urlStr);
    if (!localPath) return;
    if (fs.existsSync(localPath)) return;

    ensureDir(path.dirname(localPath));

    await new Promise((resolve, reject) => {
      const protocol = urlStr.startsWith('https') ? https : http;
      const file = fs.createWriteStream(localPath);
      const req = protocol.get(urlStr, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        }
      }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          file.close();
          fs.unlinkSync(localPath);
          resolve();
          return;
        }
        res.pipe(file);
        file.on('finish', () => file.close(resolve));
      });
      req.on('error', (e) => { file.close(); reject(e); });
      req.setTimeout(15000, () => { req.destroy(); reject(new Error('timeout')); });
    });

    assetMap[urlStr] = urlToRootRelative(urlStr);
    console.log('  Downloaded:', urlStr.replace(BASE_URL, ''));
  } catch (e) {
    console.warn('  Asset download failed:', urlStr, e.message);
  }
}

async function crawlPage(browser, urlPath) {
  const fullUrl = BASE_URL + urlPath;
  console.log('\nCrawling:', fullUrl);

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: {
      'Accept-Language': 'en-AU,en;q=0.9',
    }
  });

  // Collect all asset URLs as they're requested
  const assetUrls = new Set();
  context.on('response', async (response) => {
    const url = response.url();
    const resourceType = response.request().resourceType();
    if (['stylesheet', 'font', 'image', 'media'].includes(resourceType)) {
      if (url.includes('qicre.com')) {
        assetUrls.add(url);
      }
    }
    // Also capture JS bundles from qicre.com
    if (resourceType === 'script' && url.includes('qicre.com')) {
      assetUrls.add(url);
    }
  });

  const page = await context.newPage();

  try {
    await page.goto(fullUrl, { waitUntil: 'networkidle', timeout: 60000 });

    // Scroll to trigger lazy loading
    await page.evaluate(async () => {
      await new Promise(resolve => {
        let totalHeight = 0;
        const distance = 300;
        const timer = setInterval(() => {
          window.scrollBy(0, distance);
          totalHeight += distance;
          if (totalHeight >= document.body.scrollHeight) {
            clearInterval(timer);
            window.scrollTo(0, 0);
            resolve();
          }
        }, 100);
      });
    });

    // Wait a bit more for any lazy-loaded content
    await page.waitForTimeout(2000);

    // Get the fully rendered HTML
    const html = await page.content();

    // Determine output path
    // /ESG/ESG-overview -> dist/ESG/ESG-overview/index.html
    const segments = urlPath.replace(/^\//, '').split('/');
    const outputDir = path.join(DIST, ...segments);
    ensureDir(outputDir);
    const outputFile = path.join(outputDir, 'index.html');
    fs.writeFileSync(outputFile, html, 'utf8');
    console.log('  Saved HTML:', outputFile.replace(__dirname + '/', ''));

    // Download all captured assets
    for (const assetUrl of assetUrls) {
      await downloadAsset(assetUrl);
    }

    // Also grab stylesheet/script links from HTML
    const additionalAssets = await page.evaluate(() => {
      const items = [];
      document.querySelectorAll('link[rel="stylesheet"]').forEach(el => {
        if (el.href) items.push(el.href);
      });
      document.querySelectorAll('script[src]').forEach(el => {
        if (el.src && el.src.includes('qicre.com')) items.push(el.src);
      });
      return items;
    });

    for (const assetUrl of additionalAssets) {
      await downloadAsset(assetUrl);
    }

  } catch (e) {
    console.error('  Error crawling', fullUrl, e.message);
  } finally {
    await context.close();
  }
}

async function main() {
  ensureDir(DIST);
  ensureDir(path.join(DIST, 'assets'));

  const browser = await chromium.launch({ headless: true });

  for (const pagePath of PAGES) {
    await crawlPage(browser, pagePath);
  }

  await browser.close();

  // Save asset map for postprocessing
  fs.writeFileSync(
    path.join(__dirname, 'asset-map.json'),
    JSON.stringify(assetMap, null, 2),
    'utf8'
  );
  console.log('\nDone! Asset map saved to asset-map.json');
  console.log('Assets downloaded:', downloadedAssets.size);
}

main().catch(console.error);
