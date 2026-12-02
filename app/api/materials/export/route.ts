import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { audit, route } from "@/lib/api";
import { styleHeader, xlsxResponse } from "@/lib/excel";

const ST: Record<string, string> = { draft: "작성중", approved: "승인", retired: "폐기(이전버전)" };

/** 교육자료 리스트 엑셀 (유형별 시트 + 전체) */
export const GET = route(["admin"], async ({ req, user }) => {
  const all = new URL(req.url).searchParams.get("all") === "1";
  const sql = await db();
  const rows = await sql`
    SELECT COALESCE(t.name, '(미분류)') AS type_name, COALESCE(p.name, '공통(전 파트)') AS part_name, m.topic, m.title, m.version,
           to_char(m.revised_at, 'YYYY-MM-DD') AS revised_at, m.author, m.reviewer, m.status,
           to_char(m.next_review, 'YYYY-MM-DD') AS next_review, m.departments, m.note,
           COALESCE(m.filename, '') AS filename, m.link_url,
           (SELECT count(*)::int FROM training_materials tm WHERE tm.material_id = m.id) AS used_count,
           (SELECT string_agg(tr.title, ', ' ORDER BY tr.created_at DESC) FROM training_materials tm JOIN trainings tr ON tr.id = tm.training_id WHERE tm.material_id = m.id) AS used_in
    FROM materials m LEFT JOIN training_types t ON t.id = m.type_id LEFT JOIN parts p ON p.id = m.part_id
    ${all ? sql`` : sql`WHERE m.status <> 'retired'`}
    ORDER BY p.sort NULLS FIRST, t.sort NULLS LAST, m.topic, m.title, m.id DESC`;
  const wb = new ExcelJS.Workbook();
  const cols = [
    { header: "파트", key: "part_name", width: 16 }, { header: "교육유형", key: "type_name", width: 18 }, { header: "세부주제", key: "topic", width: 18 },
    { header: "자료명", key: "title", width: 36 }, { header: "버전", key: "version", width: 7 },
    { header: "개정일", key: "revised_at", width: 12 }, { header: "상태", key: "status", width: 12 },
    { header: "작성자", key: "author", width: 10 }, { header: "검토·승인자", key: "reviewer", width: 12 },
    { header: "다음검토일", key: "next_review", width: 12 }, { header: "적용부서·공정", key: "departments", width: 20 },
    { header: "파일", key: "filename", width: 24 }, { header: "링크", key: "link_url", width: 30 },
    { header: "사용 교육수", key: "used_count", width: 10 }, { header: "사용된 교육", key: "used_in", width: 40 },
    { header: "비고", key: "note", width: 24 },
  ];
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const sheet = (name: string, list: (typeof rows)[number][]) => {
    const ws = wb.addWorksheet(name.replace(/[\\/?*[\]:]/g, "_").slice(0, 31));
    ws.columns = cols;
    styleHeader(ws, cols.length);
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.autoFilter = { from: "A1", to: "P1" };
    for (const r of list) {
      const row = ws.addRow({ ...r, status: ST[r.status] ?? r.status });
      if (r.next_review && r.next_review <= today && r.status !== "retired") row.getCell(10).font = { color: { argb: "FFC0392B" }, bold: true };
    }
  };
  // 파트 × 유형 현황표 (파트별 관리 유형 기준)
  const parts = await sql`SELECT name FROM parts WHERE active ORDER BY sort, id`;
  const ptypes = await sql`SELECT name FROM training_types WHERE by_part AND active ORDER BY sort, id`;
  const mx = wb.addWorksheet("파트별 현황");
  const head = ["파트", ...ptypes.map((t) => t.name as string), "합계"];
  mx.addRow(head);
  styleHeader(mx, head.length);
  mx.columns = head.map((_, i) => ({ width: i === 0 ? 20 : 16 }));
  const live = rows.filter((r) => r.status !== "retired");
  for (const pn of [...parts.map((p) => p.name as string), "공통(전 파트)"]) {
    const counts = ptypes.map((t) => live.filter((r) => r.part_name === pn && r.type_name === t.name).length);
    const row = mx.addRow([pn, ...counts, counts.reduce((a, b) => a + b, 0)]);
    counts.forEach((c, i) => { if (!c) row.getCell(i + 2).font = { color: { argb: "FFC0392B" } }; });
  }
  mx.addRow([]);
  mx.addRow(["※ 숫자 = 사용 중(승인·작성중) 자료 수, 빨간 0 = 자료 없음"]);
  sheet("전체", rows);
  for (const name of [...new Set(rows.map((r) => r.type_name as string))]) sheet(name, rows.filter((r) => r.type_name === name));
  await audit(user, "자료목록다운로드", `${rows.length}건`);
  return xlsxResponse(wb, `교육자료_목록_${today}.xlsx`);
});
