// Build-time Find manifest: display-name labels plus the list of year shards (see src/lib/search.js).
import { findData } from '../../../tools/search/findData.js';

export function GET() {
  return new Response(JSON.stringify(findData().manifest), { headers: { 'Content-Type': 'application/json' } });
}
