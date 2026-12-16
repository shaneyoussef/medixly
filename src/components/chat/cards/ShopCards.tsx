"use client";

import { useState } from "react";
import { strings } from "@/lib/i18n/strings";
import { formatShopPrice, matchProducts, shopifyImageUrl, type ShopProduct } from "@/lib/shop/match";
import { loadShopShelf, type ShopShelfResponse } from "@/lib/shop/shelf";
import { ServiceCardFrame } from "./ServiceCardFrame";
import { fieldClass, primaryClass } from "./ui";

const SHOWN = 8;

export function ShopCards({
  openingNote,
  onDiscard,
}: {
  openingNote: string;
  onDiscard: () => void;
}) {
  const [query, setQuery] = useState(openingNote);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [shelf, setShelf] = useState<ShopShelfResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function search(nextQuery: string, force = false) {
    const trimmed = nextQuery.trim();
    setSubmitted(trimmed);
    setFailed(false);
    if (trimmed.length === 0) {
      setShelf(null);
      return;
    }
    setLoading(true);
    try {
      setShelf(await loadShopShelf(force));
    } catch {
      setShelf(null);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  const results =
    shelf && submitted && !shelf.unavailable && !failed ? matchProducts(shelf.products, submitted) : [];
  const visible = results.slice(0, SHOWN);
  const settled = Boolean(shelf && submitted && !loading && !failed && !shelf.unavailable);

  return (
    <ServiceCardFrame serviceId="SHOP" phase="input" active onDiscard={onDiscard}>
      <h4 className="text-sm font-semibold">{strings.shop.title}</h4>
      <p className="mt-1 text-foreground-muted">{strings.shop.body}</p>
      {openingNote.length > 0 && (
        <p className="mt-3 rounded-2xl bg-surface-muted px-3 py-2">
          <span className="block text-xs font-medium text-foreground-muted">{strings.shop.yourNote}</span>
          {openingNote}
        </p>
      )}
      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          void search(query);
        }}
      >
        <label className="min-w-0 flex-1">
          <span className="sr-only">{strings.shop.placeholder}</span>
          <input
            data-testid="otc-query"
            value={query}
            maxLength={80}
            placeholder={strings.shop.placeholder}
            className={fieldClass}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <button type="submit" data-testid="otc-search" className={primaryClass} disabled={loading}>
          {strings.shop.search}
        </button>
      </form>

      {submitted !== null && submitted.length === 0 && (
        <p className="mt-3 text-foreground-muted" data-testid="otc-need-query">
          {strings.shop.needQuery}
        </p>
      )}
      {loading && (
        <p className="mt-3 text-foreground-muted" data-testid="otc-searching">
          {strings.shop.searching}
        </p>
      )}
      {(failed || shelf?.unavailable) && !loading && (
        <p className="mt-3 text-foreground-muted" data-testid="otc-unavailable">
          {strings.shop.unavailable}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void search(query, true)}>
            {strings.shop.retry}
          </button>
        </p>
      )}
      {settled && shelf && !shelf.configured && (
        <p className="mt-3 text-foreground-muted" data-testid="otc-not-connected">
          {strings.shop.notConnected}
        </p>
      )}
      {settled && shelf?.configured && shelf.products.length === 0 && (
        <p className="mt-3 text-foreground-muted" data-testid="otc-empty-shelf">
          {strings.shop.emptyShelf}
        </p>
      )}
      {settled && shelf?.configured && shelf.products.length > 0 && results.length === 0 && (
        <p className="mt-3 text-foreground-muted" data-testid="otc-none">
          {strings.shop.none}
        </p>
      )}
      {visible.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2" data-testid="otc-results">
          {visible.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </ul>
      )}
    </ServiceCardFrame>
  );
}

function ProductCard({ product }: { product: ShopProduct }) {
  const image = shopifyImageUrl(product.image);
  const price = formatShopPrice(product.price, product.currency);

  return (
    <li data-testid="otc-product" className="flex gap-3 rounded-2xl border border-line p-3">
      {image && (
        // eslint-disable-next-line @next/next/no-img-element -- address is limited to Shopify's image host
        <img src={image} alt={product.imageAlt} className="size-16 shrink-0 rounded-lg object-cover" />
      )}
      <div className="min-w-0">
        <p className="font-medium">{product.title}</p>
        {product.productType.length > 0 && (
          <p className="text-xs text-foreground-muted">{product.productType}</p>
        )}
        {price.length > 0 && <p className="mt-1">{price}</p>}
        {!product.available && <p className="text-xs text-foreground-muted">{strings.shop.soldOut}</p>}
      </div>
    </li>
  );
}
