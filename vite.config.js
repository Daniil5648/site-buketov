import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL("index.html", import.meta.url)),
        speech: fileURLToPath(new URL("speech.html", import.meta.url)),
        admin: fileURLToPath(new URL("admin.html", import.meta.url))
      }
    }
  },
  root: projectRoot
});
