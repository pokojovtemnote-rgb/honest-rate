function isStorefront(title: string) {
  const normalized = title.toLowerCase().replace(/[\s:|,‑–—-]+/g, " ");
  return (
    /^(?:интернет ?магазин|маркетплейс) (?:wildberries|вайлдберриз|wb|ozon|озон)(?=$|[^а-яёa-z0-9])/.test(
      normalized,
    ) ||
    /^(?:wildberries|вайлдберриз|wb|ozon|озон)(?:\.ru)?(?:$| (?:(?:модный )?интернет ?магазин|маркетплейс|миллионы товаров|товары по выгодным ценам|выгодные покупки|покупать выгодно))/.test(
      normalized,
    )
  );
}

export function productTitle(
  site: "Wildberries" | "Ozon",
  state: string,
  tab?: string,
) {
  for (const candidate of [state, tab]) {
    const title = candidate?.trim();
    if (title && !isStorefront(title)) return title;
  }
  return "Карточка товара " + (site === "Wildberries" ? "WB" : "Ozon");
}

// Ozon can change the URL before it replaces the previous product's heading or page title.
export function createOzonTitleReader() {
  // Track the two labels independently. Either one can lag several navigations.
  const sources = [
    { sku: "", title: "" },
    { sku: "", title: "" },
  ];
  return (sku: string, heading: string, documentTitle: string) => {
    let result = "";
    for (const [index, raw] of [heading, documentTitle].entries()) {
      const title = raw.trim();
      if (!title || isStorefront(title)) continue;
      const source = sources[index]!;
      if (title !== source.title) {
        source.title = title;
        source.sku = sku;
      }
      if (source.sku === sku && !result) result = title;
    }
    return result;
  };
}

export function matchingProductTitle(
  sku: string,
  url: string,
  status: Record<string, unknown>,
) {
  if (
    !sku ||
    sku === "?" ||
    status.sku !== sku ||
    typeof status.url !== "string"
  )
    return "";
  const page = URL.parse(status.url);
  const tab = URL.parse(url);
  if (
    !page ||
    !tab ||
    page.origin !== tab.origin ||
    page.pathname !== tab.pathname
  )
    return "";
  return typeof status.title === "string" ? status.title.trim() : "";
}
