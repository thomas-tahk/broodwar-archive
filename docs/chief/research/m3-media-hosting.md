# M3 media hosting: scale to large video + audio (researched 2026-12-10)

Question: spec says "link only, never host video" (§2, §11); owner now wants large video and audio files. What does it cost, what is the legal exposure, and how does the catalog stay host-independent?

Legend: **V** = read on the owner's official page/statute this pass. **S** = secondary (forum/news/Wikipedia), treat as lead. **U** = unverified or my estimate; measure before relying. Prices fetched 2026-12-10 and change; 1 TB = 1000 GB.
Not reachable: Liquipedia (HTTP 403 to fetch), Cloudflare DMCA policy page (404), archive.org Terms of Use page (JS app, no text). Gaps marked below.

## 1. Size model (all U unless noted)

### 1a. Broadcast hours

| Series | Events | Hours/event (est.) | Hours |
|---|---|---|---|
| OSL (Oct 1999 - Aug 2012) | 34 (S: Wikipedia "OGN (TV channel)") | 30-80 | 1,020-2,720 |
| MSL (2002 - 2011) | 26 rows in champions table (S: Wikipedia MSL) | 30-80 | 780-2,080 |
| Proleague BW (Mar 2003 - Sep 2012) | 31 (S: Wikipedia OGN) | 150-400 (2010-11: 10 teams x 6 round-robin rounds, Bo7 = ~270 series, S: Liquipedia via search) | 4,650-12,400 |
| Others (WCG, KPGA, sponsor cups, GOM etc.) | n/a | add-on | 1,500-6,000 |
| **Total ceiling** | | | **~8,000 low / ~15,500 mid / ~23,000 high** |

- Anchor from our own catalog (V, repo): 2001 SKY OSL = 49 matches / 58 games; OGN game uploads run 19-41 min each, so ~0.5 h/game.
- Ceiling = everything ever aired. Realistic obtainable share is unknown (U); a lot of 2000s footage survives only as 240p fan copies.
- Audio-only (commentary/podcast-style tracks): same hours basis, ~0.03 GB/h (Opus 64 kbps) to 0.06 GB/h (AAC 128) = 0.2-1.4 TB for the whole corpus. Negligible; lossless FLAC (~0.23 GB/h) = 2-5 TB.

### 1b. Bytes per hour (bitrate x 0.45 GB/h per Mbps)

| File type | Typical bitrate | GB/h |
|---|---|---|
| 240p fan copy (XviD/H.264) | 0.3 Mbps | ~0.15 |
| 480p fan copy / OGN YouTube 480p original | 0.7-1 Mbps | 0.3-0.45 |
| OGN YouTube 1080p AI upscale (H.264/VP9/AV1 as downloaded) | 3-8 Mbps | 1.4-3.6 |
| **Master, as found (mix)** | | **0.25 low / 0.8 mid / 2.0 high** |
| Lossless intermediate (FFV1 SD) | 30-60 Mbps | 13-27 (do NOT keep for all: 110-630 TB) |
| **Access copy** H.264 480p 1 Mbps / 720p 2.5 Mbps; HEVC ~40% less | 0.6-2.5 Mbps | **0.3 low / 0.6 mid / 1.1 high** |

Cloudflare's own Stream ingest guidance (V): 2.4 Mbps for 480p, 4.8 Mbps for 720p, 8 Mbps for 1080p; a sanity upper bound, not a target.

### 1c. Corpus totals (ceiling)

| | Low | Mid | High |
|---|---|---|---|
| Hours | 8,000 | 15,500 | 23,000 |
| Masters (as found) | 2.0 TB | 12.5 TB | 46 TB |
| Access copies | 2.4 TB | 9.3 TB | 25.5 TB |
| Audio (Opus/AAC) | 0.2 TB | 0.9 TB | 1.4 TB |
| **Masters + access** | **4.4 TB** | **22 TB** | **72 TB** |

Plan numbers: **year 1 ~5 TB** (~2,000 h incl. headroom for lossless intermediates on hero matches only); **full corpus 22 TB (mid), 72 TB (high)**. Action in the done-gate: measure real GB/h with `ffprobe` on the 108 M1 copies before trusting any of this.

## 2. Options: storage + serving

Pricing = vendor pages fetched today (V). Cost columns are monthly, at access copies only (mid = 9.3 TB / 15,500 h = 934k min), because masters go to cold storage in every design. Delivery: 5 TB/mo and 50 TB/mo (≈8,300 h and 83,000 h viewed at 0.6 GB/h).

| Option | Storage rate (V) | Storage @ 9.3 TB | Egress @ 5 / 50 TB per month | Notes |
|---|---|---|---|---|
| a) archive.org | free (nonprofit) | $0 | $0 / $0 (no published cap; 50 TB/mo hotlinked is a courtesy problem, U) | see 2a |
| b) Cloudflare R2 Standard | $0.0185/GB-mo (was $0.015; accounts started before 2027-01-01 keep $0.015 until 2027-03-15); IA tier $0.01/GB-mo + $0.01/GB retrieval | **$173** ($93 on IA tier) | **$0 / $0** egress; ops $0.36/M reads (est. $0-10/mo, U) | see 2b |
| c) Cloudflare Stream | $5 per 1,000 min stored; $1 per 1,000 min delivered; encoding free | **$4,672** | $500 / $5,000 | cannot download exact original; third-party CDNs not allowed |
| d) Backblaze B2 | $6.95/TB-mo; free egress up to 3x stored/mo, then $0.01/GB; free to Cloudflare, Fastly, bunny.net etc. partners | **$65** | $0 / $220 direct (3x allowance = 28 TB); $0 via partner CDN | see 2d |
| e1) Bunny Storage (HDD) | $0.01/GB-mo 1 region, $0.02 two | $93 ($187) | CDN std $0.01/GB: $50 / $500; volume network $0.005/GB: $25 / $250 | storage-to-Bunny-CDN traffic free |
| e2) Bunny Stream | storage from $0.01/GB, delivery from $0.005/GB, no transcode fee | ~$93 + encoded renditions (U) | $25-50 / $250-500 | HLS ladder inflates stored bytes (U); original retention not verified |
| f) Mux | $0.003/min-mo; delivery $0.001/min after 100k free min/mo | **$2,804** | $400 / $4,900 | does not keep original in exact form |
| g) Self-hosted HLS/MP4 on R2 or B2 | = (b)/(d) | $173 / $65 | = (b)/(d) | no player service; you run ffmpeg + `<video>` |
| h) Torrent / web seed | $0 (seed from home or from (a)/(b)) | $0 | peers + web seed | see 2h |

### 2a. archive.org

| Item | Finding | Src |
|---|---|---|
| Size limits | Hard 1 TB per item; recommended 500 GB / 1,000 files per item; one file ~500-700 GB max (use 500); <10,000 files per item (API allows 250,000) | V help.archive.org/help/uploading-tips, /uploading-troubleshooting |
| Bulk | Items thematically cohesive; <=500 files or 500 GB per upload; <=5,000 files/day | V /uploading-what-is-not-ok-or-not-ok-to-upload |
| Policy fit: video | "You may upload any movies that you own the copyright to or are in the public domain"; copyright notice 1964 or later "probably still valid and the film should not be uploaded unless you are the copyright holder"; foreign works restored under GATT | V /movies-and-videos-a-basic-guide |
| Policy fit: mirroring | "We do not want to mirror items that are online without actual evidence that their removal is imminent"; uploading earlier "may result in their removal from archive.org and your account being locked" | V /uploading-what-is-not-ok-or-not-ok-to-upload |
| Takedown | Removed "per our Copyright Policy"; repeat infringers' accounts terminated; counter-notice, restore after 10-14 days unless suit filed; Terms: users use collections "at their own risk" | V help.archive.org/help/rights |
| Player | iframe `archive.org/embed/<id>` (or `/<id>/<file>` for one file), `?start=` offset | S 2012 blog/forums, U current |
| API | `internetarchive` CLI/lib: `ia upload --metadata --retries --spreadsheet --file-metadata`; set `mediatype` at creation, cannot change | V archive.org/developers/internetarchive/cli.html |
| S3-like API | No stated size/file caps; optional `x-archive-size-hint`; 503 SlowDown when queue overloaded (`check_limit=1` to probe); Range headers ignored on multipart copy; ACLs fake (world-readable) | V archive.org/developers/ias3.html |
| Torrents | Auto-made for many items, "rely heavily on webseeding", closed trackers only for IA torrents, torrent goes stale when item changes, `noarchivetorrent=true` opts out | V /archive-bittorrent |
| Lock-in | Low (open files, public S3-like API) but you do not control uptime or removal | |

Verdict: great for lost/unavailable footage and for the audio/commentary that rights holders never published; poor fit for post-1963 broadcast TV the owner does not own, and a policy conflict for anything still on OGN's YouTube. Spec §6 "archive.org items (public, free, permanent)" is therefore not safe as the default access tier. The archive.org Terms of Use page itself could not be read (JS-only); policy facts above come from the Help Center (V).

### 2b. Cloudflare R2 (+ CDN terms)

| Item | Finding | Src |
|---|---|---|
| Limits | Object max 5 TiB (4.995 practical); single PUT 5 GiB, multipart 10,000 parts; unlimited objects/bucket; custom domains 100/bucket | V developers.cloudflare.com/r2/platform/limits |
| Public serving | Custom domain on a zone in the account = production path (cache, WAF, bot mgmt); `r2.dev` is rate-limited, "non-production"; default cache covers only some file types, set Cache Everything to cache MP4 | V r2/buckets/public-buckets |
| Egress | $0 to internet; Class A $4.50/M, Class B $0.36/M; free tier 10 GB, 1M A, 10M B; deletes free | V r2/pricing |
| Video via CDN | CDN terms (Free/Pro/Business): CDN "can be used to cache and serve web pages and websites"; Paid Services (Developer Platform, Images, Stream) "you must use in order to serve video and other large files via the CDN"; Cloudflare may limit CDN use "if you use ... the CDN without such Paid Services to serve video or a disproportionate percentage of pictures, audio files, or other large files"; notice by "reasonable efforts" | V cloudflare.com/service-specific-terms-application-services |
| Developer Platform terms | R2 is listed in the Developer Platform; "Unlike most Cloudflare products, the Developer Platform can be used to host content"; storage/requests may be limited if an "undue burden" | V cloudflare.com/service-specific-terms-developer-platform |
| Reading | R2 is a paid Developer Platform service, so serving MP4 from an R2 custom domain is the sanctioned path. No R2 clause forbids video. My inference, not Cloudflare's statement: confirm with support before 50 TB/mo | U |
| Takedown | Cloudflare hosts the bytes, so it is the DMCA recipient; policy page unreachable (404) | U |
| Lock-in | S3-compatible API (U this pass), zero egress makes exit cheap | |

### 2c-f, g, h details

| Option | Finding | Src |
|---|---|---|
| Stream | 30 GB default upload (higher on request); "cannot download the exact input file" (only encoded MP4 via Downloadable Videos); "Videos hosted or encoded by Cloudflare Stream must be served using Cloudflare Stream"; third-party CDNs not permitted; Cloudflare "may delete, without notice" content; storage billed by minutes so cost ignores our low bitrate (SD at 0.3 GB/h costs same as 1080p) | V developers.cloudflare.com/stream/pricing, /faq; service-specific-terms-developer-platform |
| B2 | $6.95/TB-mo, free egress to 3x stored, then $0.01/GB; Class A/B/C calls free, Class D $0.004/10k; no minimum duration; first 10 GB free; free egress to Cloudflare/Fastly/bunny.net partners | V backblaze.com/cloud-storage/pricing |
| B2 via Cloudflare | Doc shows CNAME to public bucket, orange-cloud proxy, "no download fees from Backblaze"; examples are images only. Proxying video through the Cloudflare CDN on a Free plan falls under the CDN clause above, so **B2-behind-Cloudflare for video is the risky pairing**; bunny.net or Fastly as the partner CDN avoids it | V B2 doc + CF terms; conflict is my reading (U) |
| B2 page conflict | transaction-pricing page still shows $0.005/GB storage; pricing page shows $6.95/TB. Used $6.95/TB (newer page) | V, stale page |
| B2 ToS/AUP (2026) | You warrant "all necessary rights to store, use and, if applicable, publicize" files; AUP bans storing/sharing infringing content; may suspend "immediately and without prior notice" where use reasonably believed unlawful; DMCA copyright policy with counter-notice (restore if no court order within 10 business days) and repeat-infringer termination | S via search summary of backblaze.com/company/policy/*; U read in full |
| Bunny | Standard network 119 PoPs, EU/NA $0.01/GB, Asia $0.03, MEA $0.06; Volume network (10 PoPs) $0.005/GB to 500 TB; $1/mo minimum; no request fees. AUP bans copyrighted material used "without proper authorization", says it does not monitor files, no DMCA process described | V bunny.net/pricing, /pricing/storage, /pricing/stream, /acceptable-use |
| Mux | 1080p on-demand encoding free; $0.003/min-mo storage; $0.001/min delivered; "does not store the original file in its exact form, so keep your source files" | V mux.com/pricing, docs |
| Torrent | WebTorrent in browser "can only download torrents that are explicitly seeded to web peers via a WebRTC-capable client"; FAQ says nothing about HTTP web seeds, so browser playback from an R2 web seed is not confirmed. Desktop clients with getright-style web seeds work (IA relies on this) | V webtorrent.io/faq; U for WebTorrent web-seed support |
| Self-host MP4 | For single-rendition SD archive, faststart MP4 with HTTP range requests from R2 custom domain needs no HLS; HLS only if adaptive bitrate is wanted (U design call) | U |

## 3. Legal (facts only; not legal advice; US individual)

| Topic | Fact | Src |
|---|---|---|
| Who the host protects | 17 USC 512(c): host is shielded for material stored "at the direction of users" if no actual/red-flag knowledge, acts "expeditiously" on notice, no direct financial benefit with right and ability to control, **has registered a designated agent**; (i) needs a reasonably implemented repeat-infringer policy; (g) counter-notice restores after 10-14 business days unless suit filed; (f) liability for knowing misrepresentation | V law.cornell.edu/uscode/text/17/512 |
| Corollary (analysis, U) | R2/B2/IA hold the safe harbor for what the owner uploads. The owner who uploads is the user, not the shielded provider: direct exposure for copying and public distribution. Safe harbor helps the owner only for third-party contributions hosted on the owner's site (needs agent: $6 per designation, expires after 3 years) | V copyright.gov/dmca-directory/faq |
| Linking | 512(d) shields "referring or linking users to an online location containing infringing material" under the same conditions. Case law: 9th Cir. server test (Perfect 10 v. Amazon 2007; Hunley v. Instagram 2023 reaffirmed): embedding is not "display"; SDNY rejected it (Nicklen v. Sinclair 2021); Wikipedia says a 2026 Fifth Circuit ruling rejected it (single source) | V statute; S law-firm summaries; U Fifth Circuit |
| Blizzard | Video Policy: use limited to non-commercial; may distribute "freely on your website, or on other websites where viewers can freely view"; no fee to viewers; sponsor mention <=10 s; Blizzard may end the right to distribute "without notice or liability". Policy does not mention StarCraft; covers Blizzard Content, not the broadcaster's footage | V blizzard.com/en-us/legal/.../blizzard-video-policy |
| KeSPA / Blizzard | May 2011 licence between Blizzard, KeSPA, OGN, MBCGame ended litigation; term ~2 years; OGN/MBC "free to produce and sell StarCraft content". Who owns the footage/derivatives is not stated by the sources I could read | S gosugamers.net, search summaries; U ownership |
| OGN | Wikipedia: OGN ran 34 OSL and 31 Proleague BW events; owner On-Media (2000-09), CJ ENM (2009-22), then OP.GG bought OGN after the TV channel shut down. **The brief says CJ ENM; current rights holder for the BW library is unconfirmed** | S en.wikipedia.org/wiki/OGN_(TV_channel) |
| OGN publishes itself | OGN scheduled AI-upscaled StarLeague release from Feb 24 (2025), 1999 Korea Open to 2012 TVing Starleague; official YouTube playlists are the source of our 108 M1 copies | S tl.net thread 635889 (403 to fetch; via search snippet); V repo catalog |
| MBCGame | Channel ended 2012-01-31; Wikipedia names MBC Plus Media as owner; archive holder not stated | S en.wikipedia.org/wiki/MBC_Game |
| Takedown precedent | No documented takedown of a BW VOD archive by OGN/MBC found. Related: YouTube terminated Jon747 (2010) after repeated third-party copyright claims (~6,000 videos; posters said OGN/MBC had not complained, Gretech/WCG had); 2014 forum post says OGN VODs are subscriber-only and OGN removes free uploads (LoL, not BW); 2021 BW uploader got strikes (not OGN/MBC) | S tl.net, LoL forums (U accuracy) |
| IA | See 2a: takedown, repeat-infringer termination, "preserve at-risk" rule | V |
| Not researched | Korean law/notice procedure, 17 USC 108 library exception (likely not available to an individual-run site), statutory damages | U |

Practical reading: the most dangerous act is uploading broadcast footage the owner does not hold rights to into a public bucket tied to the owner's name. Linking to OGN's own YouTube is lowest risk. Rights holders have so far tolerated fan copies, but tolerance is not permission.

## 4. Recommendation

### 4a. Tiers

| Tier | Holds | Where | Public? | Cost (monthly) |
|---|---|---|---|---|
| L0 link | Anything still hosted by rights holder (OGN official 480p + AI upscale) | URL in catalog only | Public link | $0 |
| M master (private) | Original files as found, incl. our own yt-dlp copy of L0 items (insurance against channel deletion) | **B2 private bucket** + 1 local drive (second copy) | **No** | $6.95/TB |
| A access (public, gated) | Only footage with no live official copy, or with written permission from the rights holder | **R2 custom domain, faststart MP4**; no Stream/Mux | Yes | $18.5/TB, egress $0 |
| T torrent (optional) | Same access files, web-seeded from R2 | Own `.torrent`/magnet; IA auto-torrent only where IA hosts | Yes | ~$0 |
| IA | Public-domain/commentary audio/items IA's policy accepts, and lost footage shown as removed | archive.org via `internetarchive` | Yes | $0 |
| C catalog | Metadata + media records | Git | Yes | $0 |

Why: Stream ($4.7k/mo) and Mux ($2.8k/mo) at mid corpus are 16-27x R2 and lock content in (no exact-original download). B2 + Cloudflare proxy is cheap but sits on the CDN-video clause. Bunny CDN over B2/Bunny Storage is the fallback if R2 terms bite ($0.005-0.01/GB).

### 4b. Costs (storage + delivery; masters on B2, access on R2)

| | Year 1 (~5 TB: 3 M + 2 A) | Full mid (22 TB: 12.5 M + 9.3 A) | Full high (72 TB: 46 M + 25.5 A) |
|---|---|---|---|
| B2 masters | $21 | $87 | $323 |
| R2 access | $37 | $173 | $472 |
| Delivery 5 TB/mo | $0 | $0 | $0 |
| Delivery 50 TB/mo | $0 (ops ~$5-10, U) | $0 (ops ~$5-10, U) | $0 (ops ~$5-10, U) |
| **Total / month** | **~$58 (~$700/yr)** | **~$260 (~$3.1k/yr)** | **~$795 (~$9.5k/yr)** |
| Plus | second local drive: one-time, price not researched | | |

Link-only items (L0) cut the access column; if half the access set is covered by OGN links, subtract ~half of the R2 line. IA items remove their share entirely. Restores from B2 beyond 3x stored/mo cost $0.01/GB (rare).

### 4c. Decisions for owner

| # | Decision | Default I'd take |
|---|---|---|
| 1 | Public hosting of broadcast footage at all | No: public tier A only for unavailable footage or permissioned; ask OGN (OP.GG) and MBC Plus Media first |
| 2 | Spec §6 Tier 2 "archive.org + torrents" | Replace with tier table above (IA policy conflicts, section 2a) |
| 3 | Register a DMCA agent ($6/3 yrs) before accepting contributor-hosted files | Yes, before M3 launches uploads |
| 4 | Who is "the owner" on public files | Org/pseudonymous bucket account separate from personal identity (U on effectiveness) |
| 5 | Confirm Cloudflare R2 video on custom domain at 50 TB/mo in writing | Open a support ticket first |

### 4d. Catalog schema: media-file record

Today a game's `copies[]` embeds `url, kind, resolution, fps, grade` and nothing host-independent. Add a **media** entity, one YAML per file at `catalog/media/<sha256>.yaml`; copies and restorations reference it by hash. Moving a file between hosts then edits `mirrors[]` only.

| Field | Why |
|---|---|
| `id` = `sha256:<hex>` (content hash; also store `md5`/`sha1` if a host reports them) | host-independent identity, dedupe, integrity check after a move |
| `role`: `master` \| `access` \| `audio` \| `lossless-intermediate` \| `thumbnail` | spec §3.1 never confuse master/access |
| `derived_from`: media id, `restoration` ref + pipeline version, `enhancements[]` | spec §3.2 ledger |
| `bytes`, `duration_s`, `container`, `video_codec`, `audio_codec`, `width`, `height`, `fps`, `bitrate`, `audio_tracks[{lang, kind: broadcast\|commentary}]` | measure real GB/h; pick access vs master; budget |
| `source_copy`: catalog copy id (existing `url`/`kind`/`grade`) | provenance of masters |
| `segments[]`: `{game, start_s, end_s}` | spec §5 SourceSegment (one file, many games) |
| `mirrors[]`: `{host: b2\|r2\|ia\|torrent\|url\|local, locator, public: bool, status: live\|dead\|takedown\|unchecked, checked_at}` | lets hosts move/die without breaking the catalog |
| `torrent`: `{infohash_v1, infohash_v2, webseeds[]}` | optional |
| `rights`: `{status: unknown\|permitted\|link-only\|takedown-received, basis, notice_ref, date}` | gates whether a mirror may be `public: true`; validator rule: `public` mirror requires `rights.status` in `permitted` |
| `added`, `added_by`, `notes` | contributor audit |

Storage key convention: `sha256/<aa>/<hash>.<ext>` on every S3-like host so a move is `rclone copy` with the same key. Validator checks: hash format, every `role: access` has `duration_s`, every public mirror has permitting `rights`, at least 2 non-`dead` mirrors for masters (3-2-1).

## Sources (all fetched 2026-12-10)

- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/ ; limits: /r2/platform/limits/ ; public buckets: /r2/buckets/public-buckets/
- Cloudflare Stream: https://developers.cloudflare.com/stream/pricing/ , /stream/faq/
- Cloudflare terms: https://www.cloudflare.com/service-specific-terms-application-services/ , https://www.cloudflare.com/service-specific-terms-developer-platform/
- Backblaze: https://www.backblaze.com/cloud-storage/pricing , .../transaction-pricing , https://www.backblaze.com/docs/cloud-storage-deliver-public-backblaze-b2-content-through-cloudflare-cdn , https://www.backblaze.com/company/policy/terms-of-service (summary only)
- Bunny: https://bunny.net/pricing/ , /pricing/storage/ , /pricing/stream/ , /acceptable-use/
- Mux: https://www.mux.com/pricing , https://www.mux.com/docs/guides/video/stream-video-files
- archive.org help: https://help.archive.org/help/uploading-tips/ , /uploading-troubleshooting/ , /uploading-what-is-not-ok-or-not-ok-to-upload/ , /movies-and-videos-a-basic-guide/ , /rights/ , /archive-bittorrent/ ; https://archive.org/developers/ias3.html ; https://archive.org/developers/internetarchive/cli.html
- WebTorrent FAQ: https://webtorrent.io/faq
- 17 USC 512: https://www.law.cornell.edu/uscode/text/17/512 ; DMCA agent fee: https://www.copyright.gov/dmca-directory/faq.html
- Blizzard Video Policy: https://www.blizzard.com/en-us/legal/dd76b654-f2c4-4aaa-ba49-ca3122de2376/blizzard-video-policy
- Secondary: Wikipedia OGN (TV channel), MBC Game, Ongamenet Starleague, MBCGame StarCraft League, StarCraft Proleague; gosugamers.net/news/15528; tl.net threads 158209 (Jon747), 635889 (OGN upscale); server-test summaries (Hunley v. Instagram, Nicklen v. Sinclair).
