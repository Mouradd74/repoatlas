import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  envDir: false,
  publicDir: false,
  build: { outDir: "site", sourcemap: false, modulePreload: false },
  plugins: [
    {
      name: "offline-policy",
      transformIndexHtml() {
        return [
          {
            tag: "meta",
            attrs: {
              "http-equiv": "Content-Security-Policy",
              content:
                "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'",
            },
            injectTo: "head-prepend",
          },
        ];
      },
    },
  ],
});
