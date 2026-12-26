import { jsonError, jsonOk } from "@/lib/http";
import { getCatalogMeta } from "@/lib/server-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const meta = await getCatalogMeta();
    return jsonOk(meta);
  } catch (error) {
    console.error("[api/meta] error:", error instanceof Error ? error.message : "unknown");
    return jsonError("ไม่สามารถโหลดข้อมูลโครงสร้างระบบได้", 500, "INTERNAL_ERROR");
  }
}
