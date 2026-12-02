import type { Sql } from "./db";
import { HttpError, str } from "./api";
import { extOf, FILE_EXT, FILE_MAX, mimeOf } from "./files";

export const MAT_STATUS = ["draft", "approved", "retired"] as const;

/** 목록·연결에 쓰는 메타데이터 (파일 본문 제외) */
export const MAT_COLS = `m.id, m.group_id, m.type_id, m.part_id, m.topic, m.title, m.version,
  to_char(m.revised_at, 'YYYY-MM-DD') AS revised_at, m.author, m.reviewer, m.status,
  to_char(m.next_review, 'YYYY-MM-DD') AS next_review, m.departments, m.note, m.link_url,
  m.filename, m.size, m.created_at, m.updated_at`;

const date = (v: unknown) => {
  const s = str(v, 10);
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new HttpError(400, "날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)");
  return s;
};

/** multipart 폼 → 자료 필드 + 파일 */
export async function parseMaterialForm(form: FormData) {
  const g = (k: string) => form.get(k);
  const title = str(g("title"), 200);
  if (!title) throw new HttpError(400, "자료명을 입력하세요.");
  const status = MAT_STATUS.includes(String(g("status")) as never) ? String(g("status")) : "approved";
  const link = str(g("link_url"), 1000);
  if (link && !/^https?:\/\//i.test(link) && !/^\\\\/.test(link)) throw new HttpError(400, "링크는 http(s):// 주소 또는 \\\\공유폴더 경로로 입력하세요.");
  const typeId = Number(g("type_id")) || null;
  const fields = {
    type_id: typeId,
    part_id: Number(g("part_id")) || null,
    topic: str(g("topic"), 100),
    title,
    version: str(g("version"), 20) || "1",
    revised_at: date(g("revised_at")),
    author: str(g("author"), 50),
    reviewer: str(g("reviewer"), 50),
    status,
    next_review: date(g("next_review")),
    departments: str(g("departments"), 300),
    note: str(g("note"), 1000),
    link_url: link,
  };
  const f = g("file");
  let file: { filename: string; mime: string; size: number; data: Buffer } | null = null;
  if (f instanceof File && f.size > 0) {
    if (!FILE_EXT.includes(extOf(f.name))) throw new HttpError(400, `${f.name}: 허용되지 않는 형식입니다. (${FILE_EXT.join(", ")})`);
    if (f.size > FILE_MAX) throw new HttpError(400, "파일은 4MB 이하만 올릴 수 있습니다. 큰 자료는 사내 공유폴더·그룹웨어 링크로 등록하세요.");
    file = { filename: f.name.slice(0, 200), mime: mimeOf(f.name), size: f.size, data: Buffer.from(await f.arrayBuffer()) };
  }
  return { fields, file, removeFile: g("remove_file") === "1" };
}

/** 교육에 연결된 자료 (승인 여부와 무관하게 연결 당시 버전) */
export async function trainingMaterials(sql: Sql, trainingIds: number[]) {
  if (!trainingIds.length) return [];
  return sql.unsafe(
    `SELECT tm.training_id, ${MAT_COLS}, (m.data IS NOT NULL) AS has_file, t.name AS type_name, p.name AS part_name
     FROM training_materials tm JOIN materials m ON m.id = tm.material_id
     LEFT JOIN training_types t ON t.id = m.type_id LEFT JOIN parts p ON p.id = m.part_id
     WHERE tm.training_id = ANY($1) ORDER BY m.topic, m.title`,
    [trainingIds]
  );
}

export async function setTrainingMaterials(sql: Sql, trainingId: number, ids: unknown) {
  if (!Array.isArray(ids)) return;
  const list = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  await sql`DELETE FROM training_materials WHERE training_id = ${trainingId}`;
  if (list.length) {
    await sql`INSERT INTO training_materials (training_id, material_id)
              SELECT ${trainingId}, id FROM materials WHERE id IN ${sql(list)}`;
  }
}
