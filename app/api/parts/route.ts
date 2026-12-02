import { db } from "@/lib/db";
import { audit, body, HttpError, ok, route, str } from "@/lib/api";

export const GET = route(["admin"], async () => {
  const sql = await db();
  const rows = await sql`SELECT p.*, (SELECT count(*)::int FROM materials m WHERE m.part_id = p.id AND m.status <> 'retired') AS material_count
                         FROM parts p ORDER BY p.sort, p.id`;
  return ok(rows);
});

export const POST = route(["admin"], async ({ req, user }) => {
  const b = await body(req);
  const name = str(b.name, 50);
  if (!name) throw new HttpError(400, "파트명을 입력하세요.");
  const sql = await db();
  const [dup] = await sql`SELECT 1 FROM parts WHERE name = ${name}`;
  if (dup) throw new HttpError(409, "이미 있는 파트입니다.");
  const [{ s }] = await sql`SELECT COALESCE(max(sort), 0) + 10 AS s FROM parts`;
  await sql`INSERT INTO parts (name, sort) VALUES (${name}, ${s})`;
  await audit(user, "파트추가", name);
  return ok();
});
