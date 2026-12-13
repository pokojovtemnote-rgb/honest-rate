// Runs in MAIN. Never consume, replace or delay the page's response.
export function observePage(
  accept: (url: string) => boolean,
  deliver: (page: string, url: string, data: unknown) => void,
  inspect?: (url: string, headers: Headers | undefined, status: number) => void,
) {
  for (const method of ["pushState", "replaceState"] as const) {
    const original = history[method];
    history[method] = function (...args) {
      const previous = location.href;
      const result = original.apply(this, args);
      if (previous !== location.href)
        window.dispatchEvent(new Event("honest-rate-navigation"));
      return result;
    };
  }
  const original = window.fetch;
  window.fetch = function (...args) {
    const page = location.href;
    const response = Reflect.apply(original, this, args) as Promise<Response>;
    void response
      .then(async (res) => {
        const input = args[0];
        const url =
          res.url ||
          (typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url);
        if (inspect)
          inspect(
            url,
            new Headers(
              args[1]?.headers ??
                (input instanceof Request ? input.headers : undefined),
            ),
            res.status,
          );
        if (
          !res.ok ||
          !accept(url) ||
          Number(res.headers.get("content-length")) > 16000000
        )
          return;
        if (
          !/json/i.test(res.headers.get("content-type") || "") &&
          !/feedbacks|detail|card\.json|composer-api|page\/json/i.test(url)
        )
          return;
        const data: unknown = await res.clone().json();
        deliver(page, url, data);
      })
      .catch(() => undefined);
    return response;
  };
  const headers = new WeakMap<XMLHttpRequest, Headers>();
  if (inspect) {
    const setHeader = XMLHttpRequest.prototype.setRequestHeader;
    XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
      setHeader.call(this, name, value);
      if (name.toLowerCase() === "x-o3-app-name")
        headers.set(this, new Headers({ [name]: value }));
    };
  }
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    const page = location.href;
    this.addEventListener(
      "loadend",
      () => {
        try {
          const url = this.responseURL || "";
          inspect?.(url, headers.get(this), this.status);
          headers.delete(this);
          if (this.status !== 200 || !accept(url)) return;
          if (this.responseType === "json") deliver(page, url, this.response);
          else if (
            (!this.responseType || this.responseType === "text") &&
            this.responseText.length < 16000000 &&
            /^\s*[\[{]/.test(this.responseText)
          )
            deliver(page, url, JSON.parse(this.responseText));
        } catch {
          return;
        }
      },
      { once: true },
    );
    return send.apply(this, args);
  };
}
