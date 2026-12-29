import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defaultClientConditions, defineConfig, type Plugin, type ProxyOptions } from "vite";

const apiUrl = `http://127.0.0.1:${process.env.FLUX_PORT || 27420}`;
const TOKEN_SCRIPT = /<script>window\.__FLUX__=\{"token":"[0-9a-f]+"\}<\/script>/;

const devToken: Plugin = {
  name: "flux-dev-token",
  apply: "serve",
  transformIndexHtml: async (html) => {
    const page = await fetch(apiUrl).then(
      (response) => response.text(),
      () => "",
    );
    return html.replace("<head>", () => `<head>${TOKEN_SCRIPT.exec(page)?.[0] ?? ""}`);
  },
};

const devProxy: ProxyOptions = {
  target: apiUrl,
  changeOrigin: true,
  configure: (proxy) => {
    proxy.on("proxyReq", (outgoing, incoming) => {
      const isOwnPage = incoming.headers.origin === `http://${incoming.headers.host}`;
      if (isOwnPage) outgoing.setHeader("origin", apiUrl);
    });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), devToken],
  resolve: { conditions: ["flux-source", ...defaultClientConditions] },
  server: {
    host: "127.0.0.1",
    port: 27421,
    cors: false,
    proxy: { "/api": devProxy },
  },
});
