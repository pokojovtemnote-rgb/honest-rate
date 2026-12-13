import type { ScoreReport, ScoredReview } from "../types/review";
import { fullText, normalize } from "./textSimilarity";
type Topic = [string, RegExp];
const positive: Topic[] = [
  [
    "Долгая работа без подзарядки",
    /долго держ|держит заряд|заряда хватает|хватает на (?:\d+|недел|месяц)|долго работа/,
  ],
  [
    "Быстрая зарядка",
    /быстр[а-я]* заряж|заряжа[а-я]* быстро|быстр[а-я]+ зарядк/,
  ],
  [
    "Чистый звук",
    /(?:чист|отлич|хорош|объемн)[а-я]* звук|звук (?:чист|отлич|хорош)/,
  ],
  ["Удобство", /(?:^| )удобн|комфортн|хорошо сид/],
  ["Прочность", /прочн|крепк|надежн|не ломается/],
  ["Тёплый материал", /тепл[а-я]* (?:даже|на морозе)|сохраняет тепло|не мерз/],
  [
    "Качество сборки",
    /хорош[а-я]* сборк|качественно собран|сборка (?:хорош|отлич)|ровные швы|без люфт/,
  ],
  ["Соответствие размеру", /в размер|размер подош|подош[а-я]* по размер/],
  ["Тихая работа", /тихо работа|работает тихо|бесшум|не шумит/],
  ["Цена", /дешевле|доступная цена|выгодн|цена качество|недорого/],
];
const negative: Topic[] = [
  ["Поломки", /брак|слома|не работа|перестал|не включ|сгоре/],
  [
    "Быстрый разряд",
    /быстро (?:сад|разря)|не держ|мало держ|перестал[а-я]* держ|слаб[а-я]+ батар|заряда не хватает/,
  ],
  ["Зарядка", /не заряж|медленно заряж|проблем[а-я]* с заряд/],
  ["Качество звука", /хрип|фонит|звук пропада|плох[а-я]* звук/],
  ["Размер", /маломер|большемер|не подош|жмет|тесн/],
  ["Слабая сборка", /хлип|скрип|люфт|зазор|кривые швы/],
  ["Износ", /порва|облез|стерл|износ|откле/],
  ["Запах", /воня|запах|пахнет/],
  ["Перегрев", /перегре|греется/],
  [
    "Комплектация",
    /не положили|некомплект|не хватает (?:детал|част|винт|кабел)|в комплекте нет/,
  ],
  ["Несоответствие", /поддел|не соответств|прислали (?:не|друг)/],
  ["Подключение", /не подключ|отвалива|обрыв связи/],
  ["Неудобство", /неудоб|натира|давит/],
];
export function informativeness(row: ScoredReview) {
  const length = fullText(row).length;
  return (
    (length >= 35 ? 500 : 0) +
    (length >= 35 && row.hasPhotos ? 300 : 0) +
    (row.pros && row.cons ? 90 : 0) +
    Math.min(length, 250)
  );
}
function topics(texts: string[], rules: Topic[]) {
  return rules
    .map(([label, pattern]) => ({
      label,
      count: texts.reduce((n, t) => n + Number(pattern.test(t)), 0),
    }))
    .filter((t) => t.count)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
}
export function smartSummary(report: ScoreReport) {
  const good: string[] = [],
    bad: string[] = [];
  let other = 0,
    low = 0,
    clean = 0,
    unknown = 0;
  for (const r of report.reviews) {
    if (
      r.flags.includes("wrong_variant") ||
      (r.skuId && r.skuId !== report.skuId)
    ) {
      other++;
      continue;
    }
    if (r.flags.length) continue;
    if (!r.skuId) {
      unknown++;
      continue;
    }
    clean++;
    if (r.rating <= 3) low++;
    const pros = normalize(
      [r.pros, r.rating >= 4 ? r.text : ""]
        .filter(Boolean)
        .join(" ")
        .slice(0, 1400),
    );
    if (pros)
      good.push(
        pros.replace(
          /(?:хорош|надежн|крепк|прочн|удобн)[а-я]* (?:упаков|достав)[а-я]*|(?:упаков|достав)[а-я]* (?:хорош|надежн|крепк|прочн|удобн)[а-я]*|(?:не |плохо |перестал[а-я]* )(?:очень )?(?:удоб|держ|проч|креп)[а-я]*/g,
          "",
        ),
      );
    const cons = normalize(
      [r.cons, r.rating <= 3 ? r.text : ""]
        .filter(Boolean)
        .join(" ")
        .slice(0, 1400),
    );
    if (cons)
      bad.push(
        cons.replace(
          /(?:нет|без) (?:брак|запах|люфт|скрип|перегрев)[а-я]*|не (?:слома|греется|пахнет|скрипит|хрипит)[а-я]*/g,
          "",
        ),
      );
  }
  const plus = topics(good, positive),
    minus = topics(bad, negative);
  const foreign = Math.round((100 * other) / (report.reviews.length || 1));
  const negativePercent = clean ? Math.round((low * 100) / clean) : null;
  const risk = negativePercent ?? 0;
  const intro = clean
    ? "Среди чистых отзывов об этом варианте " +
      (low
        ? low + " из " + clean + " с оценкой 1–3★ (" + risk + "%)"
        : "нет оценок 1–3★ (0 из " + clean + ")") +
      (other
        ? ", а доля других вариантов во всей выборке — " + foreign + "%"
        : "") +
      "."
    : "Нет отзывов без флагов с подтверждённым артикулом.";
  const detail = [
    plus[0] ? "Среди плюсов — " + plus[0].label.toLowerCase() : "",
    minus[0] ? "среди жалоб — " + minus[0].label.toLowerCase() : "",
  ]
    .filter(Boolean)
    .join(", ");
  const advice =
    clean < 10
      ? "Для уверенного вывода мало данных."
      : risk >= 35 || (report.honestRating ?? 5) < 3
        ? "Лучше поискать другой вариант."
        : risk >= 15 ||
            report.trustScore < 75 ||
            unknown > clean ||
            (report.honestRating ?? 5) < 4
          ? "Брать с осторожностью."
          : "Можно брать.";
  return {
    plus,
    minus,
    negativePercent,
    foreign,
    clean,
    unknown,
    verdict: [
      intro,
      detail ? detail[0]!.toUpperCase() + detail.slice(1) + "." : "",
      advice,
    ]
      .filter(Boolean)
      .join(" "),
  };
}
