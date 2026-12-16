/**
 * Match a patient's search against the pharmacy shelf.
 *
 * The shelf is the pharmacist's Shopify allowlist. A hit means the product
 * name, brand, type, or tag already contains the words they typed. This is
 * not a recommender: a symptom that is not written on a product finds nothing.
 * The search text stays in the browser. Nothing here writes it down.
 */

export const MAX_SHOP_QUERY = 80;

export interface ShopProduct {
  readonly id: string;
  readonly title: string;
  readonly vendor: string;
  readonly productType: string;
  readonly tags: readonly string[];
  readonly price: string;
  readonly currency: string;
  readonly image: string | null;
  readonly imageAlt: string;
  readonly available: boolean;
}

const NOISE = new Set([
  "a", "about", "also", "am", "an", "and", "any", "anything", "are", "at", "be",
  "been", "buy", "can", "carry", "could", "did", "do", "does", "for", "from", "get",
  "got", "has", "have", "hello", "hi", "how", "i", "id", "if", "im", "in", "is", "it",
  "its", "ive", "just", "kind", "like", "looking", "many", "may", "me", "much", "my",
  "need", "of", "on", "one", "or", "order", "please", "sell", "she", "some",
  "something", "sort", "still", "stock", "stuff", "thanks", "that", "the", "there",
  "they", "thing", "things", "this", "to", "want", "was", "we", "were", "what",
  "where", "which", "will", "with", "would", "you", "your",
]);

const SHOPIFY_IMAGE = /^https:\/\/cdn\.shopify\.com\//i;

export function shopifyImageUrl(url: string | null | undefined): string | null {
  if (!url || !SHOPIFY_IMAGE.test(url)) return null;
  return url;
}

function normalise(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function terms(query: string): string[] {
  const all = normalise(query.slice(0, MAX_SHOP_QUERY)).split(" ").filter(Boolean);
  return all.filter((term) => !NOISE.has(term));
}

/**
 * Every remaining word has to appear in the product's name, brand, type, or
 * tags. Extra words narrow the list. A blank search returns nothing, so the
 * shelf is not dumped into the chat before the patient asks.
 */
export function matchProducts(items: readonly ShopProduct[], query: string): ShopProduct[] {
  const wanted = terms(query);
  if (wanted.length === 0) return [];

  return items
    .map((product, index) => {
      const haystack = normalise(
        `${product.title} ${product.vendor} ${product.productType} ${product.tags.join(" ")}`,
      );
      if (!wanted.every((term) => haystack.includes(term))) return null;
      const inTitle = wanted.filter((term) => normalise(product.title).includes(term)).length;
      return { product, index, score: inTitle * 2 + (product.available ? 1 : 0) };
    })
    .filter((hit): hit is { product: ShopProduct; index: number; score: number } => hit !== null)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((hit) => hit.product);
}

export function formatShopPrice(amount: string, currency: string): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return "";
  try {
    return new Intl.NumberFormat("en-CA", { style: "currency", currency }).format(value);
  } catch {
    return "";
  }
}
