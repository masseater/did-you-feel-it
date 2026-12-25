import { defineConfig } from "vite";

export default defineConfig({ server: { fs: { strict: false }, hmr: false, watch: { ignored: ["**/node_modules/**", "**/tracks/**"] } }, optimizeDeps: { noDiscovery: true, include: [] } });
