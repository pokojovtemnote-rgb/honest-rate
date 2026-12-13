import { m } from "motion/react";
import { MotionRoot, Chevron, Reveal } from "../../src/ui/MotionRoot";
import { SPRING_SNAPPY } from "../../src/ui/motion";
import { LiquidButton } from "../../src/ui/LiquidButton";
import { matchingProductTitle, productTitle } from "../../src/ui/productTitle";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import {
  getSettings,
  saveSettings,
  reportKeys,
  clearCache,
} from "../../src/storage/settings";
import type { Settings } from "../../src/types/review";
import { endpoint } from "../../src/core/llmSummary";
import { obj } from "../../src/core/json";
import { Icon } from "../../src/ui/Icon";

import "../../src/ui/styles.css";

const presets = [
  [
    "Groq · бесплатный лимит",
    "https://api.groq.com/openai/v1",
    "openai/gpt-oss-20b",
  ],
  [
    "OpenRouter · бесплатные модели",
    "https://openrouter.ai/api/v1",
    "openrouter/free",
  ],
  [
    "Gemini · совместим с OpenAI",
    "https://generativelanguage.googleapis.com/v1beta/openai",
    "gemini-4-hydrogen",
  ],
  ["Свой / Локальный", "http://localhost:1234/v1", ""],
] as const;
function Toggle({
  title,
  on,
  toggle,
}: {
  title: string;
  on: boolean;
  toggle: () => void;
}) {
  return (
    <button
      role="switch"
      aria-label={title}
      aria-checked={on}
      className="toggle"
      onClick={toggle}
    >
      <m.i
        initial={false}
        animate={{ x: on ? 18 : 0 }}
        transition={SPRING_SNAPPY}
      />
    </button>
  );
}
import { wbSku } from "../../src/adapters/wildberries";
import { ozonSku } from "../../src/adapters/ozon";
function productPage(url: string) {
  const host = URL.parse(url)?.hostname ?? "";
  if (/(^|\.)wildberries\.ru$/.test(host))
    return { site: "Wildberries", sku: wbSku(url) } as const;
  if (/(^|\.)ozon\.ru$/.test(host))
    return { site: "Ozon", sku: ozonSku(url) } as const;
  return { site: "", sku: "" } as const;
}

function Popup({ initial }: { initial: Settings }) {
  const [enabled, setEnabled] = useState(initial.enabled),
    [llm, setLLM] = useState(initial.llm);
  const [tab, setTab] = useState<chrome.tabs.Tab>(),
    [count, setCount] = useState(0);
  const [visible, show] = useState(false),
    [feedback, notify] = useState(""),
    [message, tell] = useState(""),
    [saved, setSaved] = useState(initial.llm);
  const [cleared, setCleared] = useState(false),
    [busy, wait] = useState(false);
  const [expanded, expand] = useState(false);
  const [title, setTitle] = useState("");
  const { site, sku } = productPage(tab?.url ?? "");
  useEffect(() => {
    let generation = 0;
    let activeId: number | undefined;
    let retry: number | undefined;
    function inspect(current: chrome.tabs.Tab | undefined) {
      const token = ++generation;
      window.clearTimeout(retry);
      activeId = current?.id;
      setTab(current);
      setTitle("");
      tell("");
      const id = current?.id,
        url = current?.url;
      if (!id || !url) return;
      const product = productPage(url);
      if (!product.sku) return;
      async function readStatus(
        tabId: number,
        pageUrl: string,
        attempt: number,
      ) {
        try {
          const status: unknown = await chrome.tabs.sendMessage(
            tabId,
            { type: "PRODUCT_STATUS" },
            { frameId: 0 },
          );
          if (token !== generation) return;
          const name = matchingProductTitle(product.sku, pageUrl, obj(status));
          if (name) {
            setTitle(name);
            return;
          }
        } catch {
          if (token !== generation) return;
          if (attempt === 3) tell("Обновите вкладку магазина.");
        }
        if (attempt < 3)
          retry = window.setTimeout(
            () => void readStatus(tabId, pageUrl, attempt + 1),
            300 * (attempt + 1),
          );
      }
      void readStatus(id, url, 0);
    }
    function queryActive() {
      const token = ++generation;
      void chrome.tabs
        .query({ active: true, currentWindow: true })
        .then(([current]) => {
          if (token === generation) inspect(current);
        })
        .catch(() => {
          if (token === generation)
            tell("Не удалось определить активную вкладку.");
        });
    }
    function onUpdate(
      id: number,
      changes: chrome.tabs.OnUpdatedInfo,
      current: chrome.tabs.Tab,
    ) {
      if (
        id === activeId &&
        (changes.url !== undefined ||
          changes.title !== undefined ||
          changes.status === "complete")
      )
        inspect(current);
    }
    chrome.tabs.onUpdated.addListener(onUpdate);
    chrome.tabs.onActivated.addListener(queryActive);
    queryActive();
    return () => {
      generation++;
      window.clearTimeout(retry);
      chrome.tabs.onUpdated.removeListener(onUpdate);
      chrome.tabs.onActivated.removeListener(queryActive);
    };
  }, []);
  useEffect(() => {
    const update = () =>
      void reportKeys().then((keys) => setCount(keys.length));
    update();
    chrome.storage.onChanged.addListener(update);
    return () => chrome.storage.onChanged.removeListener(update);
  }, []);
  function change(values: Partial<Settings["llm"]>) {
    notify("");
    setLLM({ ...llm, ...values });
  }
  async function toggle() {
    try {
      await saveSettings({ enabled: !enabled, llm: saved });
      setEnabled(!enabled);
      tell("");
    } catch {
      tell("Не удалось изменить настройку.");
    }
  }
  async function save() {
    wait(true);
    notify("");
    try {
      const next = {
        ...llm,
        baseUrl: llm.baseUrl.trim(),
        model: llm.model.trim(),
        apiKey: llm.apiKey.trim(),
      };
      if (next.enabled) {
        notify("Проверяем доступ…");
        if (!next.model || !next.baseUrl)
          throw Error("Укажите адрес API и модель.");
        const { url, local } = endpoint(next.baseUrl);
        if (!local && !next.apiKey) throw Error("Укажите ключ API.");
        const granted = await chrome.permissions.request({
          origins: [url.protocol + "//" + url.hostname + "/*"],
        });
        if (!granted) throw Error("Нет доступа к серверу модели.");
      }
      await saveSettings({ enabled, llm: next });
      setSaved(next);
      setLLM(next);
      notify("Сохранено");
    } catch (e) {
      notify(
        e instanceof TypeError
          ? "Проверьте адрес API."
          : e instanceof Error
            ? e.message
            : "Не удалось сохранить.",
      );
    } finally {
      wait(false);
    }
  }

  async function open() {
    if (!tab?.id) return;
    try {
      const result: unknown = await chrome.tabs.sendMessage(tab.id, {
        type: "OPEN_AUDIT",
      });
      if (obj(result).opened) window.close();
      else tell("Откройте карточку товара и включите расширение.");
    } catch {
      tell("Обновите вкладку магазина.");
    }
  }
  return (
    <main
      className={
        "popup glass" + (expanded && llm.enabled ? " configuring" : "")
      }
    >
      <header className="between">
        <strong className="row">
          <Icon name="logo" />
          Честный рейтинг
        </strong>
        <Toggle title="Включить расширение" on={enabled} toggle={toggle} />
      </header>
      <section className="current">
        <div className="row">
          <span className="tag">{site || "Не маркетплейс"}</span>
          {sku && sku !== "?" && <small>№ {sku}</small>}
        </div>
        <strong>
          {!enabled
            ? "Расширение выключено"
            : site && sku
              ? productTitle(
                  site,
                  title,
                  site === "Wildberries" ? tab?.title : undefined,
                )
              : site
                ? "Откройте карточку товара"
                : "Откройте товар на Wildberries или Ozon"}
        </strong>
        {site && sku && (
          <LiquidButton
            className="primary"
            disabled={!enabled}
            onClick={open}
            aria-label="Открыть разбор на странице"
          >
            <span>Открыть разбор на странице</span>
            <Icon name="arrow" />
          </LiquidButton>
        )}
        {message && <p role="status">{message}</p>}
      </section>
      <section className="settings">
        <button
          className="between"
          aria-expanded={expanded}
          onClick={() => expand(!expanded)}
        >
          <b>
            ИИ-выжимка <small>(опционально)</small>
          </b>
          <Chevron expanded={expanded} />
        </button>
        <Reveal expanded={expanded}>
          <div className="settingsBody">
            <div className="between aiLine">
              Использовать модель
              <Toggle
                title="Включить ИИ-выжимку"
                on={llm.enabled}
                toggle={() => change({ enabled: !llm.enabled })}
              />
            </div>
            <Reveal expanded={llm.enabled}>
              <div className="row presets">
                {presets.map(([label, baseUrl, model]) => (
                  <LiquidButton
                    key={label}
                    aria-pressed={llm.baseUrl === baseUrl}
                    onClick={() =>
                      change({
                        baseUrl,
                        model,
                        apiKey: baseUrl === llm.baseUrl ? llm.apiKey : "",
                      })
                    }
                  >
                    {label}
                  </LiquidButton>
                ))}
              </div>
              <label>
                Адрес API
                <input
                  type="url"
                  value={llm.baseUrl}
                  onChange={(e) =>
                    change({ baseUrl: e.target.value, apiKey: "" })
                  }
                />
              </label>
              <label>
                Модель
                <input
                  value={llm.model}
                  onChange={(e) => change({ model: e.target.value })}
                />
              </label>
              <div className="password">
                <label>
                  Ключ API
                  <input
                    autoComplete="off"
                    type={visible ? "text" : "password"}
                    value={llm.apiKey}
                    onChange={(e) => change({ apiKey: e.target.value })}
                  />
                </label>
                <button
                  aria-label={visible ? "Скрыть ключ" : "Показать ключ"}
                  onClick={() => show(!visible)}
                >
                  <Icon name={visible ? "hide" : "eye"} />
                </button>
              </div>
              <small>
                При запросе выжимки тексты отзывов получит выбранный сервер.
              </small>
            </Reveal>
            {!llm.enabled && (
              <p className="muted">Краткая выжимка уже работает без ключа.</p>
            )}
            <div className="row save">
              <LiquidButton className="btn" disabled={busy} onClick={save}>
                Сохранить
              </LiquidButton>
              <small role="status">
                {feedback === "Сохранено" && (
                  <m.span
                    initial={{ scale: 0.4, opacity: 0, rotate: -24 }}
                    animate={{ scale: 1, opacity: 1, rotate: 0 }}
                    transition={SPRING_SNAPPY}
                  >
                    <Icon name="check" />
                  </m.span>
                )}
                {feedback}
              </small>
            </div>
          </div>
        </Reveal>
      </section>
      <footer className="between">
        <small>
          {cleared && !count
            ? "Кэш очищен"
            : "В кэше: " +
              count +
              " " +
              { one: "товар", few: "товара", many: "товаров", other: "товара" }[
                new Intl.PluralRules("ru").select(count) as
                  "one" | "few" | "many" | "other"
              ]}
        </small>
        <LiquidButton
          className="btn"
          disabled={!count}
          onClick={async () => {
            try {
              await clearCache();
              setCount(0);
              setCleared(true);
            } catch {
              tell("Не удалось очистить кэш.");
            }
          }}
        >
          Очистить кэш
        </LiquidButton>
      </footer>
    </main>
  );
}
const root = createRoot(document.getElementById("app")!);
getSettings()
  .then((initial) =>
    root.render(
      <MotionRoot>
        <Popup initial={initial} />
      </MotionRoot>,
    ),
  )
  .catch(() =>
    root.render(<p>Не удалось открыть настройки. Перезапустите расширение.</p>),
  );
