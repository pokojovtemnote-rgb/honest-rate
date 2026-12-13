import type { Review, FlawCluster } from "../types/review";
import { fullText } from "./textSimilarity";
const rules: [string, RegExp][] = [
  [
    "Брак и поломки",
    /брак|не работа|слома|перестал|не включ|не запуска|сгорел|неисправ|отказал/,
  ],
  ["Батарея и заряд", /батар|аккум|заряд|быстро сад|разря|емкост/],
  [
    "Не соответствует описанию",
    /не соответств|поддел|прислали (?:не|друг)|вместо|не оригинал|не как на фото/,
  ],
  [
    "Материалы и сборка",
    /хлип|сборк|плохое качество|тонкий пластик|скрип|зазор|кривые швы/,
  ],
  ["Размер", /размер|маломер|большемер|не подош|жмет|тесн/],
  [
    "Запах, грязь и упаковка",
    /запах|гряз|помят|мят[а-я]* короб|вскры|пахнет|воня/,
  ],
  ["Звук и связь", /звук|микрофон|связ|отвалива|bluetooth|блюту|хрип|фонит/],
  ["Кнопки и сенсор", /кноп|сенсор|даблклик|люфт|двойн[а-я]* нажат|залипа/],
  ["Перегрев и шум", /перегре|греется|шумит|воняет пластик|гудит/],
  [
    "Инструкция и подключение",
    /инструкц|софт|не подключ|приложени|драйвер|прошивк/,
  ],
  [
    "Неполная комплектация",
    /неполн[а-я]* комплект|не хватает|не положили|некомплект|нет в комплекте|в комплекте нет|отсутствует/,
  ],
  [
    "Быстрый износ",
    /изнаш|порва|облез|стерл|протер|потертост|откле|разош[ео]л|износ/,
  ],
];
export function clusterFlaws(reviews: Review[], sku: string): FlawCluster[] {
  const texts = reviews
    .filter(
      (r) =>
        (!r.skuId || r.skuId === sku) &&
        (r.rating <= 3 || (r.rating >= 4 && r.cons?.trim())),
    )
    .map((r) =>
      r.rating >= 4 ? r.cons!.trim() : fullText({ ...r, pros: "" }),
    );
  return rules
    .map(([category, pattern]) => {
      const hits: string[] = [];
      for (const text of texts) {
        const i = text.toLowerCase().replace(/ё/g, "е").search(pattern);
        if (i < 0) continue;
        const start = Math.max(0, i - 55);
        hits.push(
          (start ? "…" : "") +
            text.slice(start, start + 145) +
            (text.length > start + 145 ? "…" : ""),
        );
      }
      return {
        category,
        count: hits.length,
        percent: Math.round((100 * hits.length) / (texts.length || 1)),
        quotes: [...new Set(hits)]
          .sort((a, b) => Math.min(110, b.length) - Math.min(110, a.length))
          .slice(0, 2),
      };
    })
    .filter((x) => x.count)
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);
}
