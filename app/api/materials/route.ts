import { db } from "@/lib/db";
import { audit, ok, route } from "@/lib/api";
import { MAT_COLS, parseMaterialForm } from "@/lib/materials";

/** 자료실 목록: ?type_id=&status=&q=&review=due&latest=1 */
export const GET = route(["admin"], async ({ req }) => {
  const u = new URL(req.url).searchParams;
  const sql = await db();
  const where: string[] = ["TRUE"];
  const params: unknown[] = [];
  const add = (cond: string, v: unknown) => { params.push(v); where.push(cond.replace("?", `$${params.length}`)); };
  if (Number(u.get("type_id"))) add("m.type_id = ?", Number(u.get("type_id")));
  const part = u.get("part_id");
  if (part === "none") where.push("m.part_id IS NULL");
  else if (Number(part)) add("m.part_id = ?", Number(part));
  const st = u.get("status");
  if (st && st !== "all") add("m.status = ?", st);
  else if (!st) where.push("m.status <> 'retired'");
  const q = (u.get("q") || "").trim();
  if (q) {
    params.push(`%${q}%`);
    const p = `$${params.length}`;
    where.push(`(m.title ILIKE ${p} OR m.topic ILIKE ${p} OR m.departments ILIKE ${p} OR m.note ILIKE ${p})`);
  }
  if (u.get("review") === "due") where.push("m.next_review IS NOT NULL AND m.next_review <= (now() AT TIME ZONE 'Asia/Seoul')::date + 30 AND m.status <> 'retired'");
  const rows = await sql.unsafe(
    `SELECT ${MAT_COLS}, (m.data IS NOT NULL) AS has_file, t.name AS type_name, p.name AS part_name,
       (SELECT count(*)::int FROM training_materials tm WHERE tm.material_id = m.id) AS used_count,
       (SELECT count(*)::int FROM materials v WHERE v.group_id = m.group_id) AS version_count
     FROM materials m LEFT JOIN training_types t ON t.id = m.type_id LEFT JOIN parts p ON p.id = m.part_id
     WHERE ${where.join(" AND ")}
     ORDER BY p.sort NULLS FIRST, t.sort NULLS LAST, m.topic, m.title, m.id DESC LIMIT 2000`,
    params as never[]
  );
  return ok(rows);
});

/** 자료 등록 (multipart: 필드 + file 선택) */
export const POST = route(["admin"], async ({ req, user }) => {
  const { fields, file } = await parseMaterialForm(await req.formData());
  const sql = await db();
  const [m] = await sql`INSERT INTO materials ${sql({ ...fields, created_by: user.id, ...(file ?? {}) })} RETURNING id`;
  await sql`UPDATE materials SET group_id = id WHERE id = ${m.id}`;
  await audit(user, "자료등록", `${fields.title} v${fields.version}`);
  return ok({ id: m.id });
});
