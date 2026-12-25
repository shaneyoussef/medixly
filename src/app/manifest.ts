import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Medixly",
    short_name: "Medixly",
    description: "Your pharmacy, in one conversation.",
    start_url: "/chat",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#a9cff7",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
