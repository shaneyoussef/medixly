import { describe, expect, it } from "vitest";
import { formatShopPrice, matchProducts, shopifyImageUrl, type ShopProduct } from "@/lib/shop/match";

function product(
  title: string,
  vendor: string,
  productType: string,
  extras: Partial<ShopProduct> = {},
): ShopProduct {
  return {
    id: title,
    title,
    vendor,
    productType,
    tags: [],
    price: "11.49",
    currency: "CAD",
    image: null,
    imageAlt: title,
    available: true,
    ...extras,
  };
}

const shelf: ShopProduct[] = [
  product("Claritin Allergy 24-Hour, 10 Tablets", "Claritin", "Allergy and Sinus"),
  product("Claritin Allergy 24-Hour, 20 Tablets", "Claritin", "Allergy and Sinus", { price: "22.99" }),
  product("Aerius Desloratadine Tablets USP 5 mg - 40 Tablets", "Aerius", "Allergy and Sinus", {
    available: false,
  }),
  product("Tums Extra Strength", "Tums", "Stomach", { tags: ["heartburn"] }),
  product("Breathe Right Nasal Strips, Extra Strength - 8 Strips", "Breathe", "Allergy and Sinus"),
];

describe("OTC shelf matching", () => {
  it("finds a product by name and narrows when more words are added", () => {
    expect(matchProducts(shelf, "claritin").map((item) => item.title)).toHaveLength(2);
    expect(matchProducts(shelf, "claritin 20 tablets")).toEqual([
      expect.objectContaining({ title: "Claritin Allergy 24-Hour, 20 Tablets" }),
    ]);
  });

  it("matches a condition only when the product is already labelled with it", () => {
    expect(matchProducts(shelf, "heartburn").map((item) => item.title)).toEqual(["Tums Extra Strength"]);
    expect(matchProducts(shelf, "allergy").length).toBeGreaterThan(0);
    expect(matchProducts(shelf, "itchy eyes")).toEqual([]);
  });

  it("does not invent a near match or dump the shelf for an empty search", () => {
    expect(matchProducts(shelf, "ibuprofen")).toEqual([]);
    expect(matchProducts(shelf, "")).toEqual([]);
    expect(matchProducts(shelf, "please")).toEqual([]);
  });

  it("ranks an in-stock product ahead of a sold-out one", () => {
    const found = matchProducts(shelf, "allergy");
    expect(found.at(-1)?.available).toBe(false);
  });

  it("keeps product pictures on Shopify's image host", () => {
    expect(shopifyImageUrl("https://cdn.shopify.com/s/files/claritin.jpg")).toMatch(/cdn\.shopify\.com/);
    expect(shopifyImageUrl("https://example.com/pixel.gif")).toBeNull();
    expect(formatShopPrice("11.49", "CAD")).toContain("11.49");
  });
});
