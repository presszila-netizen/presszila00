import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { accountsBasePath } from '../accounts/path.mjs';
import { serveSite } from './site-handler.mjs';

const port = Number(process.env.PORT || 3000);
let handleAccounts;
const server = http.createServer((request, response) => {
  const path = (request.url || '/').split('?', 1)[0];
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
