import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/topics", "/experts", "/posts/"],
        disallow: ["/admin", "/api/", "/profile", "/submit", "/auth/"],
      },
    ],
  };
}
