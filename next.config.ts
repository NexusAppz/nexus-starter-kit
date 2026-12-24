import type { NextConfig } from 'next';

// すべてのページを、ほかのサイトの iframe の中に入れさせない(クリックジャッキングを防ぐ)
const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};

export default nextConfig;
