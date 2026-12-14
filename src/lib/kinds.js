// Readable words for the catalog's kebab-case kind keys. One map, used by the static pages and the Find script.
/** Kinds of a copy of a game. */
export const COPY_KINDS = { 'ogn-official': 'Original broadcast', 'ogn-ai-upscale': 'AI upscale', 'fan-upload': 'Fan upload', torrent: 'Torrent', other: 'Other copy' };
/** Kinds of item, plus the two row types the home page and Find mix them with. */
export const ITEM_KINDS = { 'forum-thread': 'Forum thread', interview: 'Interview', 'showmatch-vod': 'Showmatch VOD', event: 'Event', game: 'Game' };

/** Label for an item or row kind. An unmapped key is made readable ("some-key" -> "Some key"), never printed raw. */
export const kindLabel = (kind) => ITEM_KINDS[kind] ?? String(kind ?? '').replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase());
