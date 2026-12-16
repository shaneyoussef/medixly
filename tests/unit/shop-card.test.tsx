import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ShopCards } from "@/components/chat/cards/ShopCards";
import { resetShopShelfCache } from "@/lib/shop/shelf";

afterEach(() => {
  cleanup();
  resetShopShelfCache();
  vi.unstubAllGlobals();
});

const claritin = {
  id: "gid://shopify/Product/1",
  title: "Claritin Allergy 24-Hour, 10 Tablets",
  vendor: "Claritin",
  productType: "Allergy and Sinus",
  tags: ["allergy"],
  price: "11.49",
  currency: "CAD",
  image: "https://cdn.shopify.com/s/files/claritin.jpg",
  imageAlt: "Claritin box",
  available: true,
};

function shelf(body: unknown, ok = true) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      expect(String(url)).toBe("/api/shop/products");
      expect(String(url)).not.toContain("claritin");
      expect(String(url)).not.toContain("heartburn");
      return { ok, json: async () => body };
    }),
  );
}

describe("OTC product cards", () => {
  it("shows matching products from the shelf after a search", async () => {
    shelf({ configured: true, products: [claritin] });
    const user = userEvent.setup();
    render(<ShopCards openingNote="" onDiscard={() => undefined} />);

    await user.type(screen.getByTestId("otc-query"), "Claritin");
    await user.click(screen.getByTestId("otc-search"));

    const product = await screen.findByTestId("otc-product");
    expect(product).toHaveTextContent("Claritin Allergy 24-Hour, 10 Tablets");
    expect(product).toHaveTextContent("Allergy and Sinus");
    expect(product).toHaveTextContent("11.49");
    expect(product.querySelector("img")).toHaveAttribute("src", claritin.image);
    expect(screen.getByTestId("not-submitted-badge")).toBeInTheDocument();
  });

  it("says the shop is not connected and does not invent a product", async () => {
    shelf({ configured: false, products: [] });
    const user = userEvent.setup();
    render(<ShopCards openingNote="" onDiscard={() => undefined} />);

    await user.type(screen.getByTestId("otc-query"), "allergy");
    await user.click(screen.getByTestId("otc-search"));

    expect(await screen.findByTestId("otc-not-connected")).toHaveTextContent(/not connected/i);
    expect(screen.queryByTestId("otc-product")).not.toBeInTheDocument();
  });
});
