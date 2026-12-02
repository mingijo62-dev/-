import { db } from "@/lib/db";
import { audit, HttpError, int, ok, route } from "@/lib/api";
import { MAT_COLS, parseMaterialForm } from "@/lib/materials";

type P = { id: string };

/** 자료 상세 + 버전 이력 + 사용된 교육 */
export const GET = route<P>(["admin"], async ({ params }) => {
  const id = int(params.id);
  const sql = await db();
  const [m] = await sql.unsafe(`SELECT ${MAT_COLS}, (m.data IS NOT NULL) AS has_file FROM materials m WHERE m.id = $1`, [id]);
  if (!m) throw new HttpError(404, "자료를 찾을 수 없습니다.");
  const versions = await sql.unsafe(`SELECT ${MAT_COLS}, (m.data IS NOT NULL) AS has_file FROM materials m WHERE m.group_id = $1 ORDER BY m.id DESC`, [m.group_id]);
  const trainings = await sql`SELECT t.id, t.title, tm.material_id FROM training_materials tm JOIN trainings t ON t.id = tm.training_id
                              JOIN materials m ON m.id = tm.material_id WHERE m.group_id = ${m.group_id} ORDER BY t.created_at DESC`;
  return ok({ ...m, versions, trainings });
});

/** 자료 수정 (같은 버전 정정용 — 내용이 바뀌면 '개정'을 사용) */
export const PATCH = route<P>(["admin"], async ({ req, user, params }) => {
  const id = int(params.id);
  const { fields, file, removeFile } = await parseMaterialForm(await req.formData());
  const sql = await db();
  const fileSet = file ? file : removeFile ? { filename: null, mime: null, size: null, data: null } : {};
  const [m] = await sql`UPDATE materials SET ${sql({ ...fields, ...fileSet })}, updated_at = now() WHERE id = ${id} RETURNING title`;
  if (!m) throw new HttpError(404, "자료를 찾을 수 없습니다.");
  await audit(user, "자료수정", `${fields.title} v${fields.version}`);
  return ok();
});

/** 삭제: 교육에 쓰인 적 없는 자료만. 쓰인 자료는 '폐기' 상태로 */
export const DELETE = route<P>(["admin"], async ({ user, params }) => {
  const id = int(params.id);
  const sql = await db();
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM training_materials WHERE material_id = ${id}`;
  if (n > 0) throw new HttpError(400, `이 자료는 교육 ${n}건의 실시 기록에 연결되어 있어 삭제할 수 없습니다. 상태를 '폐기'로 바꾸세요. (증빙 보존)`);
  const [m] = await sql`DELETE FROM materials WHERE id = ${id} RETURNING title, group_id`;
  if (!m) throw new HttpError(404, "자료를 찾을 수 없습니다.");
  // 버전 묶음의 대표(최초 id)가 삭제되면 남은 버전 중 가장 오래된 것으로 묶음 재지정
  await sql`UPDATE materials SET group_id = (SELECT min(id) FROM materials WHERE group_id = ${m.group_id}) WHERE group_id = ${m.group_id}`;
  await audit(user, "자료삭제", m.title);
  return ok();
});
