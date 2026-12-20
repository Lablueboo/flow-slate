import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { ZodError } from 'zod';
import { intentSchema } from '../contracts/browsing.js';
import {
  API_PREFIX,
  HTTP_LIMITS,
  INSTANCE_HEADER,
  ROUTES,
  TRANSPORT_ERRORS,
  type TransportError,
} from '../contracts/protocol.js';
import { inspectDefinition } from '../core/definition.js';
import type { ApiRoutes } from './application.js';
import { AppError, diagnosticReasons, diagnosticSources, schemaPath } from './errors.js';

export type Middleware = (
  request: IncomingMessage,
  response: ServerResponse,
  next: (error?: unknown) => void,
) => void;

type ServerOptions = {
  webRoot: string;
  developmentMiddleware?: Middleware;
  api?: ApiRoutes;
  onOrphanedLogin?: () => void;
};
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(value));
}
function fail(
  response: ServerResponse,
  status: number,
  error: TransportError,
  cause?: AppError,
): void {
  if (
    status >= 500 ||
    [
      'INVENTORY_INVALID',
      'MICROSOFT_UNAVAILABLE',
      'DOCUMENT_INVALID',
      'CLI_FAILED',
      'INTERNAL_ERROR',
    ].includes(error)
  ) {
    const safeCode = TRANSPORT_ERRORS.includes(error) ? error : 'INTERNAL_ERROR';
    const diagnostic = cause?.diagnostic;
    const source = diagnosticSources.find((value) => value === diagnostic?.source);
    const reason = diagnosticReasons.find((value) => value === diagnostic?.reason);
    const upstream = diagnostic?.upstreamStatus;
    const path = Array.isArray(diagnostic?.path) ? schemaPath(diagnostic.path) : undefined;
    console.error(
      `FlowSlate error code=${safeCode} status=${Number.isInteger(status) && status >= 100 && status <= 599 ? status : 500}${source ? ` source=${source}` : ''}${reason ? ` reason=${reason}` : ''}${path ? ` path=${path}` : ''}${Number.isInteger(upstream) && upstream != null && upstream >= 100 && upstream <= 599 ? ` upstreamStatus=${upstream}` : ''}`,
    );
  }
  json(response, status, { error });
}

function readText(request: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    // Discard excess data rather than retaining it or destroying the response socket.
    request.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes <= HTTP_LIMITS.definitionBytes) chunks.push(chunk);
    });
    request.on('end', () => {
      if (bytes > HTTP_LIMITS.definitionBytes) return resolve(null);
      try {
        resolve(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
      } catch (error) {
        reject(error);
      }
    });
    request.on('error', reject);
    request.on('aborted', () => reject(new Error('REQUEST_ABORTED')));
  });
}

async function staticFile(
  request: IncomingMessage,
  response: ServerResponse,
  webRoot: string,
  pathname: string,
): Promise<void> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    fail(response, 400, 'REQUEST_INVALID');
    return;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) {
    fail(response, 400, 'REQUEST_INVALID');
    return;
  }
  const base = path.resolve(webRoot);
  const file = path.resolve(base, `.${decoded === '/' ? '/index.html' : decoded}`);
  const relative = path.relative(base, file);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    fail(response, 404, 'NOT_FOUND');
    return;
  }
  try {
    const content = await readFile(file);
    response.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': path.extname(file) === '.html' ? 'no-cache' : 'public, max-age=3600',
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR' || code === 'EISDIR')
      fail(response, 404, 'NOT_FOUND');
    else throw error;
  }
}

/** No side effects at import time. Tests use the same HTTP/core implementation. */
export function createHttpServer(options: ServerOptions) {
  const instance = randomUUID();
  let shuttingDown = false;
  let activePosts = 0;
  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 });
  server.on('request', (request: IncomingMessage, response: ServerResponse) => {
    let posting = false;
    const handle = async (): Promise<void> => {
      const origin = `http://127.0.0.1:${request.socket.localPort}`;
      const url = new URL(request.url ?? '/', origin);
      const pathname = url.pathname;
      const isApi = pathname.startsWith(API_PREFIX);
      if (isApi) response.setHeader(INSTANCE_HEADER, instance);
      if (request.headers.host !== new URL(origin).host) {
        fail(response, 403, 'ORIGIN_REJECTED');
        return;
      }
      const requestedInstance = request.headers[INSTANCE_HEADER.toLowerCase()];
      if (isApi) {
        if (requestedInstance !== undefined && requestedInstance !== instance) {
          fail(response, 409, 'SESSION_CHANGED');
          return;
        }
        if (shuttingDown) {
          response.setHeader('Connection', 'close');
          fail(response, 409, 'AUTH_BUSY');
          return;
        }
      }
      const isExit = pathname === ROUTES.exit;
      const route = options.api?.[pathname];
      const method = isExit ? 'POST' : route?.method;
      if (method) {
        if (request.method !== method) {
          fail(response, 405, 'METHOD_NOT_ALLOWED');
          return;
        }
        let body: unknown;
        if (method === 'POST') {
          if (request.headers.origin !== origin) {
            fail(response, 403, 'ORIGIN_REJECTED');
            return;
          }
          if (
            !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(
              request.headers['content-type'] ?? '',
            )
          ) {
            fail(response, 415, 'REQUEST_INVALID');
            return;
          }
          if (isExit && requestedInstance === undefined) {
            fail(response, 409, 'SESSION_CHANGED');
            return;
          }
          if (!isExit) {
            posting = true;
            activePosts++;
          }
          let text: string | null;
          try {
            text = await readText(request);
          } catch {
            fail(response, 400, 'REQUEST_INVALID');
            return;
          }
          if (text === null) {
            fail(response, 413, 'REQUEST_TOO_LARGE');
            return;
          }
          try {
            body = JSON.parse(text);
          } catch {
            fail(response, 400, 'REQUEST_INVALID');
            return;
          }
        }
        if (isExit) {
          intentSchema.parse(body);
          if (shuttingDown || activePosts > 0) throw new AppError('AUTH_BUSY', 409);
          shuttingDown = true;
          response.setHeader('Connection', 'close');
          const close = () => {
            response.off('close', close);
            response.off('finish', close);
            server.close();
          };
          response.once('finish', close);
          response.once('close', close);
          json(response, 200, { ok: true });
        } else if (route) {
          let disconnected = false;
          const onDisconnect = () => {
            disconnected = true;
          };
          if (pathname === ROUTES.login) {
            response.once('close', onDisconnect);
            request.socket.once('close', onDisconnect);
          }
          try {
            const payload = await route.handle(body, url);
            if (
              pathname === ROUTES.login &&
              (disconnected || response.closed || response.destroyed || request.socket.destroyed)
            ) {
              options.onOrphanedLogin?.();
              return;
            }
            json(response, 200, payload);
          } finally {
            response.off('close', onDisconnect);
            request.socket.off('close', onDisconnect);
          }
        }
        return;
      }
      if (pathname === ROUTES.health) {
        if (request.method !== 'GET') {
          fail(response, 405, 'METHOD_NOT_ALLOWED');
          return;
        }
        json(response, 200, { status: 'ready', application: 'FlowSlate' });
        return;
      }
      if (pathname === ROUTES.inspect) {
        if (request.method !== 'POST') {
          fail(response, 405, 'METHOD_NOT_ALLOWED');
          return;
        }
        if (request.headers.origin !== origin) {
          fail(response, 403, 'ORIGIN_REJECTED');
          return;
        }
        if (
          !/^text\/plain(?:\s*;\s*charset=utf-8)?$/i.test(request.headers['content-type'] ?? '')
        ) {
          fail(response, 415, 'REQUEST_INVALID');
          return;
        }
        let text: string | null;
        try {
          text = await readText(request);
        } catch {
          fail(response, 400, 'REQUEST_INVALID');
          return;
        }
        if (text === null) {
          fail(response, 413, 'REQUEST_TOO_LARGE');
          return;
        }
        json(response, 200, inspectDefinition(text));
        return;
      }
      if (isApi) {
        fail(response, 404, 'NOT_FOUND');
        return;
      }
      if (options.developmentMiddleware) {
        options.developmentMiddleware(request, response, (error) => {
          if (error) fail(response, 500, 'INTERNAL_ERROR');
          else fail(response, 404, 'NOT_FOUND');
        });
        return;
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        fail(response, 405, 'METHOD_NOT_ALLOWED');
        return;
      }
      await staticFile(request, response, options.webRoot, pathname);
    };
    void handle()
      .finally(() => {
        if (posting) activePosts--;
      })
      .catch((error: unknown) => {
        // Do not log request bodies, definitions, credentials or provider responses.
        if (!response.headersSent) {
          if (error instanceof AppError) fail(response, error.status, error.code, error);
          else if (error instanceof ZodError) fail(response, 400, 'REQUEST_INVALID');
          else fail(response, 500, 'INTERNAL_ERROR');
        } else response.destroy();
      });
  });
  return server;
}
