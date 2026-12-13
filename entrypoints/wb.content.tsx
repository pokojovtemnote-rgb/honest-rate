import { mountAnalysis } from "../src/ui/mount";
import "../src/ui/styles.css";
export default defineContentScript({
  matches: ["*://*.wildberries.ru/*"],
  runAt: "document_start",
  cssInjectionMode: "ui",
  main(ctx) {
    return mountAnalysis(ctx, "wb");
  },
});
