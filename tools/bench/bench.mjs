import fs from 'node:fs';
const { createSearch } = await import(process.env.REPO + '/src/lib/search.js');
const t0 = performance.now(); const d = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); const t1 = performance.now();
const s = createSearch(d.records); const t2 = performance.now();
s('player0001', {}); const t3 = performance.now(); s('', { year: ['2001'] }); const t4 = performance.now(); s('vs map', { kind: ['game'], tier: ['big'] }); const t5 = performance.now();
console.log(JSON.stringify({ parse: t1 - t0 | 0, index: t2 - t1 | 0, textQuery: t3 - t2 | 0, facetQuery: t4 - t3 | 0, mixed: t5 - t4 | 0, heapMB: process.memoryUsage().heapUsed / 1e6 | 0, n: d.records.length }));
