// Readable words for the catalog's kebab-case kind keys. One map, used by the static pages and the Find script.
/** Kinds of a copy of a game. */
export const COPY_KINDS = { 'ogn-official': 'Original broadcast', 'ogn-ai-upscale': 'AI upscale', 'fan-upload': 'Fan upload', torrent: 'Torrent', other: 'Other copy' };
/** Kinds of item, plus the two row types the home page and Find mix them with. */
export const ITEM_KINDS = { 'forum-thread': 'Forum thread', interview: 'Interview', 'showmatch-vod': 'Showmatch VOD', event: 'Event', game: 'Game' };

/** Label for an item or row kind. An unmapped key is made readable ("some-key" -> "Some key"), never printed raw. */
export const kindLabel = (kind) => ITEM_KINDS[kind] ?? String(kind ?? '').replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase());

/** What a per-field source (field_sources key) vouches for. */
export const SOURCE_FIELDS = { hangul: 'Korean name source', games: 'Game VODs source', date: 'Date source' };
/** Label for a field_sources key; an unmapped key reads as a plain capitalised word. */
export const sourceFieldLabel = (key) => SOURCE_FIELDS[key] ?? `${String(key ?? '').replaceAll(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase())} source`;

/** Languages an item can be written in (ISO 639-1 codes in the catalog). */
export const LANGUAGES = { en: 'English', ko: 'Korean' };
/** Label for a language code; an unmapped code is shown upper-case rather than guessed. */
export const languageLabel = (code) => LANGUAGES[code] ?? String(code ?? '').toUpperCase();
