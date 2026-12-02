import { db } from "@/lib/db";
import { audit, body, HttpError, int, ok, route, str } from "@/lib/api";

type P = { id: string };

export const PATCH = route<P>(["admin"], async ({ req, user, params }) => {
  const id = int(params.id);
  const b = await body(req);
  const name = str(b.name, 50);
  if (!name) throw new HttpError(400, "유형명을 입력하세요.");
  const sql = await db();
  const [dup] = await sql`SELECT 1 FROM training_types WHERE name = ${name} AND id <> ${id}`;
  if (dup) throw new HttpError(409, "이미 있는 유형명입니다.");
  const [r] = await sql`UPDATE training_types SET name = ${name}, timing = ${str(b.timing, 200)}, target_desc = ${str(b.target_desc, 200)},
                          min_hours = ${Number(b.min_hours) || null}, legal_basis = ${str(b.legal_basis, 300)},
                          active = ${b.active === undefined ? true : !!b.active},
                          by_part = ${!!b.by_part}
                        WHERE id = ${id} RETURNING id`;
  if (!r) throw new HttpError(404, "유형을 찾을 수 없습니다.");
  await audit(user, "교육유형수정", name);
  return ok();
});

export const DELETE = route<P>(["admin"], async ({ user, params }) => {
  const id = int(params.id);
  const sql = await db();
  const [{ n }] = await sql`SELECT (SELECT count(*) FROM materials WHERE type_id = ${id}) + (SELECT count(*) FROM trainings WHERE type_id = ${id}) AS n`;
  if (Number(n) > 0) throw new HttpError(400, "이 유형을 쓰는 자료·교육이 있어 삭제할 수 없습니다. '사용 안 함'으로 바꾸세요.");
  const [r] = await sql`DELETE FROM training_types WHERE id = ${id} RETURNING name`;
  if (!r) throw new HttpError(404, "유형을 찾을 수 없습니다.");
  await audit(user, "교육유형삭제", r.name);
  return ok();
});
