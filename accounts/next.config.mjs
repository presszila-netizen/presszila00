import {accountsBasePath} from './path.mjs';
export default {
  basePath: accountsBasePath,
  poweredByHeader: false,
  experimental: { cpus: 2 },
  async redirects() {
    return [{ source: '/', destination: '/admin', permanent: false }];
  },
  async headers() { return [{ source: '/:path*', headers: [
    { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
    { key: 'Referrer-Policy', value: 'no-referrer' },
    { key: 'X-Content-Type-Options', value: 'nosniff' }
  ] }]; }
};
