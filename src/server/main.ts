import { fileURLToPath } from 'node:url';
import { DEFAULT_PORT } from '../contracts/protocol.js';
import { portSchema } from '../contracts/schemas.js';
import { createApplication } from './application.js';
import { AppError } from './errors.js';
import { createHttpServer } from './http.js';
import { openBrowser, reportStartup } from './startup.js';

const parsed = portSchema.safeParse(process.env.FLOWSLATE_PORT ?? DEFAULT_PORT);
if (!parsed.success) {
  reportStartup('PORT_INVALID');
  process.exitCode = 1;
} else {
  try {
    let listeningUrl = '';
    const server = createHttpServer({
      webRoot: fileURLToPath(new URL('../web/', import.meta.url)),
      api: await createApplication(fileURLToPath(new URL('../../', import.meta.url))),
      onOrphanedLogin: () => {
        if (listeningUrl) openBrowser(listeningUrl);
      },
    });
    server.once('error', () => {
      reportStartup('PORT_BUSY');
      process.exitCode = 1;
    });
    server.listen(parsed.data, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address !== 'string') {
        listeningUrl = `http://127.0.0.1:${address.port}`;
        console.log(listeningUrl);
        openBrowser(listeningUrl);
      }
    });
  } catch (error) {
    reportStartup(
      error instanceof AppError && error.code === 'CONFIG_INVALID'
        ? 'CONFIG_INVALID'
        : 'START_FAILED',
    );
    process.exitCode = 1;
  }
}
