import pilotData from "../../../src/data/rmrdcPilotData.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export function GET() {
  return Response.json(pilotData, {
    headers: { "Cache-Control": "no-store" }
  });
}
