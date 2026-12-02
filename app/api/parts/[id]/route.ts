import { db } from "@/lib/db";
import { audit, body, HttpError, int, ok, route, str } from "@/lib/api";

type P = { id: string };

/** 이름·순서·사용여부 변경. move: -1(위로) / 1(아래로) */
export const PATCH = route<P>(["admin"], async ({ req, user, params }) => {
  const id = int(params.id);
  const b = await body(req);
  const sql = await db();
  const [cur] = await sql`SELECT * FROM parts WHERE id = ${id}`;
  if (!cur) throw new HttpError(404, "파트를 찾을 수 없습니다.");
  if (b.move === 1 || b.move === -1) {
    const [nb] = b.move === -1
      ? await sql`SELECT id, sort FROM parts WHERE sort < ${cur.sort} ORDER BY sort DESC LIMIT 1`
      : await sql`SELECT id, sort FROM parts WHERE sort > ${cur.sort} ORDER BY sort LIMIT 1`;
    if (nb) await sql.begin(async (tx) => {
      await tx`UPDATE parts SET sort = ${nb.sort} WHERE id = ${id}`;
      await tx`UPDATE parts SET sort = ${cur.sort} WHERE id = ${nb.id}`;
    });
    return ok();
  }
  const name = b.name !== undefined ? str(b.name, 50) : cur.name;
  if (!name) throw new HttpError(400, "파트명을 입력하세요.");
  const [dup] = await sql`SELECT 1 FROM parts WHERE name = ${name} AND id <> ${id}`;
  if (dup) throw new HttpError(409, "이미 있는 파트명입니다.");
  await sql`UPDATE parts SET name = ${name}, active = ${b.active === undefined ? cur.active : !!b.active} WHERE id = ${id}`;
  await audit(user, "파트수정", `${cur.name} → ${name}`);
  return ok();
});

export const DELETE = route<P>(["admin"], async ({ user, params }) => {
  const id = int(params.id);
  const sql = await db();
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM materials WHERE part_id = ${id}`;
  if (n > 0) throw new HttpError(400, `이 파트에 자료 ${n}건(이전 버전 포함)이 있어 삭제할 수 없습니다. '사용 안 함'으로 바꾸세요.`);
  const [r] = await sql`DELETE FROM parts WHERE id = ${id} RETURNING name`;
  if (!r) throw new HttpError(404, "파트를 찾을 수 없습니다.");
  await audit(user, "파트삭제", r.name);
  return ok();
});
