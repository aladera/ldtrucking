import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { getReport, filtersFromParams } from "@/lib/server/reports";
import { toExcel, toPdf } from "@/lib/server/export";
import { getSettings } from "@/lib/server/settings";
import { audit } from "@/lib/server/audit";
import { db } from "@/db";

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { slug } = await params;
  const def = getReport(slug);
  if (!def) return NextResponse.json({ error: "Unknown report" }, { status: 404 });
  if (!can(user.role, def.permission ?? "view")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const format = req.nextUrl.searchParams.get("format") === "pdf" ? "pdf" : "xlsx";
  const result = await def.run(filtersFromParams(def, req.nextUrl.searchParams));
  const s = await getSettings();
  const company = s.companyName + (s.dataView === "demo" ? " — DEMO DATA" : "");
  const name = `${def.title.replace(/[^A-Za-z0-9 _-]/g, "").replace(/\s+/g, "_")}_${new Date().toISOString().slice(0, 10)}.${format}`;
  await audit(db, user, "EXPORT", "report", null, `Exported ${def.title} (${format.toUpperCase()})`);
  const body = format === "pdf" ? toPdf(result, company) : await toExcel(result, company);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
