import { createServer as createViteServer } from 'vite';
import { DEFAULT_PORT } from '../contracts/protocol.js';
import { portSchema } from '../contracts/schemas.js';
import { createApplication } from './application.js';
import { createHttpServer } from './http.js';

const port = portSchema.parse(process.env.FLOWSLATE_PORT ?? DEFAULT_PORT);
const root = process.cwd();
const server = createHttpServer({
  webRoot: `${root}/src/web`,
  api: await createApplication(root),
  developmentMiddleware: (request, response, next) => vite.middlewares(request, response, next),
});
const vite = await createViteServer({
  configFile: `${root}/vite.config.ts`,
  // Keep source modules such as web/api/client.ts outside the real /api namespace.
  base: '/_dev/',
  server: { middlewareMode: true, hmr: { server } },
});
server.on('close', () => {
  void vite.close();
});
server.listen(port, '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address !== 'string') console.log(`http://127.0.0.1:${address.port}`);
});
