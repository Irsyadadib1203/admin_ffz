const apiProxyTarget = process.env.API_PROXY_TARGET?.trim().replace(/\/+$/, "");

if (apiProxyTarget && !/^https?:\/\//i.test(apiProxyTarget)) {
  throw new Error("API_PROXY_TARGET must be an absolute HTTP(S) URL");
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  async rewrites() {
    // The admin and API use different registrable domains. Proxying admin API
    // traffic through the admin origin keeps the HttpOnly session cookie
    // first-party, so it is not subject to third-party-cookie restrictions.
    if (!apiProxyTarget) return [];

    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiProxyTarget}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
