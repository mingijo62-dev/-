import { db } from "@/lib/db";
import { ok, route } from "@/lib/api";

/** 파트 × 유형 자료 현황 (사용 중 자료 수, 검토일 지난 수) */
export const GET = route(["admin"], async () => {
  const sql = await db();
  const rows = await sql`
    SELECT m.part_id, m.type_id, count(*)::int AS n,
           count(*) FILTER (WHERE m.next_review < (now() AT TIME ZONE 'Asia/Seoul')::date)::int AS overdue
    FROM materials m WHERE m.status <> 'retired' GROUP BY m.part_id, m.type_id`;
  return ok(rows);
});
