import { loadAllowlist } from "@/lib/shop/catalogue";

/**
 * The pharmacist's allowlist. The patient's search is not a parameter:
 * matching happens in the browser, so a condition never reaches this route.
 */
export async function GET() {
  try {
    const shelf = await loadAllowlist();
    return Response.json(shelf);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "shop catalogue failed");
    return Response.json({ configured: true, products: [] }, { status: 502 });
  }
}
