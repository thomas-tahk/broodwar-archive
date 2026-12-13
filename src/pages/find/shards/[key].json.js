// Build-time Find shard: every game and item of one year ("none" = undated items).
import { findData } from '../../../../tools/search/findData.js';

export function getStaticPaths() {
  return [...findData().shards.keys()].map((key) => ({ params: { key } }));
}

export function GET({ params }) {
  return new Response(JSON.stringify(findData().shards.get(params.key)), { headers: { 'Content-Type': 'application/json' } });
}
