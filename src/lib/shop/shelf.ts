import { shopifyImageUrl, type ShopProduct } from "./match";

export interface ShopShelfResponse {
  readonly configured: boolean;
  readonly products: readonly ShopProduct[];
  readonly unavailable: boolean;
}

let pending: Promise<ShopShelfResponse> | null = null;

function asProduct(value: unknown): ShopProduct | null {
  if (!value || typeof value !== "object") return null;
  const product = value as Partial<ShopProduct>;
  if (typeof product.id !== "string" || typeof product.title !== "string") return null;
  if (typeof product.price !== "string" || typeof product.currency !== "string") return null;
  return {
    id: product.id,
    title: product.title,
    vendor: typeof product.vendor === "string" ? product.vendor : "",
    productType: typeof product.productType === "string" ? product.productType : "",
    tags: Array.isArray(product.tags) ? product.tags.filter((tag): tag is string => typeof tag === "string") : [],
    price: product.price,
    currency: product.currency,
    image: shopifyImageUrl(typeof product.image === "string" ? product.image : null),
    imageAlt: typeof product.imageAlt === "string" ? product.imageAlt : product.title,
    available: product.available === true,
  };
}

async function fetchShelf(): Promise<ShopShelfResponse> {
  const response = await fetch("/api/shop/products");
  if (!response.ok) {
    return { configured: true, products: [], unavailable: true };
  }
  const body = (await response.json()) as { configured?: unknown; products?: unknown };
  const products = Array.isArray(body.products)
    ? body.products.map(asProduct).filter((product): product is ShopProduct => product !== null)
    : [];
  return { configured: body.configured === true, products, unavailable: false };
}

/** One shelf load per card session. A failed load can be tried again. */
export function loadShopShelf(force = false): Promise<ShopShelfResponse> {
  if (force) pending = null;
  pending ??= fetchShelf().catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}

export function resetShopShelfCache(): void {
  pending = null;
}
