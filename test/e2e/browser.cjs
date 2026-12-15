// One Chromium launch for every e2e suite and the verify skill.
// --font-render-hinting=none: Linux headless (CI) otherwise hints glyphs and sets text ~10% wider than
// macOS, iOS and Android do (375 header wrapped to 3 rows; match player pushed 66 px down).
const { chromium } = require('playwright');

module.exports = { launch: () => chromium.launch({ args: ['--font-render-hinting=none'] }) };
