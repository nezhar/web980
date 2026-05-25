import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const rest980Url = env.REST980_URL || 'http://localhost:3000';

  return {
    plugins: [
      react(),
      {
        name: 'web980-config',
        configureServer(server) {
          server.middlewares.use('/web980/config', (_req, res) => {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({
              rest980Url,
              mode: 'vite-dev'
            }));
          });
        }
      }
    ],
    server: {
      proxy: {
        '/api': {
          target: rest980Url,
          changeOrigin: true
        }
      }
    }
  };
});
