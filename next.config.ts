import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev server is advertised as localhost. Browsers that open 127.0.0.1
  // are otherwise blocked from the dev websocket, and the page never hydrates.
  allowedDevOrigins: ["127.0.0.1"],
  // The home page is the Medixly website ("Hang up. Message your pharmacist."), a
  // static page kept in public/landing. The chat app itself lives at /chat. This rewrite serves
  // it locally; on Netlify the same rule lives in netlify.toml, because there
  // public/ files are served by the CDN and this rewrite cannot reach them.
  async rewrites() {
    return [
      { source: "/", destination: "/landing/index.html" },
    ];
  },
};

export default nextConfig;
