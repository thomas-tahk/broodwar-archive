import path from 'node:path';
import { loadCatalog } from '../catalog/load.js';
import { buildRecords, shardRecords } from './records.js';

let cached;
/** Sharded Find data for the catalog in CATALOG_DIR (default catalog/), built once per process. */
export function findData() {
  cached ??= shardRecords(buildRecords(loadCatalog(path.resolve(process.cwd(), process.env.CATALOG_DIR || 'catalog'))));
  return cached;
}
