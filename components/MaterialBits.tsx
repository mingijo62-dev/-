"use client";
// 자료실 공용 타입·작은 컴포넌트 (자료실, 교육·차수, 직원 출석 화면에서 사용)

export type TType = { id: number; name: string; timing: string; target_desc: string; min_hours: string | null; legal_basis: string; active: boolean; by_part: boolean; material_count: number; training_count: number };
export type Part = { id: number; name: string; sort: number; active: boolean; material_count: number };
export type Mat = {
  id: number; group_id: number; type_id: number | null; type_name: string | null; part_id: number | null; part_name?: string | null; topic: string; title: string; version: string;
  revised_at: string | null; author: string; reviewer: string; status: "draft" | "approved" | "retired"; next_review: string | null;
  departments: string; note: string; link_url: string; filename: string | null; size: number | null; has_file: boolean;
  used_count?: number; version_count?: number; created_at?: string;
};

export const ACCEPT = ".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.hwp,.hwpx,.txt,.png,.jpg,.jpeg,.gif,.zip";
export const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
export const plusYear = (d: string) => { const x = new Date(d + "T00:00:00Z"); x.setUTCFullYear(x.getUTCFullYear() + 1); return x.toISOString().slice(0, 10); };
export const bump = (v: string) => (/^\d+$/.test(v) ? String(Number(v) + 1) : /^(\d+)\.(\d+)$/.test(v) ? v.replace(/\.(\d+)$/, (_, n) => `.${Number(n) + 1}`) : `${v}.1`);
export const mb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`);

export function StatusBadge({ s }: { s: Mat["status"] }) {
  if (s === "approved") return <span className="badge ok">승인</span>;
  if (s === "draft") return <span className="badge warn">작성중</span>;
  return <span className="badge">폐기</span>;
}
export function ReviewDate({ d, status }: { d: string | null; status: string }) {
  if (!d) return <span className="muted">-</span>;
  const t = today();
  const soon = new Date(new Date(t).getTime() + 30 * 86400e3).toISOString().slice(0, 10);
  if (status !== "retired" && d < t) return <span className="badge bad" title="검토일 지남">{d} 지남</span>;
  if (status !== "retired" && d <= soon) return <span className="badge warn" title="30일 이내">{d}</span>;
  return <span className="mono small">{d}</span>;
}
/** 자료 열기 링크 (파일 또는 외부 링크) */
export function MatOpen({ m, token }: { m: Pick<Mat, "id" | "has_file" | "link_url" | "filename" | "size">; token?: string }) {
  return (
    <span className="row" style={{ gap: 6 }}>
      {m.has_file && <a href={`/api/materials/${m.id}/file${token ? `?t=${encodeURIComponent(token)}` : ""}`} target="_blank" rel="noreferrer" title={m.filename ?? ""}>📄 파일{m.size ? ` (${mb(m.size)})` : ""}</a>}
      {m.link_url && (/^https?:/i.test(m.link_url)
        ? <a href={m.link_url} target="_blank" rel="noreferrer noopener">🔗 링크</a>
        : <span className="small muted" title="사내 공유폴더 경로 — 복사해서 탐색기에 붙여넣으세요">📁 {m.link_url}</span>)}
    </span>
  );
}

