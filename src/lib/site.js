// Production lives at the site root or at the repo path; any deeper base is a branch preview.
const PRODUCTION_BASES = ['/', '/broodwar-archive/'];

export function isPreviewBase(base) {
  return !PRODUCTION_BASES.includes(base);
}
