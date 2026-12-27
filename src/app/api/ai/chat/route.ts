import { NextResponse } from "next/server";
import { GoogleGenAI, Type, type FunctionDeclaration, type Part } from "@google/genai";

// Pin AI chat serverless function to Asia (Tokyo / Singapore) for minimal latency from Taiwan
export const preferredRegion = ["hnd1", "sin1"];
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getRatesToBase } from "@/lib/rates";
import { formatMoney, type CurrencyCode } from "@/lib/currency";
import {
  generateInstallmentSchedule,
  normalizeInstallmentPlan,
} from "@/lib/installments";
import {
  generateRecurringOccurrences,
  normalizeRecurringPlan,
} from "@/lib/recurring";
import { generateLoanSchedule, normalizeLoanRateChanges } from "@/lib/loans";
import {
  computeIncomeTotals,
  getIncomeOccurrenceForMonth,
  getIncomeSummaryToDate,
  makeLineItemId,
  normalizeIncomeLineItems,
  normalizeIncomeRecurring,
  normalizeIncomeType,
} from "@/lib/incomes";
import type {
  Category,
  Income,
  Ledger,
  Locale,
  MemberProfile,
  PaymentMethodItem,
  ProposedExpense,
  ProposedIncome,
} from "@/types/ledger";

interface ChatRequestPayload {
  message?: string;
  locale: Locale;
  activeLedger: Ledger;
  isCentral?: boolean;
  allLedgers?: Ledger[];
  includedLedgerIds?: string[];
  includeLoansInCentral?: boolean;
  paymentMethods?: PaymentMethodItem[];
  categories: Category[];
  payers: MemberProfile[];
  currentUserId?: string;
  frequentLocations?: string[];
}

const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // 4 MB safety limit

function getTodayTaipei(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY ?? "";
  return key.length > 15 && !key.includes("your-gemini-api-key");
}

/**
 * Calls Gemini with thinkingBudget: 0 for low-latency structured extraction & summaries.
 * Gracefully retries without thinkingConfig if a configured model does not allow budget=0.
 */
async function generateFastContent(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI["models"]["generateContent"]>[0]
) {
  const baseConfig = params.config ?? {};
  try {
    return await ai.models.generateContent({
      ...params,
      config: {
        ...baseConfig,
        thinkingConfig: { thinkingBudget: 0 },
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/thinking|budget|INVALID_ARGUMENT/i.test(msg)) {
      return await ai.models.generateContent(params);
    }
    throw err;
  }
}

function sanitizeAudioMimeType(raw?: string): string {
  const base = (raw || "").split(";")[0].trim().toLowerCase();
  if (
    base === "audio/webm" ||
    base === "audio/mp4" ||
    base === "audio/m4a" ||
    base === "audio/ogg" ||
    base === "audio/wav" ||
    base === "audio/mpeg" ||
    base === "audio/aac"
  ) {
    return base === "audio/m4a" ? "audio/mp4" : base;
  }
  return "audio/webm";
}

function normalizeCurrency(raw?: string, fallback: CurrencyCode = "TWD"): CurrencyCode {
  if (!raw) return fallback;
  const u = raw.trim().toUpperCase();
  if (u === "CNY" || u === "RMB" || u === "人民幣") return "RMB";
  if (u === "NTD" || u === "TWD" || u === "台幣" || u === "元") return "TWD";
  if (u === "JPY" || u === "YEN" || u === "日圓" || u === "日幣") return "JPY";
  if (u === "USD" || u === "美金" || u === "美元") return "USD";
  if (u === "EUR" || u === "歐元") return "EUR";
  if (u === "KRW" || u === "韓元") return "KRW";
  if (u === "GBP" || u === "英鎊") return "GBP";
  return u;
}

const functionDeclarations: FunctionDeclaration[] = [
  {
    name: "propose_expenses",
    description:
      "Use this when the user wants to log, record, or add ONE OR MULTIPLE expenses in a single text or voice message (e.g. '幫我記帳中餐200元', or '幫我記三筆帳，早餐50元中餐150元晚餐200元'). Extract every expense item separately in order.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          description: "Ordered list of one or more expense items to propose for user confirmation.",
          items: {
            type: Type.OBJECT,
            properties: {
              amount: {
                type: Type.NUMBER,
                description: "Positive numeric expense amount.",
              },
              currency: {
                type: Type.STRING,
                description:
                  "Currency code: TWD, RMB, JPY, USD, EUR, KRW, GBP. Default to the chosen ledger's default entry currency if unspecified.",
              },
              category_slug: {
                type: Type.STRING,
                description:
                  "Best matching category slug from the provided category list (e.g. food for Dining Out/外食, ingredients for cooking Ingredients/食材, coffee for Snacks & Drinks/點心飲料, groceries for daily household supplies/日用品, transport, shopping, subscription, fees, telecom, bills, insurance, home, health, tickets, hotel, gifts, other).",
              },
              title: {
                type: Type.STRING,
                description: "Short clean expense item name / what was bought (e.g. '中餐便當', '拉麵', '油漆工程').",
              },
              location: {
                type: Type.STRING,
                description: "Where the expense happened if mentioned (e.g. '全聯', '7-11', '新宿'). Empty string if not mentioned.",
              },
              payment_method: {
                type: Type.STRING,
                description:
                  "Payment method or credit card used if mentioned (match from user's configured payment methods, or 'cash' if cash or unspecified).",
              },
              note: {
                type: Type.STRING,
                description:
                  "Optional extra remarks or details ONLY if the user mentioned additional context beyond the item name and location. Leave empty string otherwise.",
              },
              expense_date: {
                type: Type.STRING,
                description: "Date in YYYY-MM-DD format. Resolve words like 今天/昨天/today/yesterday relative to today.",
              },
              paid_by_name: {
                type: Type.STRING,
                description:
                  "Name of the family member who paid if mentioned (e.g. a spouse or family member name). Leave empty to default to the current user.",
              },
              target_ledger_name: {
                type: Type.STRING,
                description:
                  "When in the Centralized All Ledgers view (or when the user explicitly names a ledger), pick the best matching ledger name from the user's available ledgers.",
              },
              installment_count: {
                type: Type.NUMBER,
                description:
                  "Optional. Total number of installment periods (>= 2) if the user specifies installment payment (e.g. '分6期' -> 6, '12 installments' -> 12). Omit if not paid in installments.",
              },
              installment_frequency: {
                type: Type.STRING,
                description:
                  "Optional. 'monthly' (default for 分期 / 每月) or 'yearly' (for 每年 / 年繳分期). Only set when installment_count >= 2.",
              },
              installment_billing_day: {
                type: Type.NUMBER,
                description:
                  "Optional. Day of month (1-31) when each installment is billed (e.g. '每月15號' -> 15). Defaults to the purchase date's day.",
              },
              installment_billing_month: {
                type: Type.NUMBER,
                description:
                  "Optional. Month of year (1-12) for yearly installments (e.g. '每年3月10號' -> 3).",
              },
              installment_start_offset: {
                type: Type.NUMBER,
                description:
                  "Optional. 0 if first installment bills in the purchase month/year (default), 1 if user says starting next month/year (e.g. '下個月開始扣款').",
              },
              recurring_frequency: {
                type: Type.STRING,
                description:
                  "Optional. 'monthly' or 'yearly' ONLY if this is an ongoing recurring subscription/bill (e.g. Netflix, telecom fee, rent, insurance, 月租費, 訂閱, 年費). Do NOT set if installment_count is set.",
              },
              recurring_billing_day: {
                type: Type.NUMBER,
                description:
                  "Optional. Day of month (1-31) when the recurring expense bills (e.g. '每月10號' -> 10). Defaults to expense_date's day.",
              },
              recurring_billing_month: {
                type: Type.NUMBER,
                description:
                  "Optional. Month of year (1-12) for yearly recurring expenses (e.g. '每年3月15號' -> 3).",
              },
              recurring_end_date: {
                type: Type.STRING,
                description:
                  "Optional. Inclusive end date (YYYY-MM-DD) ONLY if the user explicitly mentions when a recurring subscription ends.",
              },
            },
            required: ["amount", "category_slug", "title", "expense_date"],
          },
        },
      },
      required: ["items"],
    },
  },
  {
    name: "query_expenses",
    description:
      "Use this whenever the user asks ANY question about their expenses, spending summaries, monthly breakdowns, top/biggest purchases, specific items/merchants, subscriptions, loans, ledger comparisons, or who paid more (e.g. 'summarize my spendings this month', 'what was my biggest expense?', '這個月外食花了多少？', '這個月買食材花了多少？', '幫我總結這個月的花費').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        date_from: {
          type: Type.STRING,
          description: "Optional inclusive start date in YYYY-MM-DD.",
        },
        date_to: {
          type: Type.STRING,
          description: "Optional inclusive end date in YYYY-MM-DD.",
        },
        category_slug: {
          type: Type.STRING,
          description: "Optional category slug filter (e.g. food, transport, shopping).",
        },
        paid_by_name: {
          type: Type.STRING,
          description: "Optional payer display name filter.",
        },
        ledger_name: {
          type: Type.STRING,
          description: "Optional specific ledger name filter when querying from All Ledgers view.",
        },
        payment_method: {
          type: Type.STRING,
          description: "Optional payment method or credit card filter (e.g. 'cash' or card name).",
        },
        location: {
          type: Type.STRING,
          description: "Optional location substring filter (e.g. '全聯', 'Costco').",
        },
          keyword: {
            type: Type.STRING,
            description: "Optional item title/note/merchant keyword filter (e.g. 'Netflix', 'coffee', '拉麵').",
          },
        },
      },
    },
    {
      name: "propose_income",
      description:
        "Use this when the user wants to record or log ANY income such as salary, bonus, dividend, freelance/side hustle, refund, or red envelope (e.g. '記錄這個月薪水 65000 扣健保 1050 勞保 1100', '領到年終獎金 120000 扣所得稅 6000', 'log salary 60000 with meal allowance 2400 and tax 1200').",
      parameters: {
        type: Type.OBJECT,
        properties: {
          income_type: {
            type: Type.STRING,
            description:
              "One of: salary, bonus, investment, side, refund, gift, other.",
          },
          title: {
            type: Type.STRING,
            description: "Clean title, e.g. '12月薪資', '年終獎金', 'December Salary', 'Q4 Bonus'.",
          },
          base_amount: {
            type: Type.NUMBER,
            description: "Nominal / base income amount before custom earnings & deductions.",
          },
          currency: {
            type: Type.STRING,
            description: "Currency code (TWD, USD, RMB, JPY, EUR, KRW, GBP). Defaults to TWD.",
          },
          earnings: {
            type: Type.ARRAY,
            description: "Optional additional earnings/allowances (e.g. Meal Allowance, Overtime).",
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                amount: { type: Type.NUMBER },
              },
              required: ["label", "amount"],
            },
          },
          deductions: {
            type: Type.ARRAY,
            description: "Optional deductions/withholdings (e.g. Labor Insurance, Health Insurance, Income Tax, 2nd-Gen NHI, Voluntary Pension).",
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                amount: { type: Type.NUMBER },
              },
              required: ["label", "amount"],
            },
          },
          income_date: {
            type: Type.STRING,
            description: "Date in YYYY-MM-DD format.",
          },
          payer: {
            type: Type.STRING,
            description: "Optional employer / payer name.",
          },
          deposit_account: {
            type: Type.STRING,
            description: "Optional bank or deposit account name.",
          },
          received_by_name: {
            type: Type.STRING,
            description: "Optional family member who received the income.",
          },
          target_ledger_name: {
            type: Type.STRING,
            description:
              "When in All Ledgers view (or when the user mentions a specific ledger, e.g. a refund for a travel ledger or salary for a salary ledger), pick the best matching ledger name from the user's available ledgers.",
          },
          note: {
            type: Type.STRING,
            description: "Optional note.",
          },
        },
        required: ["income_type", "title", "base_amount", "income_date"],
      },
    },
    {
      name: "query_incomes",
      description:
        "Use this whenever the user asks about their income, salary, bonuses, deductions, taxes withheld, or net earnings (e.g. '這個月賺多少？', '今年獎金總共領了多少？', 'how much income did I earn this month?').",
      parameters: {
        type: Type.OBJECT,
        properties: {
          date_from: {
            type: Type.STRING,
            description: "Optional inclusive start date in YYYY-MM-DD.",
          },
          date_to: {
            type: Type.STRING,
            description: "Optional inclusive end date in YYYY-MM-DD.",
          },
          income_type: {
            type: Type.STRING,
            description: "Optional income type filter: salary, bonus, investment, side, refund, gift, other.",
          },
          ledger_name: {
            type: Type.STRING,
            description: "Optional specific ledger name filter when querying from All Ledgers view.",
          },
          keyword: {
            type: Type.STRING,
            description: "Optional substring filter on title/payer/note.",
          },
        },
      },
    },
  ];

function matchLedgerByName(name: string | undefined, ledgers: Ledger[]): Ledger | undefined {
  if (!name || ledgers.length === 0) return undefined;
  const q = name.trim().toLowerCase();
  if (!q) return undefined;
  return (
    ledgers.find(
      (l) => l.nameZh.toLowerCase() === q || l.nameEn.toLowerCase() === q
    ) ??
    ledgers.find(
      (l) => l.nameZh.toLowerCase().includes(q) || l.nameEn.toLowerCase().includes(q) || q.includes(l.nameZh.toLowerCase())
    )
  );
}

function matchPaymentMethod(
  raw: string | undefined,
  paymentMethods: PaymentMethodItem[]
): string {
  const q = (raw ?? "").trim();
  if (!q || /^cash$|現金/i.test(q)) return "cash";
  const lower = q.toLowerCase();
  const exact = paymentMethods.find((m) => m.name.toLowerCase() === lower);
  if (exact) return exact.name;
  const partial = paymentMethods.find(
    (m) => m.name.toLowerCase().includes(lower) || lower.includes(m.name.toLowerCase())
  );
  return partial ? partial.name : q;
}

function buildProposalFromRaw(
  raw: Record<string, unknown>,
  ctx: {
    activeLedger: Ledger;
    isCentral: boolean;
    allLedgers: Ledger[];
    includedLedgerIds: string[];
    paymentMethods: PaymentMethodItem[];
    categories: Category[];
    payers: MemberProfile[];
    authUserId?: string;
    ratesToBase: Record<string, number>;
    today: string;
    fallbackTitle: string;
  }
): ProposedExpense {
  const targetName =
    typeof raw.target_ledger_name === "string" ? raw.target_ledger_name : undefined;
  const matchedLedger = matchLedgerByName(targetName, ctx.allLedgers);

  const fallbackLedger =
    ctx.allLedgers.find((l) => ctx.includedLedgerIds.includes(l.id)) ??
    ctx.allLedgers[0] ??
    ctx.activeLedger;

  const chosenLedger = ctx.isCentral
    ? (matchedLedger ?? fallbackLedger)
    : (matchedLedger ?? ctx.activeLedger);

  const amount = Number(raw.amount) || 0;
  const currency = normalizeCurrency(
    typeof raw.currency === "string" ? raw.currency : undefined,
    chosenLedger.defaultEntryCurrency
  );
  const exchangeRate =
    currency === chosenLedger.baseCurrency
      ? 1
      : (ctx.ratesToBase[currency] ?? 1);

  const slug =
    typeof raw.category_slug === "string" ? raw.category_slug.trim().toLowerCase() : "other";
  const matchedCategory =
    ctx.categories.find(
      (c) =>
        c.slug?.toLowerCase() === slug ||
        c.id.toLowerCase() === slug ||
        c.nameZh.toLowerCase() === slug ||
        c.nameEn.toLowerCase() === slug
    ) ??
    ctx.categories.find((c) => c.slug === "other") ??
    ctx.categories[ctx.categories.length - 1];

  const rawPayer = typeof raw.paid_by_name === "string" ? raw.paid_by_name.trim() : "";
  const defaultPayer =
    ctx.payers.find((p) => p.id === ctx.authUserId) ??
    ctx.payers[0] ?? { id: ctx.authUserId ?? "me", displayName: "Me" };

  let chosenPayer = defaultPayer;
  if (rawPayer) {
    const directMatch = ctx.payers.find(
      (p) => p.displayName.toLowerCase() === rawPayer.toLowerCase()
    );
    if (directMatch) {
      chosenPayer = directMatch;
    } else if (/老婆|太太|老公|先生|wife|husband|partner/i.test(rawPayer)) {
      const other = ctx.payers.find((p) => p.id !== defaultPayer.id);
      if (other) chosenPayer = other;
    }
  }

  const rawTitle = typeof raw.title === "string" ? raw.title.trim() : "";
  const rawNote = typeof raw.note === "string" ? raw.note.trim() : "";
  const rawLocation = typeof raw.location === "string" ? raw.location.trim() : "";
  const rawPayment =
    typeof raw.payment_method === "string" ? raw.payment_method.trim() : "";

  const expenseDate =
    typeof raw.expense_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.expense_date)
      ? raw.expense_date
      : ctx.today;

  const installment =
    typeof raw.installment_count === "number" && raw.installment_count >= 2
      ? normalizeInstallmentPlan(
          {
            count: raw.installment_count,
            frequency: raw.installment_frequency,
            billingDay: raw.installment_billing_day,
            billingMonth: raw.installment_billing_month,
            startOffset: raw.installment_start_offset,
          },
          expenseDate
        )
      : null;

  const recurring =
    !installment &&
    typeof raw.recurring_frequency === "string" &&
    (raw.recurring_frequency === "monthly" || raw.recurring_frequency === "yearly")
      ? normalizeRecurringPlan(
          {
            frequency: raw.recurring_frequency,
            billingDay: raw.recurring_billing_day,
            billingMonth: raw.recurring_billing_month,
            endDate: raw.recurring_end_date,
          },
          expenseDate
        )
      : null;

  return {
    ledgerId: chosenLedger.id,
    categoryId: matchedCategory?.id ?? "other",
    amount,
    currency,
    exchangeRate,
    title: rawTitle || rawNote || ctx.fallbackTitle,
    note: rawTitle ? rawNote : "",
    location: rawLocation,
    paymentMethod: matchPaymentMethod(rawPayment, ctx.paymentMethods),
    expenseDate,
    paidBy: chosenPayer.displayName,
    paidById: chosenPayer.id,
    installment,
    recurring,
  };
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  let body: ChatRequestPayload;
  let audioPart: Part | null = null;

  // Run Supabase auth check in parallel with receiving & encoding audio FormData
  const authPromise = (async () => {
    const sb = await createServerSupabaseClient();
    if (!sb) return { supabase: null, user: null };
    const {
      data: { user },
    } = await sb.auth.getUser();
    return { supabase: sb, user };
  })();

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const payloadStr = form.get("payload");
      const audioEntry = form.get("audio");

      if (typeof payloadStr !== "string") {
        return NextResponse.json({ error: "Missing payload metadata" }, { status: 400 });
      }
      body = JSON.parse(payloadStr) as ChatRequestPayload;

      if (!(audioEntry instanceof Blob) || audioEntry.size === 0) {
        return NextResponse.json({ error: "Empty audio recording" }, { status: 400 });
      }
      if (audioEntry.size > MAX_AUDIO_BYTES) {
        return NextResponse.json({ error: "Audio clip too large (max 4 MB)" }, { status: 413 });
      }

      const buf = Buffer.from(await audioEntry.arrayBuffer());
      const mimeType = sanitizeAudioMimeType(
        (form.get("mimeType") as string | null) || audioEntry.type
      );

      audioPart = {
        inlineData: {
          mimeType,
          data: buf.toString("base64"),
        },
      };
    } else {
      body = (await request.json()) as ChatRequestPayload;
    }
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const message = (body.message ?? "").trim();
  if (!message && !audioPart) {
    return NextResponse.json({ error: "Empty message" }, { status: 400 });
  }

  if (!isGeminiConfigured()) {
    if (audioPart) {
      return NextResponse.json(
        {
          configured: false,
          error:
            body.locale === "en"
              ? "Voice input requires GEMINI_API_KEY in server environment."
              : "語音記帳需要設定 GEMINI_API_KEY。",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({
      configured: false,
      fallback: true,
    });
  }

  const { supabase, user } = await authPromise;
  let authUserId = body.currentUserId;
  if (supabase) {
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    authUserId = user.id;
  }

  const today = getTodayTaipei();
  const locale = body.locale === "en" ? "en" : "zh-TW";
  const activeLedger = body.activeLedger;
  const isCentral = Boolean(body.isCentral);
  const allLedgers = body.allLedgers?.length ? body.allLedgers : [activeLedger];
  const includedLedgerIds =
    body.includedLedgerIds ?? allLedgers.map((l) => l.id);
  const paymentMethods = body.paymentMethods ?? [];
  const categories = body.categories ?? [];
  const payers = body.payers ?? [];
  const frequentLocations = Array.isArray(body.frequentLocations)
    ? Array.from(
        new Set(
          body.frequentLocations
            .filter((loc): loc is string => typeof loc === "string")
            .map((loc) => loc.trim())
            .filter((loc) => loc.length > 0 && loc.length <= 60)
        )
      ).slice(0, 40)
    : [];

  const categoryListText = categories
    .map((c) => `- ${c.slug || c.id}: ${c.nameZh} / ${c.nameEn}`)
    .join("\n");
  const payerListText = payers.map((p) => `- ${p.displayName}`).join("\n");
  const paymentListText = [
    "- cash (現金 / default)",
    ...paymentMethods.map((m) => `- ${m.name} (${m.type})`),
  ].join("\n");
  const ledgerListText = allLedgers
    .map(
      (l) =>
        `- ${l.nameZh} (default currency: ${l.defaultEntryCurrency}${
          isCentral ? `, included in overview: ${includedLedgerIds.includes(l.id) ? "yes" : "no"}` : ""
        })`
    )
    .join("\n");

  const activeScopeLine = isCentral
    ? `Active view: CENTRALIZED ALL LEDGERS OVERVIEW (aggregating currently included ledgers). When calling propose_expenses or propose_income, ALWAYS set target_ledger_name to the single best matching ledger from Available ledgers.`
    : `Active ledger: "${activeLedger.nameZh}" (base currency: ${activeLedger.baseCurrency}, default entry currency: ${activeLedger.defaultEntryCurrency})`;

  const frequentLocationsBlock =
    frequentLocations.length > 0
      ? `\nUser's frequent stores / locations (prefer these exact spellings when they match what the user said):\n${frequentLocations.map((loc) => `- ${loc}`).join("\n")}`
      : "";

  const systemInstruction = `You are a concise, helpful family expense-tracking assistant inside the Family Ledger app.
Today's date (Asia/Taipei): ${today}
${activeScopeLine}
Available ledgers:
${ledgerListText}
Available categories:
${categoryListText}
Available payment methods:
${paymentListText}
Family members:
${payerListText}${frequentLocationsBlock}

Rules:
1. If the user speaks or writes about logging/recording one or more expenses, ALWAYS call propose_expenses with every distinct expense as its own element in the items array (in the order mentioned). Put the item name in "title", store/place in "location" if mentioned, matched card/method in "payment_method" (default "cash"), and ONLY extra remarks in "note". Distinguish food (外食 / Dining Out: restaurants, takeout, bento, prepared meals eaten out), ingredients (食材 / Ingredients: raw/fresh groceries, vegetables, meat, fruit, eggs, milk, seasonings for cooking), and groceries (日用品 / household essentials like tissue, detergent, toiletries). If the user mentions installments (e.g. 分6期, 分12期每月15號, 3 yearly installments), set "amount" to the TOTAL purchase amount and populate installment_count, installment_frequency, installment_billing_day, installment_billing_month (if yearly), and installment_start_offset (1 if next month/year, else 0). If the user mentions an ongoing recurring subscription/bill (e.g. 中華電信月租費 599 每月10號, Netflix 390 每月15號定期扣款, 保險年費 12000 每年3月), set "amount" to the PER-PERIOD charge and populate recurring_frequency ("monthly" or "yearly"), recurring_billing_day, recurring_billing_month (if yearly), and optional recurring_end_date. Never set both installment and recurring on the same item, and never merge separate items into one total.
2. If the user speaks or writes about logging/recording income (salary, bonus, dividend, freelance, refund, red envelope, 薪水, 獎金, 股息, 收入), ALWAYS call propose_income, separating base_amount, any earnings/allowances (加項/津貼/加班費), and any deductions (扣項/勞保/健保/所得稅/勞退/二代健保).
3. If the user asks about their spending, call query_expenses. If they ask about their income, salary, bonuses, or deductions, call query_incomes.
4. If an audio clip is silent, unclear, or contains no record/question, politely ask the user to repeat it.
5. Reply in ${locale === "zh-TW" ? "Traditional Chinese (繁體中文)" : "English"} matching the user's tone. Keep simple answers to 1-3 sentences; for summaries, use a short overview line followed by 3-5 clean bullet points (no markdown tables).`;

  const userParts: Part[] = audioPart
    ? [
        audioPart,
        {
          text: "Listen carefully to this voice message. Call propose_expenses for expenses, propose_income for salary/bonus/income, query_expenses for spending questions, or query_incomes for income questions.",
        },
      ]
    : [{ text: message }];

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  try {
    const firstTurn = await generateFastContent(ai, {
      model,
      contents: [{ role: "user", parts: userParts }],
      config: {
        systemInstruction,
        temperature: 0.1,
        tools: [{ functionDeclarations }],
      },
    });

    const fnCalls = firstTurn.functionCalls ?? [];

    // Branch A: One or multiple Expense Proposals (Confirm-Before-Save)
    const proposalCalls = fnCalls.filter(
      (c) => c.name === "propose_expenses" || c.name === "propose_expense"
    );
    if (proposalCalls.length > 0) {
      const rawItems: Record<string, unknown>[] = [];

      for (const call of proposalCalls) {
        const args = (call.args ?? {}) as Record<string, unknown>;
        if (Array.isArray(args.items)) {
          for (const item of args.items) {
            if (item && typeof item === "object") {
              rawItems.push(item as Record<string, unknown>);
            }
          }
        } else if (typeof args.amount !== "undefined") {
          rawItems.push(args);
        }
      }

      // Skip live external FX fetch when every item is already in the ledger's base currency
      const needsForeignRates = rawItems.some((raw) => {
        const matchedTarget = matchLedgerByName(
          typeof raw.target_ledger_name === "string" ? raw.target_ledger_name : undefined,
          allLedgers
        );
        const chosenLedger = isCentral
          ? matchedTarget ??
            allLedgers.find((l) => includedLedgerIds.includes(l.id)) ??
            allLedgers[0] ??
            activeLedger
          : matchedTarget ?? activeLedger;
        const cur = normalizeCurrency(
          typeof raw.currency === "string" ? raw.currency : undefined,
          chosenLedger.defaultEntryCurrency || "TWD"
        );
        return cur !== activeLedger.baseCurrency;
      });
      const ratesToBase: Record<string, number> = needsForeignRates
        ? (await getRatesToBase(activeLedger.baseCurrency)).ratesToBase
        : { [activeLedger.baseCurrency]: 1 };

      const proposals = rawItems
        .map((raw) =>
          buildProposalFromRaw(raw, {
            activeLedger,
            isCentral,
            allLedgers,
            includedLedgerIds,
            paymentMethods,
            categories,
            payers,
            authUserId,
            ratesToBase,
            today,
            fallbackTitle: message || (locale === "zh-TW" ? "語音消費紀錄" : "Voice expense"),
          })
        )
        .filter((p) => p.amount > 0);

      if (proposals.length > 0) {
        return NextResponse.json({
          configured: true,
          provider: "gemini",
          type: "proposals",
          proposals,
          proposal: proposals[0],
        });
      }
    }

    // Branch A2: Income Proposal (Confirm-Before-Save)
    const incomeProposalCall = fnCalls.find((c) => c.name === "propose_income");
    if (incomeProposalCall) {
      const args = (incomeProposalCall.args ?? {}) as Record<string, unknown>;
      const matchedTargetLedger = matchLedgerByName(
        typeof args.target_ledger_name === "string" ? args.target_ledger_name : undefined,
        allLedgers
      );
      const chosenLedger = isCentral
        ? matchedTargetLedger ??
          allLedgers.find((l) => includedLedgerIds.includes(l.id)) ??
          allLedgers[0] ??
          activeLedger
        : matchedTargetLedger ?? activeLedger;

      const currency = normalizeCurrency(
        typeof args.currency === "string" ? args.currency : undefined,
        chosenLedger.defaultEntryCurrency || "TWD"
      );
      const exchangeRate =
        currency === activeLedger.baseCurrency
          ? 1
          : ((await getRatesToBase(activeLedger.baseCurrency)).ratesToBase[currency] ?? 1);
      const defaultRecipient =
        payers.find((p) => p.id === authUserId) ??
        payers[0] ?? { id: authUserId ?? "me", displayName: "Me" };
      const rawRec = typeof args.received_by_name === "string" ? args.received_by_name.trim() : "";
      const chosenRecipient =
        (rawRec
          ? payers.find((p) => p.displayName.toLowerCase() === rawRec.toLowerCase())
          : undefined) ?? defaultRecipient;

      const earnings = normalizeIncomeLineItems(args.earnings).map((e) => ({
        ...e,
        id: makeLineItemId(),
      }));
      const deductions = normalizeIncomeLineItems(args.deductions).map((d) => ({
        ...d,
        id: makeLineItemId(),
      }));
      const incomeDate =
        typeof args.income_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.income_date)
          ? args.income_date
          : today;

      const incomeProposal: ProposedIncome = {
        ledgerId: chosenLedger.id,
        isShared: chosenLedger.isShared,
        incomeType: normalizeIncomeType(args.income_type),
        title:
          (typeof args.title === "string" && args.title.trim()) ||
          (locale === "zh-TW" ? "收入紀錄" : "Income"),
        payer: typeof args.payer === "string" ? args.payer.trim() : "",
        depositAccount:
          typeof args.deposit_account === "string" ? args.deposit_account.trim() : "",
        receivedBy: chosenRecipient.displayName,
        receivedById: chosenRecipient.id,
        incomeDate,
        currency,
        exchangeRate,
        baseAmountRaw: Math.max(0, Number(args.base_amount) || 0),
        earnings,
        deductions,
        recurring: null,
        note: typeof args.note === "string" ? args.note.trim() : "",
        source: "ai",
      };

      return NextResponse.json({
        configured: true,
        provider: "gemini",
        type: "income_proposal",
        incomeProposal,
      });
    }

    // Branch B2: Income Q&A against RLS-scoped Supabase incomes
    const queryIncomeCall = fnCalls.find((c) => c.name === "query_incomes");
    if (queryIncomeCall) {
      if (!supabase) {
        return NextResponse.json({ configured: true, fallback: true });
      }
      const args = (queryIncomeCall.args ?? {}) as Record<string, unknown>;
      const dateFrom = typeof args.date_from === "string" ? args.date_from : undefined;
      const dateTo = typeof args.date_to === "string" ? args.date_to : undefined;
      const typeFilter =
        typeof args.income_type === "string" ? args.income_type.toLowerCase() : undefined;
      const ledgerNameFilter =
        typeof args.ledger_name === "string" ? args.ledger_name.trim() : undefined;
      const kwFilter =
        typeof args.keyword === "string" ? args.keyword.trim().toLowerCase() : undefined;

      let targetLedgerIds: string[];
      if (ledgerNameFilter) {
        const matched = matchLedgerByName(ledgerNameFilter, allLedgers);
        targetLedgerIds = matched ? [matched.id] : includedLedgerIds;
      } else if (isCentral) {
        targetLedgerIds = includedLedgerIds;
      } else {
        targetLedgerIds = [activeLedger.id];
      }
      const targetLedgerIdSet = new Set(targetLedgerIds);

      const incRes = await supabase
        .from("incomes")
        .select("*")
        .order("income_date", { ascending: false })
        .limit(400);

      const rawRows = (!incRes.error && Array.isArray(incRes.data) ? incRes.data : []) as Record<
        string,
        unknown
      >[];

      let totalBaseGross = 0;
      let totalBaseDeductions = 0;
      let totalBaseNet = 0;
      const byType: Record<string, number> = {};
      const dedBreakdown: Record<string, number> = {};
      const itemsSummary: {
        date: string;
        title: string;
        type: string;
        gross: number;
        deductions: number;
        net: number;
      }[] = [];

      const fromMonth = dateFrom ? dateFrom.slice(0, 7) : undefined;
      const toMonth = (dateTo || today).slice(0, 7);

      for (const r of rawRows) {
        if (r.deleted_at) continue;
        const rowLedgerId =
          typeof r.ledger_id === "string" && r.ledger_id.trim()
            ? r.ledger_id.trim()
            : allLedgers[0]?.id ?? "";
        if (targetLedgerIdSet.size > 0 && rowLedgerId && !targetLedgerIdSet.has(rowLedgerId)) {
          continue;
        }
        const incType = normalizeIncomeType(r.income_type);
        if (typeFilter && incType !== typeFilter) continue;
        const incTitle = String(r.title || "Income");
        const incPayer = typeof r.payer === "string" ? r.payer : "";
        const incNote = typeof r.note === "string" ? r.note : "";
        if (kwFilter && !`${incTitle} ${incPayer} ${incNote}`.toLowerCase().includes(kwFilter)) {
          continue;
        }
        const incDate = String(r.income_date || today);
        const earnings = normalizeIncomeLineItems(r.earnings);
        const deductions = normalizeIncomeLineItems(r.deductions);
        const exRate = Number(r.exchange_rate) || 1;
        const baseRaw = Number(r.base_amount_raw) || 0;
        const rec = normalizeIncomeRecurring(r.recurring, incDate);
        const totals = computeIncomeTotals(baseRaw, earnings, deductions, exRate);

        const pseudoIncome: Income = {
          id: String(r.id),
          ledgerId: rowLedgerId,
          isShared: Boolean(r.is_shared),
          incomeType: incType,
          title: incTitle,
          payer: incPayer,
          depositAccount: typeof r.deposit_account === "string" ? r.deposit_account : "",
          receivedBy: "Member",
          incomeDate: incDate,
          currency: (r.currency as CurrencyCode) || "TWD",
          exchangeRate: exRate,
          baseAmountRaw: totals.baseAmountRaw,
          earnings,
          deductions,
          grossAmount: totals.grossAmount,
          netAmount: totals.netAmount,
          baseNetAmount: totals.baseNetAmount,
          recurring: rec,
          note: incNote,
          source: "manual",
        };

        let factor = 0;
        if (!rec) {
          if (dateFrom && incDate < dateFrom) continue;
          if (dateTo && incDate > dateTo) continue;
          factor = 1;
        } else if (fromMonth && fromMonth === toMonth) {
          const occ = getIncomeOccurrenceForMonth(pseudoIncome, fromMonth);
          if (!occ) continue;
          factor = 1;
        } else {
          const sum = getIncomeSummaryToDate(pseudoIncome, dateTo || today);
          factor = sum.billedCount;
          if (factor <= 0) continue;
        }

        const bGross = totals.baseGrossAmount * factor;
        const bDed = totals.baseDeductionsTotal * factor;
        const bNet = totals.baseNetAmount * factor;
        totalBaseGross += bGross;
        totalBaseDeductions += bDed;
        totalBaseNet += bNet;
        byType[incType] = (byType[incType] ?? 0) + bNet;
        for (const d of deductions) {
          dedBreakdown[d.label] = (dedBreakdown[d.label] ?? 0) + d.amount * exRate * factor;
        }
        itemsSummary.push({
          date: incDate,
          title: incTitle,
          type: incType,
          gross: Math.round(bGross),
          deductions: Math.round(bDed),
          net: Math.round(bNet),
        });
      }

      const toolResult = {
        base_currency: activeLedger.baseCurrency,
        count: itemsSummary.length,
        total_gross: Math.round(totalBaseGross),
        total_deductions: Math.round(totalBaseDeductions),
        total_net: Math.round(totalBaseNet),
        formatted_net: formatMoney(totalBaseNet, activeLedger.baseCurrency, locale),
        by_type: byType,
        deductions_breakdown: dedBreakdown,
        items: itemsSummary.slice(0, 20),
      };

      const modelContent =
        firstTurn.candidates?.[0]?.content ?? {
          role: "model",
          parts: [{ functionCall: queryIncomeCall }],
        };

      const secondTurn = await generateFastContent(ai, {
        model,
        contents: [
          { role: "user", parts: userParts },
          modelContent,
          {
            role: "user",
            parts: [
              {
                functionResponse: {
                  ...(queryIncomeCall.id ? { id: queryIncomeCall.id } : {}),
                  name: queryIncomeCall.name || "query_incomes",
                  response: toolResult,
                },
              },
            ],
          },
        ],
        config: {
          systemInstruction,
          temperature: 0.2,
        },
      });

      return NextResponse.json({
        configured: true,
        provider: "gemini",
        type: "answer",
        text: secondTurn.text || toolResult.formatted_net,
      });
    }

    // Branch B: Spending Q&A against real RLS-scoped Supabase data
    const queryCall = fnCalls.find((c) => c.name === "query_expenses");
    if (queryCall) {
      const args = (queryCall.args ?? {}) as Record<string, unknown>;
      const dateFrom = typeof args.date_from === "string" ? args.date_from : undefined;
      const dateTo = typeof args.date_to === "string" ? args.date_to : undefined;
      const categorySlug =
        typeof args.category_slug === "string" ? args.category_slug.toLowerCase() : undefined;
      const paidByName =
        typeof args.paid_by_name === "string" ? args.paid_by_name.trim() : undefined;
      const ledgerNameFilter =
        typeof args.ledger_name === "string" ? args.ledger_name.trim() : undefined;
      const paymentFilter =
        typeof args.payment_method === "string" ? args.payment_method.trim() : undefined;
      const locationFilter =
        typeof args.location === "string" ? args.location.trim() : undefined;
      const keywordFilter =
        typeof args.keyword === "string" ? args.keyword.trim().toLowerCase() : undefined;

      if (!supabase) {
        return NextResponse.json({ configured: true, fallback: true });
      }

      let targetLedgerIds: string[];
      if (ledgerNameFilter) {
        const matched = matchLedgerByName(ledgerNameFilter, allLedgers);
        targetLedgerIds = matched ? [matched.id] : includedLedgerIds;
      } else if (isCentral) {
        targetLedgerIds = includedLedgerIds;
      } else {
        targetLedgerIds = [activeLedger.id];
      }

      let rawList: {
        ledger_id: string;
        amount: number;
        currency: string;
        base_amount: number;
        expense_date: string;
        title?: string;
        note: string;
        location?: string;
        payment_method?: string | null;
        category_id: string | null;
        paid_by: string;
        installment?: unknown;
        recurring?: unknown;
        deleted_at?: string | null;
      }[] = [];

      if (targetLedgerIds.length > 0) {
        const buildQuery = (selectCols: string, applyDateFromInSql: boolean) => {
          let q = supabase
            .from("expenses")
            .select(selectCols)
            .in("ledger_id", targetLedgerIds);

          if (applyDateFromInSql && dateFrom) q = q.gte("expense_date", dateFrom);
          if (dateTo) q = q.lte("expense_date", dateTo);

          if (categorySlug) {
            const cat = categories.find(
              (c) =>
                c.slug?.toLowerCase() === categorySlug ||
                c.id.toLowerCase() === categorySlug ||
                c.nameZh.toLowerCase() === categorySlug ||
                c.nameEn.toLowerCase() === categorySlug
            );
            if (cat) q = q.eq("category_id", cat.id);
          }

          if (paidByName) {
            const directPayer = payers.find(
              (p) => p.displayName.toLowerCase() === paidByName.toLowerCase()
            );
            if (directPayer) q = q.eq("paid_by", directPayer.id);
          }

          if (paymentFilter) {
            const matchedPm = matchPaymentMethod(paymentFilter, paymentMethods);
            q = q.ilike("payment_method", `%${matchedPm}%`);
          }

          if (locationFilter) {
            q = q.ilike("location", `%${locationFilter}%`);
          }

          return q.order("expense_date", { ascending: false }).limit(800);
        };

        const baseCols =
          "ledger_id, amount, currency, base_amount, expense_date, title, note, location, payment_method, category_id, paid_by";
        let firstRes = await buildQuery(`${baseCols}, installment, recurring, deleted_at`, false);
        if (firstRes.error && firstRes.error.message?.includes("deleted_at")) {
          firstRes = await buildQuery(`${baseCols}, installment, recurring`, false);
        }
        if (firstRes.error && firstRes.error.message?.includes("recurring")) {
          const fallbackInstRes = await buildQuery(`${baseCols}, installment`, false);
          if (fallbackInstRes.error && fallbackInstRes.error.message?.includes("installment")) {
            const fallbackBaseRes = await buildQuery(baseCols, true);
            if (fallbackBaseRes.error) throw fallbackBaseRes.error;
            rawList = (fallbackBaseRes.data ?? []) as unknown as typeof rawList;
          } else if (fallbackInstRes.error) {
            throw fallbackInstRes.error;
          } else {
            rawList = (fallbackInstRes.data ?? []) as unknown as typeof rawList;
          }
        } else if (firstRes.error && firstRes.error.message?.includes("installment")) {
          const fallbackBaseRes = await buildQuery(baseCols, true);
          if (fallbackBaseRes.error) throw fallbackBaseRes.error;
          rawList = (fallbackBaseRes.data ?? []) as unknown as typeof rawList;
        } else if (firstRes.error) {
          throw firstRes.error;
        } else {
          rawList = (firstRes.data ?? []) as unknown as typeof rawList;
        }
      }

      // Cash-flow accurate date filtering:
      // - Installments: full total if All Time; sliced periods inside [dateFrom, dateTo] if date-filtered
      // - Recurring: billed occurrences up to today if All Time; occurrences inside [dateFrom, dateTo] if date-filtered
      const hasDateFilter = Boolean(dateFrom || dateTo);
      const list: {
        ledger_id: string;
        base_amount: number;
        date: string;
        title: string;
        location: string;
        payment_method?: string | null;
        category_id: string | null;
        paid_by: string;
        kind: "expense" | "installment" | "recurring" | "loan";
      }[] = [];

      for (const r of rawList) {
        if (r.deleted_at) continue;
        const itemTitle = (r.title || r.note || "").trim();
        const itemLoc = (r.location || "").trim();
        if (keywordFilter) {
          const haystack = `${itemTitle} ${r.note || ""} ${itemLoc}`.toLowerCase();
          if (!haystack.includes(keywordFilter)) continue;
        }
        const instPlan = normalizeInstallmentPlan(r.installment, r.expense_date);
        const recPlan = !instPlan ? normalizeRecurringPlan(r.recurring, r.expense_date) : null;

        if (hasDateFilter && instPlan) {
          const schedule = generateInstallmentSchedule(
            {
              amount: Number(r.amount || 0),
              baseAmount: Number(r.base_amount || 0),
              currency: r.currency || activeLedger.baseCurrency,
              expenseDate: r.expense_date,
              installment: instPlan,
            },
            activeLedger.baseCurrency
          );
          for (const entry of schedule) {
            if (dateFrom && entry.date < dateFrom) continue;
            if (dateTo && entry.date > dateTo) continue;
            list.push({
              ledger_id: r.ledger_id,
              base_amount: entry.baseAmount,
              date: entry.date,
              title: itemTitle,
              location: itemLoc,
              payment_method: r.payment_method,
              category_id: r.category_id,
              paid_by: r.paid_by,
              kind: "installment",
            });
          }
        } else if (recPlan) {
          const occurrences = generateRecurringOccurrences(
            {
              amount: Number(r.amount || 0),
              baseAmount: Number(r.base_amount || 0),
              expenseDate: r.expense_date,
              recurring: recPlan,
            },
            {
              fromDate: dateFrom,
              toDate: dateTo || today,
            }
          );
          for (const occ of occurrences) {
            list.push({
              ledger_id: r.ledger_id,
              base_amount: occ.baseAmount,
              date: occ.date,
              title: itemTitle,
              location: itemLoc,
              payment_method: r.payment_method,
              category_id: r.category_id,
              paid_by: r.paid_by,
              kind: "recurring",
            });
          }
        } else {
          if (dateFrom && r.expense_date < dateFrom) continue;
          if (dateTo && r.expense_date > dateTo) continue;
          list.push({
            ledger_id: r.ledger_id,
            base_amount: Number(r.base_amount || 0),
            date: r.expense_date,
            title: itemTitle,
            location: itemLoc,
            payment_method: r.payment_method,
            category_id: r.category_id,
            paid_by: r.paid_by,
            kind: instPlan ? "installment" : "expense",
          });
        }
      }

      // Also include standalone Loan payments in All Ledgers view (cash-flow accurate) when enabled
      const includeLoans = isCentral && body.includeLoansInCentral !== false && !ledgerNameFilter;
      if (includeLoans && !locationFilter) {
        const buildLoanQuery = (includeRateChanges: boolean) => {
          let q = supabase
            .from("loans")
            .select(
              includeRateChanges
                ? "name, category_id, paid_by, principal, currency, exchange_rate, annual_rate, rate_changes, term_months, grace_months, repayment_method, start_date, billing_day, payment_method, deleted_at"
                : "name, category_id, paid_by, principal, currency, exchange_rate, annual_rate, term_months, grace_months, repayment_method, start_date, billing_day, payment_method"
            );

          if (categorySlug) {
            const cat = categories.find(
              (c) =>
                c.slug?.toLowerCase() === categorySlug ||
                c.id.toLowerCase() === categorySlug ||
                c.nameZh.toLowerCase() === categorySlug ||
                c.nameEn.toLowerCase() === categorySlug
            );
            if (cat) q = q.eq("category_id", cat.id);
          }
          if (paidByName) {
            const directPayer = payers.find(
              (p) => p.displayName.toLowerCase() === paidByName.toLowerCase()
            );
            if (directPayer) q = q.eq("paid_by", directPayer.id);
          }
          if (paymentFilter) {
            const matchedPm = matchPaymentMethod(paymentFilter, paymentMethods);
            q = q.ilike("payment_method", `%${matchedPm}%`);
          }
          return q;
        };

        let loanRows: Record<string, unknown>[] = [];
        const firstLoanRes = await buildLoanQuery(true);
        if (
          firstLoanRes.error &&
          (firstLoanRes.error.message?.includes("rate_changes") ||
            firstLoanRes.error.message?.includes("deleted_at"))
        ) {
          const fallbackLoanRes = await buildLoanQuery(false);
          if (!fallbackLoanRes.error && Array.isArray(fallbackLoanRes.data)) {
            loanRows = fallbackLoanRes.data as unknown as Record<string, unknown>[];
          }
        } else if (!firstLoanRes.error && Array.isArray(firstLoanRes.data)) {
          loanRows = firstLoanRes.data as unknown as Record<string, unknown>[];
        }

        if (loanRows.length > 0) {
          const upperBound = dateTo || today;
          for (const lr of loanRows) {
            if (lr.deleted_at) continue;
            const loanName = typeof lr.name === "string" && lr.name.trim() ? lr.name.trim() : locale === "zh-TW" ? "貸款還款" : "Loan payment";
            if (keywordFilter && !loanName.toLowerCase().includes(keywordFilter)) continue;
            const schedule = generateLoanSchedule(
              {
                principal: Number(lr.principal || 0),
                currency: (lr.currency as CurrencyCode) || activeLedger.baseCurrency,
                exchangeRate: Number(lr.exchange_rate || 1),
                annualRate: Number(lr.annual_rate || 0),
                rateChanges: normalizeLoanRateChanges(lr.rate_changes),
                termMonths: Number(lr.term_months || 12),
                graceMonths: Number(lr.grace_months || 0),
                repaymentMethod:
                  lr.repayment_method === "equal_principal"
                    ? "equal_principal"
                    : "equal_payment",
                startDate: (lr.start_date as string) || today,
                billingDay: Number(lr.billing_day || 1),
              },
              activeLedger.baseCurrency
            );
            for (const entry of schedule) {
              if (dateFrom && entry.date < dateFrom) continue;
              if (entry.date > upperBound) continue;
              list.push({
                ledger_id: "__loans__",
                base_amount: entry.basePayment,
                date: entry.date,
                title: loanName,
                location: "",
                payment_method: (lr.payment_method as string | null) ?? "cash",
                category_id: (lr.category_id as string | null) ?? null,
                paid_by: lr.paid_by as string,
                kind: "loan",
              });
            }
          }
        }
      }

      const totalBase = list.reduce((sum, r) => sum + Number(r.base_amount || 0), 0);

      const catMap = new Map<string, number>();
      const payerMap = new Map<string, number>();
      const ledgerMap = new Map<string, number>();
      const paymentMap = new Map<string, number>();
      for (const r of list) {
        const catObj = categories.find((c) => c.id === r.category_id);
        const catLabel = catObj ? (locale === "zh-TW" ? catObj.nameZh : catObj.nameEn) : "Other";
        catMap.set(catLabel, (catMap.get(catLabel) ?? 0) + Number(r.base_amount || 0));

        const pObj = payers.find((p) => p.id === r.paid_by);
        const pLabel = pObj?.displayName ?? "Member";
        payerMap.set(pLabel, (payerMap.get(pLabel) ?? 0) + Number(r.base_amount || 0));

        const lLabel =
          r.ledger_id === "__loans__"
            ? locale === "zh-TW"
              ? "貸款"
              : "Loans"
            : (() => {
                const lObj = allLedgers.find((l) => l.id === r.ledger_id);
                return lObj ? (locale === "zh-TW" ? lObj.nameZh : lObj.nameEn) : "Ledger";
              })();
        ledgerMap.set(lLabel, (ledgerMap.get(lLabel) ?? 0) + Number(r.base_amount || 0));

        const pmRaw = r.payment_method || "cash";
        const pmLabel =
          pmRaw.toLowerCase() === "cash"
            ? locale === "zh-TW"
              ? "現金"
              : "Cash"
            : pmRaw;
        paymentMap.set(pmLabel, (paymentMap.get(pmLabel) ?? 0) + Number(r.base_amount || 0));
      }

      const serializeItem = (r: (typeof list)[number]) => {
        const catObj = categories.find((c) => c.id === r.category_id);
        const catLabel = catObj ? (locale === "zh-TW" ? catObj.nameZh : catObj.nameEn) : "Other";
        const lLabel =
          r.ledger_id === "__loans__"
            ? locale === "zh-TW"
              ? "貸款"
              : "Loans"
            : (() => {
                const lObj = allLedgers.find((l) => l.id === r.ledger_id);
                return lObj ? (locale === "zh-TW" ? lObj.nameZh : lObj.nameEn) : "Ledger";
              })();
        return {
          date: r.date,
          title: r.title,
          amount: Math.round(r.base_amount * 100) / 100,
          category: catLabel,
          ledger: lLabel,
          location: r.location || undefined,
          kind: r.kind,
        };
      };

      const topExpenses = [...list]
        .sort((a, b) => b.base_amount - a.base_amount)
        .slice(0, 10)
        .map(serializeItem);

      const recentExpenses = [...list]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 25)
        .map(serializeItem);

      const toolResult = {
        scope: isCentral
          ? locale === "zh-TW"
            ? "總覽帳本（已納入之帳本）"
            : "All Ledgers Overview (included ledgers)"
          : activeLedger.nameZh,
        base_currency: activeLedger.baseCurrency,
        count: list.length,
        total_base_amount: Math.round(totalBase * 100) / 100,
        formatted_total: formatMoney(totalBase, activeLedger.baseCurrency, locale),
        by_ledger: Object.fromEntries(ledgerMap),
        by_category: Object.fromEntries(catMap),
        by_payment_method: Object.fromEntries(paymentMap),
        by_payer: Object.fromEntries(payerMap),
        top_expenses: topExpenses,
        recent_expenses: recentExpenses,
        filters_applied: {
          dateFrom,
          dateTo,
          categorySlug,
          paidByName,
          ledgerNameFilter,
          paymentFilter,
          locationFilter,
          keywordFilter,
        },
      };

      const modelContent =
        firstTurn.candidates?.[0]?.content ?? {
          role: "model",
          parts: [{ functionCall: queryCall }],
        };

      const secondTurn = await generateFastContent(ai, {
        model,
        contents: [
          { role: "user", parts: userParts },
          modelContent,
          {
            role: "user",
            parts: [
              {
                functionResponse: {
                  ...(queryCall.id ? { id: queryCall.id } : {}),
                  name: queryCall.name || "query_expenses",
                  response: toolResult,
                },
              },
            ],
          },
        ],
        config: {
          systemInstruction,
          temperature: 0.2,
        },
      });

      return NextResponse.json({
        configured: true,
        provider: "gemini",
        type: "answer",
        text: secondTurn.text || toolResult.formatted_total,
      });
    }

    return NextResponse.json({
      configured: true,
      provider: "gemini",
      type: "answer",
      text:
        firstTurn.text ||
        (locale === "zh-TW"
          ? "請再說一次消費金額或想查詢的內容。"
          : "Could you repeat the expense or question?"),
    });
  } catch (err) {
    console.error("[/api/ai/chat] Gemini error:", err);
    return NextResponse.json(
      {
        configured: true,
        error: err instanceof Error ? err.message : "Gemini request failed",
      },
      { status: 500 }
    );
  }
}
