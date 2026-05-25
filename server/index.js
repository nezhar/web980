import compression from 'compression';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProxyMiddleware } from 'http-proxy-middleware';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

const port = Number.parseInt(process.env.PORT || '8080', 10);
const rest980Url = process.env.REST980_URL || 'http://127.0.0.1:3000';
const proxyTimeout = Number.parseInt(process.env.REQUEST_TIMEOUT_MS || '15000', 10);

let restTarget;
try {
  restTarget = new URL(rest980Url);
} catch {
  throw new Error(`Invalid REST980_URL: ${rest980Url}`);
}

const app = express();

app.disable('x-powered-by');
app.use(compression());

app.get('/web980/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'web980',
    rest980Url: restTarget.toString()
  });
});

app.get('/web980/config', (_req, res) => {
  res.json({
    rest980Url: restTarget.toString(),
    requestTimeoutMs: proxyTimeout
  });
});

app.use('/api', createProxyMiddleware({
  target: restTarget.toString(),
  changeOrigin: true,
  pathRewrite: (_path, req) => req.originalUrl,
  proxyTimeout,
  timeout: proxyTimeout,
  on: {
    error(err, _req, res) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
      }
      res.end(JSON.stringify({
        message: `Unable to reach rest980 at ${restTarget.toString()}`,
        error: err.message
      }));
    }
  }
}));

app.use(express.static(distDir, {
  extensions: ['html'],
  index: false,
  maxAge: '1h'
}));

app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(port, '0.0.0.0', () => {
  console.log(`web980 listening on port ${port}`);
  console.log(`open http://127.0.0.1:${port} locally, or http://<host-lan-ip>:${port} from another device`);
  console.log(`proxying /api to ${restTarget.toString()}`);
});
