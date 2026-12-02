import { db } from "@/lib/db";
import { audit, body, HttpError, ok, route, str } from "@/lib/api";
import { normalizeTarget, targetCond } from "@/lib/common";
import { parseRound } from "@/lib/trainings";
import { setTrainingMaterials, trainingMaterials } from "@/lib/materials";

export const GET = route("any", async ({ user }) => {
  const sql = await db();
  const staff = user.role === "staff";
  const trainings = await sql`SELECT tr.*, ty.name AS type_name FROM trainings tr LEFT JOIN training_types ty ON ty.id = tr.type_id
                              ${staff ? sql`WHERE tr.status = 'active'` : sql``}
                              ORDER BY tr.created_at DESC LIMIT 200`;
  const ids = trainings.map((t) => t.id as number);
  const rounds = ids.length
    ? await sql`SELECT r.*, to_char(r.edu_date, 'YYYY-MM-DD') AS edu_date,
                  (SELECT count(*)::int FROM attendance a WHERE a.round_id = r.id) AS attended
                FROM rounds r WHERE r.training_id IN ${sql(ids)} ORDER BY r.round_no`
    : [];
  const files = ids.length
    ? await sql`SELECT id, training_id, filename, size, created_at FROM training_files WHERE training_id IN ${sql(ids)} ORDER BY id`
    : [];
  const mats = staff ? [] : await trainingMaterials(sql, ids);
  const result = [];
  for (const t of trainings) {
    const target = normalizeTarget(t.target);
    const item: Record<string, unknown> = { ...t, target, rounds: rounds.filter((r) => r.training_id === t.id),
      files: files.filter((f) => f.training_id === t.id),
      materials: mats.filter((m) => m.training_id === t.id) };
    if (!staff) {
      const [c] = await sql`SELECT count(*)::int AS target_count,
                              count(*) FILTER (WHERE a.id IS NOT NULL OR e.is_supervisor)::int AS attended_count
                            FROM employees e LEFT JOIN attendance a ON a.employee_id = e.id AND a.training_id = ${t.id}
                            WHERE ${targetCond(sql, target)}`;
      Object.assign(item, c);
    }
    result.push(item);
  }
  return ok(result);
});

export const POST = route(["admin"], async ({ req, user }) => {
  const b = await body<{ title?: string; description?: string; target?: unknown; rounds?: Record<string, unknown>[]; type_id?: unknown; material_ids?: unknown }>(req);
  const title = str(b.title, 100);
  if (!title) throw new HttpError(400, "교육명을 입력하세요.");
  const rounds = (b.rounds ?? []).map(parseRound);
  const sql = await db();
  const id = await sql.begin(async (tx) => {
    const [t] = await tx`INSERT INTO trainings (title, description, target, type_id)
                         VALUES (${title}, ${str(b.description, 1000)}, ${tx.json(normalizeTarget(b.target))}, ${Number(b.type_id) || null}) RETURNING id`;
    await setTrainingMaterials(tx as never, t.id, b.material_ids);
    for (let i = 0; i < rounds.length; i++) {
      await tx`INSERT INTO rounds ${tx({ ...rounds[i], training_id: t.id, round_no: i + 1 })}`;
    }
    return t.id as number;
  });
  await audit(user, "교육생성", `${title} (${rounds.length}개 차수)`);
  return ok({ id });
});
