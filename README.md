# Catering Food Media Assets

Reference media library for a Jamaican catering website build. Images are scraped from public catering company sites for menu inspiration and placeholder content. Replace with on-brand photography before launch.

## Sources

| Site | Path | Status |
| --- | --- | --- |
| [Fresh Food Generation](https://www.freshfoodgeneration.com/collections) | `sources/freshfoodgeneration.com/` | scraped |

## Layout

```
sources/
  freshfoodgeneration.com/
    collections/     # collection cover photos
    products/        # menu item / product photos
    pages/           # hero and inline page assets
    media-manifest.json
scripts/
  scrape-freshfoodgeneration.mjs
```

## Re-scrape Fresh Food Generation

```bash
node scripts/scrape-freshfoodgeneration.mjs
```

The manifest records source URLs, local paths, product titles, and byte counts for traceability.

## Usage notes

- These files are reference assets only — not licensed for production use without replacement or permission.
- Future source sites should get their own folder under `sources/`.
- Video source files will be added in a follow-up pass.
