import { defineConfig } from "wxt";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifestVersion: 3,
  vite: () => ({ plugins: [tailwind()] }),
  manifest: {
    name: "Честный рейтинг",
    permissions: ["storage"],
    host_permissions: [
      "*://*.wildberries.ru/*",
      "*://*.wb.ru/*",
      "*://*.wbbasket.ru/*",
      "*://*.ozon.ru/*",
    ],
    optional_host_permissions: [
      "https://*/*",
      "http://localhost/*",
      "http://127.0.0.1/*",
    ],
  },
});
