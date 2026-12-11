import type { MetadataRoute } from "next";

// Lets players add the league to their phone's home screen like an app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Connect League Golf",
    short_name: "CLG",
    description: "Connect League Golf at Hidden Lake Golf Club.",
    start_url: "/",
    display: "standalone",
    background_color: "#0b2a1f",
    theme_color: "#0b2a1f",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
