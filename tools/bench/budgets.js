// Pure budget check. measurements: { htmlPages: [{path, bytes}], findGzipBytes, fileCount, buildSeconds }
// Returns one human-readable breach string per violation (empty array = within budget).
// One decimal plus exact bytes, so a just-over-limit value never reads "500 KB > 500 KB".
const kb = (n) => `${(n / 1024).toFixed(1)} KB (${n} B)`;

export function checkBudgets(m, limits) {
  const breaches = [];
  for (const p of m.htmlPages) {
    if (p.bytes > limits.maxHtmlBytes) breaches.push(`HTML page ${p.path}: ${kb(p.bytes)} > ${kb(limits.maxHtmlBytes)}`);
  }
  if (m.findGzipBytes > limits.maxFindGzipBytes) breaches.push(`Find initial load gzipped: ${kb(m.findGzipBytes)} > ${kb(limits.maxFindGzipBytes)}`);
  if (m.fileCount > limits.maxFileCount) breaches.push(`File count: ${m.fileCount} > ${limits.maxFileCount}`);
  if (m.buildSeconds > limits.maxBuildSeconds) breaches.push(`Build time: ${m.buildSeconds.toFixed(0)} s > ${limits.maxBuildSeconds} s`);
  return breaches;
}
