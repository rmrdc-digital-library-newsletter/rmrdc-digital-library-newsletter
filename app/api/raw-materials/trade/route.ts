import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

type ComtradeRecord = {
  cmdCode: string;
  period: string;
  flowCode: "M" | "X";
  primaryValue?: number | null;
  cifvalue?: number | null;
  fobvalue?: number | null;
  netWgt?: number | null;
  qty?: number | null;
  qtyUnitAbbr?: string | null;
  isReported?: boolean;
  isAggregate?: boolean;
};

type ComtradeResponse = {
  data?: ComtradeRecord[];
  error?: string;
};

const COMTRADE_URL = "https://comtradeapi.un.org/public/v1/preview/C/A/HS";
const NBS_TRADE_REPORTS_URL = "https://nigerianstat.gov.ng/elibrary";

async function fetchFlow(hsCode: string, year: number, flowCode: "M" | "X") {
  const url = new URL(COMTRADE_URL);
  url.searchParams.set("reporterCode", "566");
  url.searchParams.set("partnerCode", "0");
  url.searchParams.set("cmdCode", hsCode);
  url.searchParams.set("flowCode", flowCode);
  url.searchParams.set("period", String(year));

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
    next: { revalidate: 21_600 },
  });
  if (!response.ok) {
    throw new Error(`UN Comtrade returned HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as ComtradeResponse;
  if (payload.error) throw new Error(`UN Comtrade error: ${payload.error}`);

  return (payload.data ?? []).map(record => ({
    flowCode,
    period: record.period,
    valueUsd: record.primaryValue ?? record.cifvalue ?? record.fobvalue ?? null,
    netWeightKg: record.netWgt ?? null,
    quantity: record.qty ?? null,
    quantityUnit: record.qtyUnitAbbr ?? null,
    isReported: record.isReported ?? false,
    isAggregate: record.isAggregate ?? false,
  }));
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const hsCodeInput = url.searchParams.get("hs_code")?.trim() ?? "";
  const hsCode = hsCodeInput;
  const yearText = url.searchParams.get("year") ?? "";
  const year = yearText ? Number(yearText) : new Date().getUTCFullYear() - 2;
  const currentYear = new Date().getUTCFullYear();

  if (!/^\d{2,6}$/.test(hsCode)) {
    return NextResponse.json(
      { error: "Provide a 2–6 digit HS commodity code." },
      { status: 400 },
    );
  }
  if (!Number.isInteger(year) || year < 2000 || year >= currentYear) {
    return NextResponse.json(
      { error: `Provide a complete reporting year between 2000 and ${currentYear - 1}.` },
      { status: 400 },
    );
  }

  try {
    const imports = await fetchFlow(hsCode, year, "M");
    const exports = await fetchFlow(hsCode, year, "X");
    return NextResponse.json(
      {
        source: "UN Comtrade",
        sourceUrl: "https://comtradeapi.un.org/",
        reporter: "Nigeria",
        hsCode,
        year,
        retrievedAt: new Date().toISOString(),
        observations: [...imports, ...exports],
        nbs: {
          source: "National Bureau of Statistics · Foreign Trade in Goods Statistics",
          sourceUrl: NBS_TRADE_REPORTS_URL,
          delivery: "Periodic publications; no public live API is exposed by this integration.",
        },
      },
      {
        headers: {
          "Cache-Control": "public, max-age=0, s-maxage=21600, stale-while-revalidate=86400",
        },
      },
    );
  } catch (error) {
    console.error("Raw-material trade API request failed:", error);
    return NextResponse.json(
      { error: "Trade data is temporarily unavailable. Please try again shortly." },
      { status: 502 },
    );
  }
}
