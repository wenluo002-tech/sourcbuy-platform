// ═══ 工厂推荐语动态生成 v2（V124，2026-12-02 罗总拍板：从"数据陈列"升级为"决策助推"）═══
// 话术结构：匹配定位（这厂是谁的菜）→ 强项翻译成收益（最多 2 条，维度锚定优先）→ 诚实短板+对冲 → 行动兜底。
// 纪律不变：数字/徽章/认证全部实时取字段，不做结果承诺，不出上游名，缺数据维度跳过。
// 六语模板直产：不走 LLM 翻译（营销话术机翻不可控、缓存碎片化），句槽手写六语，es/fr/pt/ka 待母语盲审。
import { getDb } from "../queries/connection";
import { sql } from "drizzle-orm";

type Lang = "zh" | "en" | "es" | "fr" | "pt" | "ka";
const LANGS: Lang[] = ["zh", "en", "es", "fr", "pt", "ka"];

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function countImageGroups(images: unknown): number {
  if (!images || typeof images !== "object") return 0;
  let n = 0;
  for (const v of Object.values(images as Record<string, unknown>)) {
    if (Array.isArray(v) && v.some((u) => typeof u === "string" && /^https?:\/\//.test(u))) n++;
  }
  return n;
}

/** 全库回头率中位数（"同行中位"卖点：实时口径，缓存 1h） */
let medianCache: { v: number | null; ts: number } = { v: null, ts: 0 };
export async function getRepurchaseMedian(): Promise<number | null> {
  if (Date.now() - medianCache.ts < 3600_000) return medianCache.v;
  try {
    const db = getDb();
    const [rows]: any = await db.execute(
      sql`SELECT repurchase_rate FROM factories
          WHERE dup_of IS NULL AND is_trader = 0 AND repurchase_rate IS NOT NULL
          ORDER BY repurchase_rate`
    );
    const vals = (rows as any[]).map((r) => Number(r.repurchase_rate)).filter((v) => Number.isFinite(v));
    const n = vals.length;
    const med = n === 0 ? null : n % 2 ? vals[(n - 1) / 2] : Math.round(((vals[n / 2 - 1] + vals[n / 2]) / 2) * 10) / 10;
    medianCache = { v: med, ts: Date.now() };
    return med;
  } catch {
    return medianCache.v;
  }
}

// ─── cert 字段可能塞整串证书列表（"营业执照, 连续10年A级纳税人, …"共 10 项），直接拼接会失控 ───
// 提炼：含金量高的认证（TUV/SGS/ISO/CE/高新/专精特新…）优先，取前两项，其余折叠为"等 N 项"。
const CERT_PRIORITY = [/T[üu]V/i, /SGS/i, /ISO/i, /CE/i, /BSCI/i, /FDA/i, /UL/i, /RoHS/i, /REACH/i, /GMP/i, /HACCP/i, /高新/, /专精特新/];
function summarizeCert(cert: string | null): { picks: string[]; count: number } | null {
  if (!cert) return null;
  const items = cert.split(/[,，、;；]/).map((s) => s.trim()).filter(Boolean);
  if (!items.length) return null;
  const hits = items.filter((it) => CERT_PRIORITY.some((p) => p.test(it)));
  const picks = (hits.length ? hits : items).slice(0, 2);
  return { picks, count: items.length };
}

// ─── 六维中文名（维度锚定句用）───
type DimKey = "cert" | "audit" | "rep" | "year" | "sales" | "prod";
const DIM_NAME: Record<Lang, Record<DimKey, string>> = {
  zh: { cert: "资质认证", audit: "实地核验", rep: "复购表现", year: "经营年限", sales: "出货活跃度", prod: "生产能力" },
  en: { cert: "Certifications", audit: "On-site audit", rep: "Repeat purchases", year: "Years in business", sales: "Shipment activity", prod: "Production capacity" },
  es: { cert: "Certificaciones", audit: "Auditoría in situ", rep: "Recompras", year: "Años de actividad", sales: "Actividad de envíos", prod: "Capacidad de producción" },
  fr: { cert: "Certifications", audit: "Audit sur site", rep: "Réachats", year: "Années d'activité", sales: "Activité d'expédition", prod: "Capacité de production" },
  pt: { cert: "Certificações", audit: "Auditoria no local", rep: "Recompras", year: "Anos de atividade", sales: "Atividade de envios", prod: "Capacidade de produção" },
  ka: { cert: "სერტიფიკატები", audit: "აუდიტი ადგილზე", rep: "განმეორებითი შესყიდვები", year: "მოღვაწეობის წლები", sales: "გაგზავნების აქტივობა", prod: "წარმოების სიმძლავრე" },
};

// 勋章文案与前端 home.medalName 同口径：推荐语里不再把中文枚举原样塞给非中文买家。
const MEDAL_NAME: Record<Lang, Record<string, string>> = {
  zh: { 一钻工厂: "一星工厂", 二钻工厂: "二星工厂", 三钻工厂: "三星工厂", 四钻工厂: "四星工厂", 铜牌工厂: "铜牌工厂", 银牌工厂: "银牌工厂", 金牌工厂: "金牌工厂", 金牌制造: "金牌制造", 金牌制造1钻: "金牌制造1星", 金牌制造2钻: "金牌制造2星", 金牌制造3钻: "金牌制造3星", 金牌制造4钻: "金牌制造4星" },
  en: { 一钻工厂: "1-Star Factory", 二钻工厂: "2-Star Factory", 三钻工厂: "3-Star Factory", 四钻工厂: "4-Star Factory", 铜牌工厂: "Bronze Factory", 银牌工厂: "Silver Factory", 金牌工厂: "Gold Factory", 金牌制造: "Gold Manufacturer", 金牌制造1钻: "Gold Manufacturer · 1 Star", 金牌制造2钻: "Gold Manufacturer · 2 Stars", 金牌制造3钻: "Gold Manufacturer · 3 Stars", 金牌制造4钻: "Gold Manufacturer · 4 Stars" },
  es: { 一钻工厂: "Fábrica 1 estrella", 二钻工厂: "Fábrica 2 estrellas", 三钻工厂: "Fábrica 3 estrellas", 四钻工厂: "Fábrica 4 estrellas", 铜牌工厂: "Fábrica bronce", 银牌工厂: "Fábrica plata", 金牌工厂: "Fábrica oro", 金牌制造: "Fabricante oro", 金牌制造1钻: "Fabricante oro · 1 estrella", 金牌制造2钻: "Fabricante oro · 2 estrellas", 金牌制造3钻: "Fabricante oro · 3 estrellas", 金牌制造4钻: "Fabricante oro · 4 estrellas" },
  fr: { 一钻工厂: "Usine 1 étoile", 二钻工厂: "Usine 2 étoiles", 三钻工厂: "Usine 3 étoiles", 四钻工厂: "Usine 4 étoiles", 铜牌工厂: "Usine bronze", 银牌工厂: "Usine argent", 金牌工厂: "Usine or", 金牌制造: "Fabricant or", 金牌制造1钻: "Fabricant or · 1 étoile", 金牌制造2钻: "Fabricant or · 2 étoiles", 金牌制造3钻: "Fabricant or · 3 étoiles", 金牌制造4钻: "Fabricant or · 4 étoiles" },
  pt: { 一钻工厂: "Fábrica 1 estrela", 二钻工厂: "Fábrica 2 estrelas", 三钻工厂: "Fábrica 3 estrelas", 四钻工厂: "Fábrica 4 estrelas", 铜牌工厂: "Fábrica bronze", 银牌工厂: "Fábrica prata", 金牌工厂: "Fábrica ouro", 金牌制造: "Fabricante ouro", 金牌制造1钻: "Fabricante ouro · 1 estrela", 金牌制造2钻: "Fabricante ouro · 2 estrelas", 金牌制造3钻: "Fabricante ouro · 3 estrelas", 金牌制造4钻: "Fabricante ouro · 4 estrelas" },
  ka: { 一钻工厂: "1-ვარსკვლავი ქარხანა", 二钻工厂: "2-ვარსკვლავი ქარხანა", 三钻工厂: "3-ვარსკვლავი ქარხანა", 四钻工厂: "4-ვარსკვლავი ქარხანა", 铜牌工厂: "ბრინჯაოს ქარხანა", 银牌工厂: "ვერცხლის ქარხანა", 金牌工厂: "ოქროს ქარხანა", 金牌制造: "ოქროს მწარმოებელი", 金牌制造1钻: "ოქროს მწარმოებელი · 1 ვარსკვლავი", 金牌制造2钻: "ოქროს მწარმოებელი · 2 ვარსკვლავი", 金牌制造3钻: "ოქროს მწარმოებელი · 3 ვარსკვლავი", 金牌制造4钻: "ოქროს მწარმოებელი · 4 ვარსკვლავი" },
};

interface Ctx {
  city: string; area: number | null; emp: number | null; years: number | null;
  reply: number | null; rep: number | null; score: number | null;
  certPicks: string[]; certCount: number;
  medal: string | null; medalLevel: string | null; isSuper: boolean; imgGroups: number;
  medianRep: number | null;
  dims?: Partial<Record<DimKey, number | null>>;
  catMedians?: Partial<Record<DimKey, number | null>> | null;
}

function medalText(c: Ctx, l: Lang): string | null {
  if (!c.medal || c.medal === "无牌工厂") return null;
  const key = c.medal + (c.medalLevel ?? "");
  return MEDAL_NAME[l][key] ?? MEDAL_NAME[l][c.medal] ?? c.medal;
}

// ═══ 句槽模板（六语）═══
const T = {
  // 定位句：规模分档。areaTxt 已含单位。
  locMicro: (c: Ctx, l: Lang) => {
    const a = c.area && c.area > 0 ? `${c.area}㎡` : "";
    const mid = c.rep != null && c.medianRep != null && c.rep >= c.medianRep && c.rep < c.medianRep + 10 ? {
      zh: `，回头率 ${c.rep}% 比中位高一点`, en: `, and its ${c.rep}% repeat rate sits just above the median`,
      es: `, y su tasa de recompra del ${c.rep}% apenas supera la mediana`, fr: `, et son taux de réachat de ${c.rep}% dépasse à peine la médiane`,
      pt: `, e sua taxa de recompra de ${c.rep}% fica um pouco acima da mediana`, ka: `, ხოლო მისი განმეორებითი შესყიდვების ${c.rep}% ოდნავ აღემატება მედიანას`,
    }[l] : "";
    return {
      zh: `${c.emp} 个人${a ? `、${a}` : ""} 的微型作坊，却做了 ${c.years} 年没倒——这种小厂靠一群固定老客养着${mid}`,
      en: `${c.emp} people${a ? `, ${a}` : ""} — a micro workshop, yet ${c.years} years in business. Shops this size survive only on a circle of loyal repeat buyers${mid}`,
      es: `${c.emp} personas${a ? `, ${a}` : ""} — un microtaller, pero ${c.years} años sin caer. Talleres así sobreviven gracias a un círculo fijo de clientes${mid}`,
      fr: `${c.emp} personnes${a ? `, ${a}` : ""} — un micro-atelier, pourtant ${c.years} ans sans couler. Ces ateliers vivent d'un cercle fidèle d'habitués${mid}`,
      pt: `${c.emp} pessoas${a ? `, ${a}` : ""} — uma micro oficina, mas ${c.years} anos sem fechar. Oficinas assim sobrevivem de um círculo fiel de clientes${mid}`,
      ka: `${c.emp} ადამიანი${a ? `, ${a}` : ""} — მიკრო სახელოსნო, მაგრამ ${c.years} წელია უძლებს. ასეთი სახელოსნოები ტრუნაშების მუდმივი წრის ხარჯზე ცოცხლობენ${mid}`,
    }[l];
  },
  locLean: (c: Ctx, l: Lang) => ({
    zh: `${c.emp} 个人的精简小厂，做了 ${c.years} 年——人员精简意味着你直接对接干活的人，不是层层转达的客服`,
    en: `${c.emp} people, ${c.years} years in — lean means you deal with the people who actually make your product, not layers of customer service`,
    es: `${c.emp} personas, ${c.years} años — ser pequeños significa que hablas con quien fabrica tu producto, no con capas de atención al cliente`,
    fr: `${c.emp} personnes, ${c.years} ans d'activité — une équipe réduite, donc vous parlez à ceux qui fabriquent, pas à des couches de service client`,
    pt: `${c.emp} pessoas, ${c.years} anos — enxuta significa que você fala com quem fabrica seu produto, não com camadas de atendimento`,
    ka: `${c.emp} ადამიანი, ${c.years} წელი — მცირე გუნდი ნიშნავს, რომ პირდაპირ მწარმოებელთან საუბარობ, არა მომსახურების ფენებთან`,
  }[l]),
  locMid: (c: Ctx, l: Lang) => {
    const a = c.area && c.area > 0 ? `、${c.area}㎡` : "";
    const ae = c.area && c.area > 0 ? `, ${c.area}㎡` : "";
    return {
      zh: `${c.emp} 人${a} 的中型厂——小单不嫌小、大单接得住，定制的灵活度和产能的稳定性兼得`,
      en: `${c.emp} people${ae} — a mid-size plant: small orders aren't beneath them, big orders don't break them. Flexibility and capacity in one`,
      es: `${c.emp} personas${ae} — una planta mediana: los pedidos pequeños no les quedan grandes y los grandes no les ahogan. Flexibilidad y capacidad a la vez`,
      fr: `${c.emp} personnes${ae} — une usine moyenne : les petites commandes ne la désoeuvrent pas, les grosses ne la noient pas. Flexibilité et capacité réunies`,
      pt: `${c.emp} pessoas${ae} — uma planta média: pedidos pequenos não são demais, pedidos grandes não quebram. Flexibilidade e capacidade juntas`,
      ka: `${c.emp} ადამიანი${ae} — საშუალო ქარხანა: მცირე შეკვეთები მათ არ აწუხებს, დიდები კი არ უტეხს. მოქნილობა და სიმძლავრე ერთად`,
    }[l];
  },
  locBig: (c: Ctx, l: Lang) => {
    const a = c.area && c.area > 0 ? `${c.area}㎡` : "";
    return {
      zh: `${a ? `${a}、` : ""}${c.emp} 人的规模型工厂——这种体量意味着旺季大单插得进产线，排产不拖交期`,
      en: `${a ? `${a}, ` : ""}${c.emp} people — a large-scale plant: at this size your peak-season order gets a production slot instead of a queue`,
      es: `${a ? `${a}, ` : ""}${c.emp} personas — una planta a gran escala: a este tamaño, tu pedido de temporada alta entra en línea en vez de hacer cola`,
      fr: `${a ? `${a}, ` : ""}${c.emp} personnes — une usine de grande échelle : à cette taille, votre commande de haute saison obtient un créneau au lieu d'attendre`,
      pt: `${a ? `${a}, ` : ""}${c.emp} pessoas — uma planta de grande escala: neste porte, seu pedido de alta temporada entra na linha em vez de esperar na fila`,
      ka: `${a ? `${a}, ` : ""}${c.emp} ადამიანი — მასშტაბური ქარხანა: ამ ზომით თქვენი სეზონური შეკვეთა რიგის ნაცვლად პირდაპირ ხაზზე დგას`,
    }[l];
  },
  locPlain: (c: Ctx, l: Lang) => ({
    zh: `${c.city}的工厂${c.years != null ? `，经营 ${c.years} 年` : ""}`,
    en: `A factory in ${c.city}${c.years != null ? `, ${c.years} years in business` : ""}`,
    es: `Una fábrica en ${c.city}${c.years != null ? `, ${c.years} años de actividad` : ""}`,
    fr: `Une usine à ${c.city}${c.years != null ? `, ${c.years} ans d'activité` : ""}`,
    pt: `Uma fábrica em ${c.city}${c.years != null ? `, ${c.years} anos de atividade` : ""}`,
    ka: `ქარხანა ${c.city}-ში${c.years != null ? `, მოღვაწეობის ${c.years} წელი` : ""}`,
  }[l]),

  // ─── 强项句（最多取 2 条；维度锚定=同品类横向对比，优先）───
  dimAnchor: (dim: DimKey, diff: number, l: Lang) => ({
    zh: `${DIM_NAME[l][dim]}高出同品类中位 ${diff} 分——这是跟同品类工厂横向比出来的，不是自夸`,
    en: `${DIM_NAME[l][dim]} scores ${diff} pts above the category median — measured against peer factories, not self-claimed`,
    es: `${DIM_NAME[l][dim]} supera en ${diff} pts la mediana de su categoría — medido contra fábricas pares, no declarado por ellos`,
    fr: `${DIM_NAME[l][dim]} dépasse de ${diff} pts la médiane de la catégorie — mesuré face aux usines du même segment, pas auto-déclaré`,
    pt: `${DIM_NAME[l][dim]} fica ${diff} pts acima da mediana da categoria — medido contra fábricas do mesmo segmento, não autodeclarado`,
    ka: `${DIM_NAME[l][dim]} კატეგორიის მედიანას ${diff} ქულით აღემატება — გაზომილია მსგავსი ქარხნების ფონზე, არა თვითმხელდებით`,
  }[l]),
  repHigh: (c: Ctx, l: Lang) => ({
    zh: `老客户回头率 ${c.rep}%，同行中位才 ${c.medianRep}%——做批发的都懂，复购率是买家真金白银投的票，比任何证书都诚实`,
    en: `${c.rep}% repeat-buyer rate against a ${c.medianRep}% category median — in wholesale, repeat orders are the most honest vote there is`,
    es: `${c.rep}% de clientes que repiten frente a una mediana del ${c.medianRep}% — en mayoristas, la recompra es el voto más honesto que existe`,
    fr: `${c.rep}% de clients réguliers contre une médiane de ${c.medianRep}% — dans le gros, le réachat est le vote le plus honnête qui soit`,
    pt: `${c.rep}% de clientes recorrentes contra uma mediana de ${c.medianRep}% — no atacado, a recompra é o voto mais honesto que existe`,
    ka: `${c.rep}% განმეორებითი მყიდველები კატეგორიის ${c.medianRep}% მედიანის ფონზე — საბეთო ვაჭრობაში განმეორებითი შესყიდვა ყველაზე პატიოსანი ხმაა`,
  }[l]),
  replyHigh: (c: Ctx, l: Lang) => ({
    zh: `询盘回复率 ${c.reply}%——问过去基本都有回音，沟通不拖沓`,
    en: `${c.reply}% inquiry response rate — you ask, they answer`,
    es: `${c.reply}% de respuesta a consultas — preguntas y responden`,
    fr: `${c.reply}% de réponse aux demandes — vous demandez, ils répondent`,
    pt: `${c.reply}% de resposta a consultas — você pergunta, eles respondem`,
    ka: `${c.reply}% პასუხი მოთხოვნებზე — კითხვას პასუხი მოსდევს`,
  }[l]),
  areaBig: (c: Ctx, l: Lang) => ({
    zh: `${c.area}㎡ 自有厂房，不是租来的档口，扩产有底`,
    en: `${c.area}㎡ of self-owned plant — not a rented stall, with room to scale`,
    es: `${c.area}㎡ de planta propia — no un local alquilado, con margen para crecer`,
    fr: `${c.area}㎡ d'usine en propre — pas un local loué, avec de quoi grandir`,
    pt: `${c.area}㎡ de planta própria — não um galpão alugado, com espaço para crescer`,
    ka: `${c.area}㎡ საკუთარი ქარხანა — არა ნაქირავები ფართი, გაფართოების საფუძველით`,
  }[l]),
  badges: (c: Ctx, l: Lang) => {
    const items: string[] = [];
    const medal = medalText(c, l);
    if (medal) items.push(medal);
    if (c.certPicks.length) {
      const extra = c.certCount > c.certPicks.length ? c.certCount : 0;
      items.push({
        zh: `${c.certPicks.join("、")}${extra ? ` 等 ${c.certCount} 项认证` : " 认证"}在手`,
        en: `${c.certPicks.join(", ")}${extra ? ` +${c.certCount} certifications` : " certified"}`,
        es: `${c.certPicks.join(", ")}${extra ? ` +${c.certCount} certificaciones` : " — certificado"}`,
        fr: `${c.certPicks.join(", ")}${extra ? ` +${c.certCount} certifications` : " — certifié"}`,
        pt: `${c.certPicks.join(", ")}${extra ? ` +${c.certCount} certificações` : " — certificado"}`,
        ka: `${c.certPicks.join(", ")}${extra ? ` +${c.certCount} სერტიფიკატი` : " — სერტიფიცირებული"}`,
      }[l]);
    }
    if (c.isSuper) items.push({ zh: "平台超级工厂", en: "platform-verified Super Factory", es: "Súper Fábrica verificada por la plataforma", fr: "Super Usine vérifiée par la plateforme", pt: "Super Fábrica verificada pela plataforma", ka: "პლატფომის დამოწმებული სუპერ ქარხანა" }[l]);
    return {
      zh: `${items.join("、")}——资质这档是满的`,
      en: `${items.join(", ")} — credentials maxed out`,
      es: `${items.join(", ")} — credenciales al tope`,
      fr: `${items.join(", ")} — références au maximum`,
      pt: `${items.join(", ")} — credenciais no máximo`,
      ka: `${items.join(", ")} — კვალიფიკაცია მაქსიმუმშია`,
    }[l];
  },
  yearsOld: (c: Ctx, l: Lang) => ({
    zh: `${c.years} 年老厂——穿越几轮行业周期还活着，本身就是证明`,
    en: `${c.years} years in business — surviving several industry cycles is itself proof`,
    es: `${c.years} años de actividad — sobrevivir varios ciclos del sector ya es una prueba`,
    fr: `${c.years} ans d'activité — traverser plusieurs cycles du secteur est une preuve en soi`,
    pt: `${c.years} anos de atividade — sobreviver a vários ciclos do setor já é uma prova`,
    ka: `${c.years} წელი — ინდუსტრიის რამდენიმე ციკლის გადმოტოლი თავისთავად დასაბუთებაა`,
  }[l]),

  // ─── 诚实短板句（有短板才插入）───
  repLow: (c: Ctx, l: Lang) => ({
    zh: `也要如实告诉你：老客户回头率 ${c.rep}%，比同行中位 ${c.medianRep}% 低一截——所以这家别急着压大单，先小批量试一单，验证过再放量`,
    en: `One honest flag: repeat-buyer rate is ${c.rep}%, below the ${c.medianRep}% category median — so don't pile a big order in on day one; run a small trial first`,
    es: `Un aviso honesto: la recompra es del ${c.rep}%, por debajo de la mediana del ${c.medianRep}% — no cargues un pedido grande de entrada; prueba primero con uno pequeño`,
    fr: `Un point d'honnêteté : le réachat est de ${c.rep}%, sous la médiane de ${c.medianRep}% — ne foncez pas sur une grosse commande; testez d'abord en petit`,
    pt: `Um alerta honesto: a recompra é de ${c.rep}%, abaixo da mediana de ${c.medianRep}% — não entre com um pedido grande; teste primeiro com um pequeno`,
    ka: `პატიოსანი შენიშვნა: განმეორებითი შესყიდვა ${c.rep}% — კატეგორიის ${c.medianRep}% მედიანაზე დაბლაა; ამიტომ დიდი შეკვეთით ნუ იწყებ, ჯერ მცირე ცდით შეამოწმე`,
  }[l]),
  sparse: (l: Lang) => ({
    zh: `没有认证背书、部分数据缺失，我们如实摆在这——优势是灵活、价格低，风险是体量小、波动大，只建议拿小单试`,
    en: `No certifications on file and some data gaps — stated plainly. Flexibility and price are the upside, small scale is the risk; trial orders only`,
    es: `Sin certificaciones registradas y con datos incompletos — lo decimos claro. La ventaja es flexibilidad y precio; el riesgo, su tamaño. Solo pedidos de prueba`,
    fr: `Pas de certification enregistrée et quelques données manquantes — dit franchement. L'avantage : flexibilité et prix; le risque : la taille. Commandes d'essai uniquement`,
    pt: `Sem certificações registradas e com dados incompletos — dito com franqueza. A vantagem é flexibilidade e preço; o risco é o porte. Apenas pedidos de teste`,
    ka: `სერტიფიკატები არ არის აღნიშნული და ნაწილი მონაცემების გამოტოვებაა — პირდაპირ გეუბნებით. უპირატესობა მოქნილობა და ფასია; რისკი — მცირე მასშტაბი. მხოლოდ საცდელ შეკვეთებს ვიძუმი`,
  }[l]),

  // ─── 行动收尾（统一兜底：两道质检+先行赔付都是平台真实服务）───
  ctaStrong: (l: Lang) => ({
    zh: `建议先小批量试一单确认品质基准，之后放量——出厂前和集货仓两道质检盯着，出问题先行赔付`,
    en: `Start with a small trial run to set the quality baseline, then scale — QC at the factory gate and again at our consolidation warehouse, with advance compensation if anything goes wrong`,
    es: `Empieza con un pedido pequeño para fijar el nivel de calidad y luego escala — control de calidad a la salida de fábrica y de nuevo en nuestro almacén, con compensación por adelantado si algo falla`,
    fr: `Commencez par une petite commande test pour fixer le niveau de qualité, puis montez en volume — double contrôle qualité à la sortie d'usine et à notre entrepôt, avec indemnisation anticipée en cas de problème`,
    pt: `Comece com um pedido pequeno para fixar o padrão de qualidade e depois amplie — controle de qualidade na saída da fábrica e de novo no nosso armazém, com compensação antecipada se algo falhar`,
    ka: `დაიწყე მცირე საცდელ შეკვეთით ხარისხის დასაწინებლად, შემდეგ გაზრდე — ხარისხის კონტროლი ქარხნიდან გამომისვლელას და ჩვენს საწყობში, პრობლემის შემთხვევაში წინასწარი კომპენსაციით`,
  }[l]),
  ctaWeak: (l: Lang) => ({
    zh: `两道质检盯着，出问题先行赔付——你的试错成本有底`,
    en: `QC at the factory gate and again at our warehouse, plus advance compensation — your cost of testing is capped`,
    es: `Doble control de calidad y compensación por adelantado — tu coste de prueba tiene techo`,
    fr: `Double contrôle qualité et indemnisation anticipée — votre coût d'essai est plafonné`,
    pt: `Duplo controle de qualidade e compensação antecipada — seu custo de teste tem teto`,
    ka: `ორმაგი ხარისხის კონტროლი და წინასწარი კომპენსაცია — შენი ცდის ღირებულება შეზღუდულია`,
  }[l]),
};

// ═══ 组装：匹配定位 → 强项翻译（≤2 条）→ 诚实短板+对冲 → 行动兜底 ═══
function buildOne(c: Ctx, l: Lang): string | null {
  if (!c.city && c.area == null && c.emp == null && c.years == null) return null;

  // ① 匹配定位：规模分档
  let loc: string;
  if (c.emp != null && c.emp < 15 && c.years != null && c.years >= 10) loc = T.locMicro(c, l);
  else if (c.emp != null && c.emp < 50 && c.years != null) loc = T.locLean(c, l);
  else if (c.emp != null && c.emp < 200) loc = T.locMid(c, l);
  else if (c.emp != null && c.emp >= 200) loc = T.locBig(c, l);
  else loc = T.locPlain(c, l);

  // ② 强项池（≤2 条）：维度锚定优先（同品类横向对比最有冲击力），其次复购/响应/厂房/徽章/年限
  const strengths: string[] = [];
  if (c.dims && c.catMedians) {
    const anchors = (Object.keys(DIM_NAME.zh) as DimKey[])
      // rep 维度锚定跳过——与下方 repHigh 回头率句说的是同一件事，避免同义重复（锚定留给年限/资质等维度）
      .filter((d) => d !== "rep")
      .map((d) => {
        const v = c.dims?.[d]; const m = c.catMedians?.[d];
        return v != null && m != null ? { d, diff: Math.round(v - m) } : null;
      })
      .filter((x): x is { d: DimKey; diff: number } => x != null && x.diff >= 5)
      .sort((a, b) => b.diff - a.diff);
    if (anchors[0]) strengths.push(T.dimAnchor(anchors[0].d, anchors[0].diff, l));
  }
  const badgeCount = (medalText(c, l) ? 1 : 0) + (c.certPicks.length ? 1 : 0) + (c.isSuper ? 1 : 0);
  const usedYearsInLoc = c.emp != null && c.emp < 50; // 定位句已含年限时不再重复夸年限
  if (strengths.length < 2 && c.rep != null && c.medianRep != null && c.rep >= c.medianRep + 10)
    strengths.push(T.repHigh(c, l));
  if (strengths.length < 2 && c.reply != null && c.reply >= 85)
    strengths.push(T.replyHigh(c, l));
  if (strengths.length < 2 && c.area != null && c.area >= 3000)
    strengths.push(T.areaBig(c, l));
  if (strengths.length < 2 && badgeCount >= 2)
    strengths.push(T.badges(c, l));
  if (strengths.length < 2 && !usedYearsInLoc && c.years != null && c.years >= 15)
    strengths.push(T.yearsOld(c, l));

  // ③ 诚实短板：回头率明显低于中位（≥5 个点的差距才说"低一截"），或数据稀疏档
  let weak: string | null = null;
  if (c.rep != null && c.medianRep != null && c.medianRep - c.rep >= 5) weak = T.repLow(c, l);
  // 数据稀疏档（无认证无徽章无回复率）：强项与短板并存不冲突——强项讲年限，短板讲资质缺失，都是真话
  else if (c.certPicks.length === 0 && c.reply == null && badgeCount === 0) weak = T.sparse(l);

  // ④ 行动收尾
  const cta = weak ? T.ctaWeak(l) : T.ctaStrong(l);

  const parts = [loc, ...strengths, ...(weak ? [weak] : []), cta];
  return parts.join(l === "zh" ? "。" : ". ").replace(/。。/g, "。").replace(/\.\. /g, ". ") + (l === "zh" ? "。" : ".");
}

/** 从当前字段实时组装推荐语（六语）。返回各语言版本；数据不足返回 null。 */
export function buildReviewAllLangs(
  f: Record<string, any>,
  medianRep: number | null,
  dims?: Partial<Record<DimKey, number | null>> | null,
  catMedians?: Partial<Record<DimKey, number | null>> | null
): Partial<Record<Lang, string>> | null {
  const areaRaw = num(f.area_sqm ?? f.areaSqm);
  const empRaw = num(f.employee_count ?? f.employeeCount);
  const yearsRaw = num(f.years);
  const replyRaw = num(f.reply_rate ?? f.replyRate);
  const repRaw = num(f.repurchase_rate ?? f.repurchaseRate);
  const certSum = summarizeCert(typeof f.cert === "string" && f.cert.trim() ? f.cert.trim() : null);
  const c: Ctx = {
    city: (f.location as string) || (f.city as string) || "",
    area: areaRaw != null ? Math.round(areaRaw) : null,
    emp: empRaw != null ? Math.round(empRaw) : null,
    years: yearsRaw != null ? Math.round(yearsRaw) : null,
    reply: replyRaw != null ? Math.round(replyRaw) : null,
    rep: repRaw != null ? Math.round(repRaw) : null,
    score: num(f.score),
    certPicks: certSum?.picks ?? [],
    certCount: certSum?.count ?? 0,
    medal: typeof f.medal === "string" && f.medal.trim() ? f.medal.trim() : null,
    medalLevel: typeof (f.medal_level ?? f.medalLevel) === "string" && String(f.medal_level ?? f.medalLevel).trim() ? String(f.medal_level ?? f.medalLevel).trim() : null,
    isSuper: !!(f.is_super ?? f.isSuper),
    imgGroups: countImageGroups(f.images),
    medianRep,
    dims: dims ?? undefined,
    catMedians: catMedians ?? undefined,
  };
  const out: Partial<Record<Lang, string>> = {};
  for (const l of LANGS) {
    const s = buildOne(c, l);
    if (s) out[l] = s;
  }
  return Object.keys(out).length ? out : null;
}
