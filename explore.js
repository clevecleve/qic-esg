// Quick exploration script to understand site structure
const { chromium } = require('playwright');

async function explore() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });
  const page = await context.newPage();

  console.log('Visiting ESG overview page...');
  await page.goto('https://qicre.com/ESG/ESG-overview', { waitUntil: 'networkidle', timeout: 30000 });

  // Get all links in the ESG section
  const links = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('a[href]'))
      .map(a => a.href)
      .filter(h => h.includes('qicre.com/ESG') || h.includes('/ESG'));
  });

  console.log('\nESG links found:');
  [...new Set(links)].forEach(l => console.log(' ', l));

  // Check the page title and main content structure
  const title = await page.title();
  console.log('\nPage title:', title);

  // Look at nav/menu structure
  const navItems = await page.evaluate(() => {
    const navLinks = document.querySelectorAll('nav a, .navigation a, .menu a, header a');
    return Array.from(navLinks).map(a => ({ text: a.textContent.trim(), href: a.href })).filter(i => i.href.includes('ESG'));
  });
  console.log('\nNav ESG items:', navItems);

  await browser.close();
}

explore().catch(console.error);
