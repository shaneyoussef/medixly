import "server-only";

import { shopifyImageUrl, type ShopProduct } from "./match";

/**
 * The products a patient may see in chat.
 *
 * The collection handle is pinned here. A new Shopify product stays invisible
 * until a pharmacist adds it to that collection. This route never receives the
 * patient's search text: the browser matches the shelf after it arrives.
 */

const MAX_CATALOGUE = 250;
const PAGE = 50;
const CACHE_MS = 60_000;

const DOMAIN = () => process.env.SHOPIFY_SHOP_DOMAIN ?? "";
const TOKEN = () => process.env.SHOPIFY_STOREFRONT_TOKEN ?? "";
const API_VERSION = () => process.env.SHOPIFY_API_VERSION || "2025-01";
const COLLECTION = () => process.env.SHOPIFY_CHAT_COLLECTION || "chat-eligible";

export interface ShopShelf {
  readonly configured: boolean;
  readonly products: readonly ShopProduct[];
}

interface Money {
  amount: string;
  currencyCode: string;
}

interface CatalogueNode {
  id: string;
  title: string;
  vendor: string | null;
  productType: string | null;
  tags: string[];
  availableForSale: boolean;
  featuredImage: { url: string; altText: string | null } | null;
  variants: { nodes: Array<{ availableForSale: boolean; price: Money }> };
}

interface CatalogueResponse {
  collection: {
    products: {
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      nodes: CatalogueNode[];
    };
  } | null;
}

const CATALOGUE_QUERY = `
  query ChatCatalogue($handle: String!, $first: Int!, $after: String) {
    collection(handle: $handle) {
      products(first: $first, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          title
          vendor
          productType
          tags
          availableForSale
          featuredImage { url altText }
          variants(first: 1) {
            nodes {
              availableForSale
              price { amount currencyCode }
            }
          }
        }
      }
    }
  }`;

let cache: { at: number; shelf: ShopShelf } | null = null;

function clip(value: string, max: number): string {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function toProduct(node: CatalogueNode): ShopProduct | null {
  const variant = node.variants.nodes[0];
  const title = clip(node.title ?? "", 180);
  const price = variant?.price.amount ?? "";
  const currency = clip(variant?.price.currencyCode ?? "", 8);
  if (!variant || !node.id || !title || !/^\d+(\.\d+)?$/.test(price) || !/^[A-Z]{3}$/.test(currency)) {
    return null;
  }
  return {
    id: clip(node.id, 120),
    title,
    vendor: clip(node.vendor ?? "", 80),
    productType: clip(node.productType ?? "", 80),
    tags: (node.tags ?? []).map((tag) => clip(tag, 40)).filter(Boolean).slice(0, 20),
    price,
    currency,
    image: shopifyImageUrl(node.featuredImage?.url),
    imageAlt: clip(node.featuredImage?.altText || title, 180),
    available: node.availableForSale && variant.availableForSale,
  };
}

async function storefront<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const domain = DOMAIN();
  const token = TOKEN();
  const response = await fetch(`https://${domain}/api/${API_VERSION()}/graphql.json`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Shopify-Storefront-Access-Token": token,
    },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Shopify Storefront API ${response.status}`);
  }
  const body = (await response.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (body.errors?.length) {
    throw new Error("Shopify Storefront API rejected the catalogue query");
  }
  if (!body.data) {
    throw new Error("Shopify Storefront API returned no catalogue");
  }
  return body.data;
}

async function fetchAllowlist(): Promise<ShopProduct[]> {
  const items: ShopProduct[] = [];
  let after: string | null = null;
  const handle = COLLECTION();

  while (items.length < MAX_CATALOGUE) {
    const data: CatalogueResponse = await storefront(CATALOGUE_QUERY, {
      handle,
      first: PAGE,
      after,
    });
    const collection = data.collection;
    if (!collection) {
      console.error(`[shop] collection "${handle}" is not published to this token`);
      break;
    }
    for (const node of collection.products.nodes) {
      const product = toProduct(node);
      if (product) items.push(product);
      if (items.length >= MAX_CATALOGUE) break;
    }
    if (!collection.products.pageInfo.hasNextPage) break;
    after = collection.products.pageInfo.endCursor;
    if (!after) break;
  }

  return items;
}

/** The allowlist, or an empty shelf when the store is not connected. */
export async function loadAllowlist(): Promise<ShopShelf> {
  if (!DOMAIN() || !TOKEN()) {
    return { configured: false, products: [] };
  }
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.shelf;

  const shelf: ShopShelf = { configured: true, products: await fetchAllowlist() };
  cache = { at: Date.now(), shelf };
  return shelf;
}
