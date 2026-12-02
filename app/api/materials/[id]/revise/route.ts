import { db } from "@/lib/db";
import { audit, HttpError, int, ok, route } from "@/lib/api";
import { parseMaterialForm } from "@/lib/materials";

/** 개정: 새 버전을 등록하고 이전 버전은 '폐기' 처리 (이전 교육 기록에는 이전 버전이 그대로 남음) */
export const POST = route<{ id: string }>(["admin"], async ({ req, user, params }) => {
  const id = int(params.id);
  const form = await req.formData();
  const { fields, file } = await parseMaterialForm(form);
  const sql = await db();
  const [old] = await sql`SELECT * FROM materials WHERE id = ${id}`;
  if (!old) throw new HttpError(404, "자료를 찾을 수 없습니다.");
  if (fields.version === old.version) throw new HttpError(400, "새 버전 번호를 입력하세요. (예: " + old.version + " → " + (Number(old.version) ? Number(old.version) + 1 : old.version + ".1") + ")");
  const keepFile = !file && form.get("keep_file") === "1" && old.data
    ? { filename: old.filename, mime: old.mime, size: old.size, data: old.data } : {};
  const newId = await sql.begin(async (tx) => {
    const [m] = await tx`INSERT INTO materials ${tx({ ...fields, group_id: old.group_id, created_by: user.id, ...(file ?? keepFile) })} RETURNING id`;
    await tx`UPDATE materials SET status = 'retired', updated_at = now() WHERE group_id = ${old.group_id} AND id <> ${m.id} AND status <> 'retired'`;
    return m.id as number;
  });
  await audit(user, "자료개정", `${fields.title} v${old.version} → v${fields.version}`);
  return ok({ id: newId });
});
