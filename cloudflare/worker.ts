/**
 * The entry point of the Cloudflare test site. Everything is handed to the
 * Next.js app that OpenNext builds, with three additions:
 *
 * - `/` shows the website. Cloudflare serves public/ files itself, so the
 *   rewrite in next.config.ts cannot reach the page (Netlify has the same
 *   rule in netlify.toml).
 * - The website carries a "Test version" strip, because its details are not
 *   final and the database holds invented data only.
 * - Search engines are asked not to list any page.
 */
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- the file exists only after a build
// @ts-ignore: written by `opennextjs-cloudflare build`
import app from "../.open-next/worker.js";

interface Env {
  ASSETS: { fetch(input: Request | URL | string): Promise<Response> };
}

const TEST_STRIP =
  '<p style="margin:0;padding:8px 16px;background:var(--ink);color:var(--white);' +
  'font:700 14px/1.4 system-ui,sans-serif;text-align:center">' +
  "Test version. Please do not enter real health information.</p>";

const worker = {
  async fetch(request: Request, env: Env, ctx: unknown): Promise<Response> {
    const url = new URL(request.url);
    const isWebsite =
      url.pathname === "/" && (request.method === "GET" || request.method === "HEAD");

    let response: Response = isWebsite
      ? await env.ASSETS.fetch(new URL("/landing/index.html", url))
      : await app.fetch(request, env, ctx);

    if (isWebsite && response.ok) {
      const html = await response.text();
      response = new Response(html.replace(/<body[^>]*>/, (body) => body + TEST_STRIP), {
        status: response.status,
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" },
      });
    }

    const labelled = new Response(response.body, response);
    labelled.headers.set("X-Robots-Tag", "noindex, nofollow");
    return labelled;
  },
};

export default worker;
