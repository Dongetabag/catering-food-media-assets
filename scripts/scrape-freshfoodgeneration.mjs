import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const sourceRoot = path.join(repoRoot, "sources/freshfoodgeneration.com");
const baseUrl = "https://www.freshfoodgeneration.com";
const userAgent =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/125 Safari/537.36";

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function extFromUrl(url) {
  const parsed = new URL(url);
  const base = path.basename(parsed.pathname);
  const match = base.match(/\.(jpe?g|png|gif|webp|svg|avif)$/i);
  return match ? match[1].toLowerCase().replace("jpeg", "jpg") : "jpg";
}

async function fetchJson(url) {
  const response = await fetch(url, { headers: { "user-agent": userAgent } });
  if (!response.ok) {
    throw new Error(`${url} returned ${response.status}`);
  }
  return response.json();
}

async function downloadImage(url, destination) {
  const response = await fetch(url, { headers: { "user-agent": userAgent } });
  if (!response.ok) {
    throw new Error(`${url} returned ${response.status}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  await writeFile(destination, buffer);
  return {
    url,
    path: path.relative(repoRoot, destination),
    bytes: buffer.length,
    contentType: response.headers.get("content-type"),
  };
}

async function scrapeCollections() {
  const outDir = path.join(sourceRoot, "collections");
  await mkdir(outDir, { recursive: true });
  const data = await fetchJson(`${baseUrl}/collections.json`);
  const assets = [];

  for (const collection of data.collections) {
    if (!collection.image?.src) continue;
    const filename = `${slugify(collection.handle || collection.title)}.${extFromUrl(collection.image.src)}`;
    const destination = path.join(outDir, filename);
    try {
      const asset = await downloadImage(collection.image.src, destination);
      assets.push({
        ...asset,
        collectionTitle: collection.title,
        collectionHandle: collection.handle,
        kind: "collection-cover",
      });
    } catch (error) {
      assets.push({
        url: collection.image.src,
        collectionTitle: collection.title,
        collectionHandle: collection.handle,
        kind: "collection-cover",
        error: error.message,
      });
    }
  }

  return assets;
}

async function scrapeProducts() {
  const outDir = path.join(sourceRoot, "products");
  await mkdir(outDir, { recursive: true });
  const data = await fetchJson(`${baseUrl}/products.json?limit=250`);
  const assets = [];

  for (const product of data.products) {
    const productSlug = slugify(product.handle || product.title);
    for (let index = 0; index < product.images.length; index += 1) {
      const image = product.images[index];
      const suffix = product.images.length > 1 ? `-${index + 1}` : "";
      const filename = `${productSlug}${suffix}.${extFromUrl(image.src)}`;
      const destination = path.join(outDir, filename);
      try {
        const asset = await downloadImage(image.src, destination);
        assets.push({
          ...asset,
          productTitle: product.title,
          productHandle: product.handle,
          productType: product.product_type,
          tags: product.tags,
          imageIndex: index + 1,
          kind: "product-image",
        });
      } catch (error) {
        assets.push({
          url: image.src,
          productTitle: product.title,
          productHandle: product.handle,
          imageIndex: index + 1,
          kind: "product-image",
          error: error.message,
        });
      }
    }
  }

  return { assets, productCount: data.products.length };
}

function shopifyImageKey(url) {
  const parsed = new URL(url);
  const baseName = path.basename(parsed.pathname).replace(/\.[^.]+$/, "");
  return baseName.replace(/(?:[-_]\d+x\d+|\d+x(?:\d+x)?)+$/i, "");
}

function shopifyImageWidth(url) {
  const parsed = new URL(url);
  const baseName = path.basename(parsed.pathname).replace(/\.[^.]+$/, "");
  const match = baseName.match(/(?:^|[-_])(\d+)x(\d+)?$/i);
  if (!match) return 99999;
  return Number(match[1]);
}

function pickBestShopifyUrls(urls) {
  const bestByKey = new Map();
  for (const rawUrl of urls) {
    const url = rawUrl.startsWith("//") ? `https:${rawUrl}` : rawUrl;
    const key = shopifyImageKey(url);
    const width = shopifyImageWidth(url);
    const current = bestByKey.get(key);
    if (!current || width > current.width) {
      bestByKey.set(key, { url, width });
    }
  }
  return [...bestByKey.values()].map((entry) => entry.url);
}

async function scrapeSitePages() {
  const outDir = path.join(sourceRoot, "pages");
  await mkdir(outDir, { recursive: true });
  const pages = ["/", "/collections", "/pages/about-us", "/pages/catering"];
  const assetPattern =
    /(?:https?:)?\/\/[^"'()\s<>]+?\/cdn\/shop\/(?:files|collections)\/[^"'()\s<>]+?\.(?:png|jpe?g|gif|webp)(?:\?[^"'()\s<>]*)?/gi;
  const assets = [];
  const seen = new Set();

  for (const pagePath of pages) {
    const pageUrl = `${baseUrl}${pagePath}`;
    const response = await fetch(pageUrl, { headers: { "user-agent": userAgent } });
    const html = await response.text();
    const matches = pickBestShopifyUrls(html.match(assetPattern) || []);

    for (const url of matches) {
      if (seen.has(url)) continue;
      seen.add(url);

      const pageSlug = slugify(pagePath.replace(/\//g, "-") || "home");
      const baseName = path.basename(new URL(url).pathname);
      const filename = `${pageSlug}--${slugify(baseName.replace(/\.[^.]+$/, ""))}.${extFromUrl(url)}`;
      const destination = path.join(outDir, filename);

      try {
        const asset = await downloadImage(url, destination);
        assets.push({
          ...asset,
          pagePath,
          pageUrl,
          kind: "page-asset",
        });
      } catch (error) {
        assets.push({
          url,
          pagePath,
          pageUrl,
          kind: "page-asset",
          error: error.message,
        });
      }
    }
  }

  return assets;
}

const [collectionAssets, productResult, pageAssets] = await Promise.all([
  scrapeCollections(),
  scrapeProducts(),
  scrapeSitePages(),
]);

const manifest = {
  source: baseUrl,
  fetchedAt: new Date().toISOString(),
  summary: {
    collections: collectionAssets.filter((a) => !a.error).length,
    products: productResult.productCount,
    productImages: productResult.assets.filter((a) => !a.error).length,
    pageAssets: pageAssets.filter((a) => !a.error).length,
    totalBytes:
      [...collectionAssets, ...productResult.assets, ...pageAssets]
        .filter((a) => a.bytes)
        .reduce((sum, a) => sum + a.bytes, 0),
  },
  collections: collectionAssets,
  products: productResult.assets,
  pages: pageAssets,
};

const manifestPath = path.join(sourceRoot, "media-manifest.json");
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`Wrote manifest: ${manifestPath}`);
console.log(
  `Downloaded ${manifest.summary.collections} collection covers, ${manifest.summary.productImages} product images, ${manifest.summary.pageAssets} page assets (${manifest.summary.totalBytes} bytes total)`,
);
