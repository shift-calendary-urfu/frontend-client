import { ServerResponse } from "node:http";
import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    server: {
      port: 3000,
      strictPort: true,
      proxy: {
        "/backend": {
          target: env.BACKEND_URL || "http://127.0.0.1:8000",
          changeOrigin: true,
          ws: true,
          rewrite: (path: string) => path.replace(/^\/backend/, ""),
          configure(proxy) {
            proxy.on("error", (_error, _request, response) => {
              if (
                response instanceof ServerResponse &&
                !response.headersSent &&
                !response.writableEnded
              ) {
                response
                  .writeHead(503, { "Content-Type": "application/json" })
                  .end(JSON.stringify({ detail: "backend_unavailable" }));
              }
            });
          },
        },
      },
    },
  };
});
