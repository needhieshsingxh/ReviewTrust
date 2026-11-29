/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",
  // Local archive scans can exceed the default 30 seconds when comparing two URLs.
  experimental: { proxyTimeout: 120_000 },
  async rewrites() {
    const backend = (process.env.REVIEWTRUST_API_ORIGIN || "http://127.0.0.1:8000").replace(/\/$/, "");
    return [{ source: "/api/reviewtrust/:path*", destination: `${backend}/api/:path*` }];
  },
  async headers() {
    const policies = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "connect-src 'self'",
      "img-src 'self' data: https://m.media-amazon.com https://images-na.ssl-images-amazon.com https://images-eu.ssl-images-amazon.com https://rukminim1.flixcart.com https://rukminim2.flixcart.com https://rukminim3.flixcart.com https://rukminim4.flixcart.com",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ];
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: policies.join("; ") },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};

export default nextConfig;
