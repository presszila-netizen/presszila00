import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { accountsBasePath } from '../accounts/path.mjs';
import { serveSite } from './site-handler.mjs';

const port = Number(process.env.PORT || 3000);
const accountsHosts = new Set([
  'accounts.presszila.com',
  'qc17fwi9cb.preview.c40.airoapp.ai',
]);
let handleAccounts;
const server = http.createServer((request, response) => {
  const path = (request.url || '/').split('?', 1)[0];
  if (path === '/' && (request.method === 'GET' || request.method === 'HEAD')) {
    const hostHeaders = [request.headers.host, request.headers['x-forwarded-host']];
    const accountsHost = hostHeaders.some(header =>
      typeof header === 'string' && accountsHosts.has(header.split(',')[0].trim().split(':')[0].toLowerCase())
    );
    if (accountsHost) {
      response.writeHead(302, { Location: accountsBasePath + '/admin', 'Cache-Control': 'no-store' });
      return response.end();
    }
  }
  if (handleAccounts && (path === accountsBasePath || path.startsWith(accountsBasePath + '/'))) {
    return handleAccounts(request, response).catch(() => {
      console.error('Accounts could not handle the request.');
      if (!response.headersSent) response.writeHead(500, { 'Cache-Control': 'no-store' });
      response.end();
    });
  }
  return serveSite(request, response);
});

if (!process.argv.includes('--site-only')) {
  process.env.NODE_ENV = 'production';
  const { default: next } = await import('next');
  const dir = fileURLToPath(new URL('../accounts/', import.meta.url));
  const app = next({ dir, dev: false, hostname: '0.0.0.0', port, httpServer: server });
  await app.prepare();
  handleAccounts = app.getRequestHandler();
}
server.listen(port, '0.0.0.0', () => console.log(`PRESSZILA website listening on port ${port}`));
