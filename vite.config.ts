import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cutBeforeApiPlugin } from "./server/devApiPlugin";

export default defineConfig({
  plugins: [react(), tailwindcss(), cutBeforeApiPlugin()],
  server: {
    port: 5173,
    host: "127.0.0.1",
  },
});
