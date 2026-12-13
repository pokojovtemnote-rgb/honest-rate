import { expect, it } from "vitest";
import {
  createOzonTitleReader,
  matchingProductTitle,
  productTitle,
} from "../src/ui/productTitle";

it("берёт название текущего товара из состояния карточки", () => {
  expect(
    productTitle(
      "Wildberries",
      "  Чехол для телефона ",
      "Интернет-магазин Wildberries: одежда и обувь",
    ),
  ).toBe("Чехол для телефона");
});

it("использует название вкладки, если в состоянии остался слоган", () => {
  expect(
    productTitle("Ozon", "OZON.ru — интернет-магазин", "Наушники Ozon"),
  ).toBe("Наушники Ozon");
});

it.each([
  ["Wildberries", "Интернет-магазин Wildberries: широкий ассортимент", "WB"],
  ["Wildberries", "Wildberries — интернет-магазин модной одежды", "WB"],
  ["Wildberries", "Wildberries — модный интернет-магазин одежды", "WB"],
  ["Ozon", "OZON — маркетплейс", "Ozon"],
  ["Ozon", "Интернет-магазин OZON.ru", "Ozon"],
  ["Ozon", "Ozon", "Ozon"],
  ["Wildberries", "  ", "WB"],
] as const)("заменяет общий заголовок %s «%s»", (site, title, label) => {
  expect(productTitle(site, "", title)).toBe("Карточка товара " + label);
});

it("при смене артикула ждёт смены заголовка даже при замене узла h1", () => {
  const title = createOzonTitleReader();
  expect(title("101", "Наушники", "Наушники на Ozon")).toBe("Наушники");
  expect(title("102", " Наушники ", "Наушники на Ozon")).toBe("");
  expect(title("102", "Наушники", "Колонка на Ozon")).toBe("Колонка на Ozon");
  expect(title("102", "Колонка", "Колонка на Ozon")).toBe("Колонка");
  expect(title("101", "Наушники", "Колонка на Ozon")).toBe("Наушники");
});

it("принимает только ответ для артикула и страницы активной вкладки", () => {
  const url = "https://www.ozon.ru/product/speaker-102/";
  const status = { sku: "102", url, title: "Колонка" };
  expect(matchingProductTitle("102", url + "?tab=reviews", status)).toBe(
    "Колонка",
  );
  expect(matchingProductTitle("102", url, { ...status, sku: "101" })).toBe("");
  expect(
    matchingProductTitle("102", url, {
      ...status,
      url: "https://www.ozon.ru/product/101/",
    }),
  ).toBe("");
  expect(
    matchingProductTitle("102", url, { sku: "102", title: "Наушники" }),
  ).toBe("");
});

it("не возвращает старый document.title после двух быстрых переходов", () => {
  const title = createOzonTitleReader();
  title("101", "Наушники", "Наушники на Ozon");
  expect(title("102", "Колонка", "Наушники на Ozon")).toBe("Колонка");
  expect(title("103", "Колонка", "Наушники на Ozon")).toBe("");
  expect(title("103", "Колонка", "Часы на Ozon")).toBe("Часы на Ozon");
});
