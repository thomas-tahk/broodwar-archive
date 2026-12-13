// Regenerates public/og.png (1200x630), apple-touch-icon.png (180) and favicon.ico (32) from the site look.
// Usage: node tools/share/gen-assets.mjs   (needs network for the Barlow web font)
import fs from 'node:fs';
import { chromium } from 'playwright';

const FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800&family=Barlow:wght@600&display=swap">';
const og = `<!doctype html>${FONT}<style>
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;overflow:hidden;color:#fff;font-family:Barlow,sans-serif;
background:radial-gradient(900px 420px at 75% -10%,#1a3bd0 0,transparent 60%),#07123a;position:relative}
.top{position:absolute;left:0;right:0;top:0;height:14px;background:#00d4ff}.bot{position:absolute;left:0;right:0;bottom:0;height:22px;background:#ff7a00}
.wrap{position:absolute;left:80px;right:80px;top:130px}
.tick{display:inline-block;transform:skewX(-12deg);background:#ff7a00;color:#000;font:800 38px "Barlow Condensed";letter-spacing:.06em;text-transform:uppercase;padding:6px 26px}
.tick span{display:inline-block;transform:skewX(12deg)}
h1{font:800 112px/0.95 "Barlow Condensed";white-space:nowrap;text-transform:uppercase;letter-spacing:.02em;margin-top:34px}h1 b{color:#ff7a00;font-weight:800}
p{font:600 38px/1.3 Barlow;color:#b9c8f5;margin-top:34px;max-width:900px}
.vs{position:absolute;right:70px;bottom:70px;font:800 44px "Barlow Condensed";text-transform:uppercase}
.vs i{font-style:normal;background:#000;border:3px solid #00d4ff;padding:2px 22px;color:#ffe14d}
</style><div class="top"></div><div class="wrap"><div class="tick"><span>Broadcast match index</span></div>
<h1>Brood War <b>Archive</b></h1><p>Every pro StarCraft: Brood War match, with the best copy of each game.</p></div>
<div class="bot"></div>`;
const icon = (px) => `<!doctype html>${FONT}<style>*{margin:0}body{width:${px}px;height:${px}px;background:#07123a;position:relative;overflow:hidden;font:800 ${px * 0.56}px/1 "Barlow Condensed";color:#00d4ff;text-align:center;padding-top:${px * 0.12}px}
i{position:absolute;left:0;right:0;bottom:0;height:${px * 0.17}px;background:#ff7a00}</style>BW<i></i>`;

const shot = async (browser, html, w, h) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  const buf = await page.screenshot({ type: 'png' });
  await page.close();
  return buf;
};

// ICO container holding one PNG image.
const ico = (png, size) => {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
  head[6] = size; head[7] = size; head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
};

const browser = await chromium.launch();
fs.writeFileSync('public/og.png', await shot(browser, og, 1200, 630));
fs.writeFileSync('public/apple-touch-icon.png', await shot(browser, icon(180), 180, 180));
fs.writeFileSync('public/favicon.ico', ico(await shot(browser, icon(32), 32, 32), 32));
await browser.close();
