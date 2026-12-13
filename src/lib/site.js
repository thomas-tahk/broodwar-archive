// Previews and superseded copies are built with SITE_NOINDEX=1 (set by the workflow, not inferred from the base).
export function isNoindex(env = process.env) {
  return env.SITE_NOINDEX === '1';
}
