import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || "https://bob-cli-sigma.vercel.app",
    NEXT_PUBLIC_AUTH_SERVER_URL: process.env.NEXT_PUBLIC_AUTH_SERVER_URL || "https://bob-cli-u2xl.vercel.app",
  },
  async rewrites() {
    const apiUrl =
      process.env.NEXT_PUBLIC_AUTH_SERVER_URL ||
      "https://bob-cli-u2xl.vercel.app";

    return [
      {
        source: "/api/auth/:path*",
        destination: `${apiUrl}/api/auth/:path*`,
      },
    ];
  },
  images: {

    remotePatterns: [

      {
        protocol: "https",
        hostname: "avatars.githubusercontent.com",
      },
    ],
  },
};

export default nextConfig;

