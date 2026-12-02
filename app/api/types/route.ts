import { db } from "@/lib/db";
import { audit, body, HttpError, ok, route, str } from "@/lib/api";

export const GET = route("any", async () => {
  const sql = await db();
  const rows = await sql`SELECT t.*, (SELECT count(*)::int FROM materials m WHERE m.type_id = t.id AND m.status <> 'retired') AS material_count,
                           (SELECT count(*)::int FROM trainings tr WHERE tr.type_id = t.id) AS training_count
                         FROM training_types t ORDER BY t.sort, t.id`;
  return ok(rows);
});

export const POST = route(["admin"], async ({ req, user }) => {
  const b = await body(req);
  const name = str(b.name, 50);
  if (!name) throw new HttpError(400, "유형명을 입력하세요.");
  const sql = await db();
  const [dup] = await sql`SELECT 1 FROM training_types WHERE name = ${name}`;
  if (dup) throw new HttpError(409, "이미 있는 유형입니다.");
  const [{ s }] = await sql`SELECT COALESCE(max(sort), 0) + 10 AS s FROM training_types WHERE sort < 99`;
  await sql`INSERT INTO training_types (name, timing, target_desc, min_hours, legal_basis, sort, by_part)
            VALUES (${name}, ${str(b.timing, 200)}, ${str(b.target_desc, 200)}, ${Number(b.min_hours) || null}, ${str(b.legal_basis, 300)}, ${s}, ${!!b.by_part})`;
  await audit(user, "교육유형추가", name);
  return ok();
});
