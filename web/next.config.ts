import type { NextConfig } from 'next';

const API = process.env.SNARE_API ?? 'http://127.0.0.1:8790';

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  devIndicators: false,
  // gzip would hold back the live event stream; nginx compresses everything else in production
  compress: false,
  // the read-only trap API lives in its own process; the site proxies it under the same origin
  async rewrites() { return [{ source: '/api/:path*', destination: `${API}/api/:path*` }]; },
};

export default nextConfig;
