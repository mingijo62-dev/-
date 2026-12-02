"use client";
import { useCallback, useEffect, useState } from "react";
import { api, download, fmtTime } from "@/lib/client";
import { Modal, toast } from "@/components/ui";
import { ACCEPT, bump, MatOpen, plusYear, ReviewDate, StatusBadge, today, type Mat, type Part, type TType } from "@/components/MaterialBits";

export default function LibraryPage() {
  const [tab, setTab] = useState<"part" | "mat" | "type" | "parts">("part");
  const [types, setTypes] = useState<TType[]>([]);
  const [parts, setParts] = useState<Part[]>([]);
  const loadTypes = useCallback(() => api<TType[]>("/api/types").then(setTypes), []);
  const loadParts = useCallback(() => api<Part[]>("/api/parts").then(setParts), []);
  const reloadAll = useCallback(() => { loadTypes(); loadParts(); }, [loadTypes, loadParts]);
  useEffect(() => { reloadAll(); }, [reloadAll]);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>교육 자료실</h1>
          <div className="muted small">교육 유형별 표준 자료를 한곳에서 관리합니다. 교육을 만들 때 여기서 <b>승인된 자료</b>를 골라 연결하며, 자료를 개정해도 지난 교육에는 당시 버전이 그대로 남습니다.</div>
        </div>
      </div>
      <div className="tabs">
        <button className={tab === "part" ? "active" : ""} onClick={() => setTab("part")}>파트별 자료</button>
        <button className={tab === "mat" ? "active" : ""} onClick={() => setTab("mat")}>전체 목록</button>
        <button className={tab === "type" ? "active" : ""} onClick={() => setTab("type")}>교육 유형 기준</button>
        <button className={tab === "parts" ? "active" : ""} onClick={() => setTab("parts")}>파트 관리</button>
      </div>
      {tab === "part" && <PartView types={types} parts={parts} onChanged={reloadAll} />}
      {tab === "mat" && <Materials types={types} parts={parts} onTypes={reloadAll} />}
      {tab === "type" && <Types types={types} reload={loadTypes} />}
      {tab === "parts" && <Parts parts={parts} reload={loadParts} />}
    </>
  );
}

function Materials({ types, parts, onTypes }: { types: TType[]; parts: Part[]; onTypes: () => void }) {
  const [f, setF] = useState({ part_id: "", type_id: "", status: "", q: "", review: "" });
  const [rows, setRows] = useState<Mat[] | null>(null);
  const [edit, setEdit] = useState<{ mode: "new" | "edit" | "revise"; m?: Mat } | null>(null);
  const [hist, setHist] = useState<Mat | null>(null);

  const load = useCallback(() => {
    const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
    return api<Mat[]>(`/api/materials?${p}`).then(setRows);
  }, [f]);
  useEffect(() => { load(); }, [load]);

  const del = async (m: Mat) => {
    if (!confirm(`'${m.title}' v${m.version} 자료를 삭제할까요?`)) return;
    try { await api(`/api/materials/${m.id}`, { method: "DELETE" }); toast("삭제되었습니다."); load(); onTypes(); }
    catch (e) { alert(e instanceof Error ? e.message : "실패"); }
  };
  const dueCount = rows?.filter((m) => m.next_review && m.next_review < today() && m.status !== "retired").length ?? 0;

  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 12 }}>
        <select value={f.part_id} onChange={(e) => setF({ ...f, part_id: e.target.value })} style={{ width: "auto" }}>
          <option value="">전체 파트</option>
          {parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value="none">공통(전 파트)</option>
        </select>
        <select value={f.type_id} onChange={(e) => setF({ ...f, type_id: e.target.value })} style={{ width: "auto" }}>
          <option value="">전체 유형</option>
          {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} style={{ width: "auto" }}>
          <option value="">사용 중 (승인+작성중)</option><option value="approved">승인</option><option value="draft">작성중</option>
          <option value="retired">폐기(이전 버전)</option><option value="all">전체</option>
        </select>
        <label className="row small"><input type="checkbox" checked={f.review === "due"} onChange={(e) => setF({ ...f, review: e.target.checked ? "due" : "" })} /> 검토 30일 이내·지남</label>
        <form onSubmit={(e) => { e.preventDefault(); load(); }} className="row" style={{ flex: 1, minWidth: 200 }}>
          <input placeholder="자료명·주제·부서 검색" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} style={{ flex: 1 }} />
        </form>
        <button className="btn" onClick={() => download("/api/materials/export").catch((e) => alert(e.message))}>⬇ 자료 목록 엑셀</button>
        <button className="btn primary" onClick={() => setEdit({ mode: "new" })}>+ 자료 등록</button>
      </div>
      {dueCount > 0 && <div className="alert warn small" style={{ marginBottom: 10 }}>검토일이 지난 자료가 <b>{dueCount}건</b> 있습니다. 내용을 확인하고 개정하거나 검토일을 갱신하세요.</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>파트</th><th>유형</th><th>세부주제</th><th>자료명</th><th>버전</th><th>개정일</th><th>상태</th><th>다음 검토</th><th>적용부서</th><th className="num">사용</th><th></th></tr></thead>
          <tbody>
            {rows?.map((m) => (
              <tr key={m.id} style={m.status === "retired" ? { opacity: 0.6 } : undefined}>
                <td className="small nowrap">{m.part_name ?? <span className="muted">공통</span>}</td>
                <td className="small nowrap">{m.type_name ?? <span className="muted">미분류</span>}</td>
                <td className="small">{m.topic}</td>
                <td><b>{m.title}</b><br /><MatOpen m={m} /></td>
                <td className="mono nowrap">v{m.version}{(m.version_count ?? 1) > 1 && <button className="btn sm ghost" onClick={() => setHist(m)} title="버전 이력">🕘</button>}</td>
                <td className="small mono nowrap">{m.revised_at ?? "-"}</td>
                <td><StatusBadge s={m.status} /></td>
                <td className="nowrap"><ReviewDate d={m.next_review} status={m.status} /></td>
                <td className="small">{m.departments}</td>
                <td className="num"><button className="btn sm ghost" onClick={() => setHist(m)} title="사용된 교육 보기">{m.used_count}건</button></td>
                <td className="right nowrap">
                  {m.status !== "retired" && <button className="btn sm" onClick={() => setEdit({ mode: "revise", m })}>개정</button>}{" "}
                  <button className="btn sm" onClick={() => setEdit({ mode: "edit", m })}>수정</button>{" "}
                  <button className="btn sm danger" onClick={() => del(m)}>삭제</button>
                </td>
              </tr>
            ))}
            {rows && !rows.length && <tr><td colSpan={11} className="empty">등록된 자료가 없습니다. [+ 자료 등록]으로 시작하세요.</td></tr>}
          </tbody>
        </table>
      </div>
      {edit && <MaterialModal mode={edit.mode} init={edit.m} types={types} parts={parts} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); onTypes(); }} />}
      {hist && <HistoryModal m={hist} onClose={() => setHist(null)} />}
    </div>
  );
}

function MaterialModal({ mode, init, preset, types, parts, onClose, onSaved }: { mode: "new" | "edit" | "revise"; init?: Mat; preset?: { type_id?: number | null; part_id?: number | null }; types: TType[]; parts: Part[]; onClose: () => void; onSaved: () => void }) {
  const t0 = today();
  const [m, setM] = useState({
    part_id: String(init?.part_id ?? preset?.part_id ?? ""),
    type_id: String(init?.type_id ?? preset?.type_id ?? ""), topic: init?.topic ?? "", title: init?.title ?? "",
    version: mode === "revise" ? bump(init!.version) : init?.version ?? "1",
    revised_at: mode === "revise" ? t0 : init?.revised_at ?? t0,
    author: init?.author ?? "", reviewer: init?.reviewer ?? "",
    status: mode === "revise" ? "approved" : init?.status ?? "approved",
    next_review: mode === "revise" ? plusYear(t0) : init?.next_review ?? (mode === "new" ? plusYear(t0) : ""),
    departments: init?.departments ?? "", note: mode === "revise" ? "" : init?.note ?? "", link_url: init?.link_url ?? "",
  });
  const [file, setFile] = useState<File | null>(null);
  const [keepFile, setKeepFile] = useState(true);
  const [removeFile, setRemoveFile] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof m) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setM({ ...m, [k]: e.target.value });

  const save = async () => {
    setErr("");
    if (file && file.size > 4 * 1024 * 1024) return setErr("파일은 4MB 이하만 올릴 수 있습니다. 큰 자료는 링크로 등록하세요.");
    setBusy(true);
    const fd = new FormData();
    Object.entries(m).forEach(([k, v]) => fd.set(k, v));
    if (file) fd.set("file", file);
    if (mode === "revise" && keepFile) fd.set("keep_file", "1");
    if (mode === "edit" && removeFile) fd.set("remove_file", "1");
    try {
      if (mode === "new") await api("/api/materials", { form: fd });
      else if (mode === "edit") await api(`/api/materials/${init!.id}`, { method: "PATCH", form: fd });
      else await api(`/api/materials/${init!.id}/revise`, { form: fd });
      toast(mode === "revise" ? `v${m.version}으로 개정되었습니다.` : "저장되었습니다.");
      onSaved();
    } catch (e) { setErr(e instanceof Error ? e.message : "실패"); setBusy(false); }
  };

  return (
    <Modal wide title={mode === "new" ? "자료 등록" : mode === "edit" ? "자료 수정" : `자료 개정 (v${init!.version} → 새 버전)`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={busy} onClick={save}>{busy ? "저장 중..." : mode === "revise" ? "개정 등록" : "저장"}</button></>}>
      <div className="stack">
        {mode === "revise" && <div className="alert info small">새 버전으로 등록되고 <b>이전 버전은 '폐기'</b>로 바뀝니다. 이전 버전을 사용한 교육 기록에는 그 버전이 그대로 남습니다.</div>}
        {mode === "edit" && <div className="alert info small">오탈자·정보 정정용입니다. <b>자료 내용이 바뀌었다면 [개정]</b>을 사용하세요. (이 자료를 쓴 지난 교육에도 수정 내용이 반영됩니다)</div>}
        <div className="form-grid">
          <label className="field">파트
            <select value={m.part_id} onChange={set("part_id")}>
              <option value="">공통 (전 파트)</option>
              {parts.filter((p) => p.active || String(p.id) === m.part_id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="field">교육 유형
            <select value={m.type_id} onChange={set("type_id")}>
              <option value="">(미분류)</option>
              {types.filter((t) => t.active || String(t.id) === m.type_id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="field">세부 주제<input value={m.topic} onChange={set("topic")} placeholder="예) 황산 / 지게차 / PM23 공정" /></label>
          <label className="field" style={{ gridColumn: "span 2" }}>자료명 *<input value={m.title} onChange={set("title")} placeholder="예) 황산 MSDS 교육자료" /></label>
          <label className="field">버전<input value={m.version} onChange={set("version")} /></label>
          <label className="field">개정일<input type="date" value={m.revised_at} onChange={set("revised_at")} /></label>
          <label className="field">상태
            <select value={m.status} onChange={set("status")}><option value="approved">승인 (교육에 사용 가능)</option><option value="draft">작성중</option><option value="retired">폐기</option></select>
          </label>
          <label className="field">다음 검토일<input type="date" value={m.next_review} onChange={set("next_review")} /></label>
          <label className="field">작성자<input value={m.author} onChange={set("author")} /></label>
          <label className="field">검토·승인자<input value={m.reviewer} onChange={set("reviewer")} /></label>
          <label className="field" style={{ gridColumn: "span 2" }}>적용 부서·공정<input value={m.departments} onChange={set("departments")} placeholder="예) 생산2팀-PM23, 공무팀" /></label>
        </div>
        <label className="field">파일 (4MB 이하 · PDF·PPT·한글·워드·엑셀·이미지)
          <input type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          {init?.has_file && !file && mode === "edit" && (
            <span className="row small"><span className="muted">현재: {init.filename}</span>
              <label className="row small"><input type="checkbox" checked={removeFile} onChange={(e) => setRemoveFile(e.target.checked)} /> 파일 삭제</label></span>
          )}
          {init?.has_file && !file && mode === "revise" && (
            <label className="row small"><input type="checkbox" checked={keepFile} onChange={(e) => setKeepFile(e.target.checked)} /> 이전 파일({init.filename}) 그대로 사용</label>
          )}
        </label>
        <label className="field">또는 링크 (그룹웨어 주소 http(s)://… 또는 공유폴더 \\서버\경로)
          <input value={m.link_url} onChange={set("link_url")} placeholder="큰 동영상·자료는 링크로 등록하세요" />
        </label>
        <label className="field">{mode === "revise" ? "개정 사유" : "비고"}<textarea rows={2} value={m.note} onChange={set("note")} /></label>
        {err && <div className="alert err">{err}</div>}
      </div>
    </Modal>
  );
}

function HistoryModal({ m, onClose }: { m: Mat; onClose: () => void }) {
  const [d, setD] = useState<(Mat & { versions: Mat[]; trainings: { id: number; title: string; material_id: number }[] }) | null>(null);
  useEffect(() => { api(`/api/materials/${m.id}`).then(setD); }, [m.id]);
  return (
    <Modal wide title={`버전 이력 · 사용 교육 — ${m.title}`} onClose={onClose}>
      {!d ? <p className="muted">불러오는 중...</p> : (
        <div className="stack">
          <div className="table-wrap">
            <table>
              <thead><tr><th>버전</th><th>개정일</th><th>상태</th><th>작성/검토</th><th>개정 사유·비고</th><th>자료</th><th>사용 교육</th></tr></thead>
              <tbody>
                {d.versions.map((v) => (
                  <tr key={v.id}>
                    <td className="mono"><b>v{v.version}</b></td><td className="small mono">{v.revised_at ?? "-"}</td><td><StatusBadge s={v.status} /></td>
                    <td className="small">{v.author}{v.reviewer && ` / ${v.reviewer}`}</td><td className="small">{v.note}</td>
                    <td><MatOpen m={v} /></td>
                    <td className="small">{d.trainings.filter((t) => t.material_id === v.id).map((t) => t.title).join(", ") || <span className="muted">-</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="small muted">등록: {fmtTime(d.created_at)}</div>
        </div>
      )}
    </Modal>
  );
}

function Types({ types, reload }: { types: TType[]; reload: () => void }) {
  const [rows, setRows] = useState<TType[]>([]);
  useEffect(() => setRows(types), [types]);
  const upd = (i: number, k: keyof TType, v: unknown) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const save = async (r: TType) => {
    try {
      if (r.id) await api(`/api/types/${r.id}`, { method: "PATCH", body: r });
      else await api("/api/types", { body: r });
      toast("저장되었습니다."); reload();
    } catch (e) { alert(e instanceof Error ? e.message : "실패"); }
  };
  const del = async (r: TType) => {
    if (!r.id) return setRows(rows.filter((x) => x !== r));
    if (!confirm(`'${r.name}' 유형을 삭제할까요?`)) return;
    try { await api(`/api/types/${r.id}`, { method: "DELETE" }); reload(); } catch (e) { alert(e instanceof Error ? e.message : "실패"); }
  };
  return (
    <div className="card">
      <div className="alert info small" style={{ marginBottom: 12 }}>
        교육 유형별 기준을 정리해 두는 곳입니다. <b>최소 교육시간·실시 시기·대상은 최신 산업안전보건법 시행규칙과 사내 규정을 확인해 안전팀이 입력</b>하세요. (기본값은 이름과 일반적인 실시 시기만 넣어 두었습니다)
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>유형명</th><th>실시 시기</th><th>대상</th><th>최소시간(h)</th><th>근거(법령·사내규정)</th><th title="자료실 '파트별 자료'에 칸으로 표시">파트별 관리</th><th>사용</th><th className="num">자료/교육</th><th></th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id || `n${i}`}>
                <td><input value={r.name} onChange={(e) => upd(i, "name", e.target.value)} style={{ minWidth: 140 }} /></td>
                <td><input value={r.timing} onChange={(e) => upd(i, "timing", e.target.value)} style={{ minWidth: 200 }} /></td>
                <td><input value={r.target_desc} onChange={(e) => upd(i, "target_desc", e.target.value)} style={{ minWidth: 140 }} /></td>
                <td><input type="number" step="0.5" min="0" value={r.min_hours ?? ""} onChange={(e) => upd(i, "min_hours", e.target.value)} style={{ width: 80 }} /></td>
                <td><input value={r.legal_basis} onChange={(e) => upd(i, "legal_basis", e.target.value)} style={{ minWidth: 160 }} placeholder="예) 산안법 시행규칙 별표4" /></td>
                <td className="center"><input type="checkbox" checked={!!r.by_part} onChange={(e) => upd(i, "by_part", e.target.checked)} /></td>
                <td><input type="checkbox" checked={r.active} onChange={(e) => upd(i, "active", e.target.checked)} /></td>
                <td className="num small">{r.material_count ?? 0} / {r.training_count ?? 0}</td>
                <td className="right nowrap"><button className="btn sm primary" onClick={() => save(r)}>저장</button>{" "}<button className="btn sm danger" onClick={() => del(r)}>삭제</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setRows([...rows, { id: 0, name: "", timing: "", target_desc: "", min_hours: null, legal_basis: "", active: true, by_part: false, material_count: 0, training_count: 0 }])}>+ 유형 추가</button>
    </div>
  );
}

/** 파트별 자료: 왼쪽 파트 목록, 오른쪽 '파트별 관리' 유형(MSDS·작업변경 시·특별교육)별 칸 */
function PartView({ types, parts, onChanged }: { types: TType[]; parts: Part[]; onChanged: () => void }) {
  const [sel, setSel] = useState<string>("");
  const [rows, setRows] = useState<Mat[] | null>(null);
  const [summary, setSummary] = useState<{ part_id: number | null; type_id: number | null; n: number; overdue: number }[]>([]);
  const [edit, setEdit] = useState<{ mode: "new" | "edit" | "revise"; m?: Mat; preset?: { type_id: number | null; part_id: number | null } } | null>(null);
  const [hist, setHist] = useState<Mat | null>(null);
  const [showAll, setShowAll] = useState(false);
  const active = parts.filter((p) => p.active);
  const cols = types.filter((t) => t.by_part && t.active);
  useEffect(() => { if (!sel && active.length) setSel(String(active[0].id)); }, [active, sel]);

  const load = useCallback(async () => {
    if (!sel) return;
    const [r, sm] = await Promise.all([api<Mat[]>(`/api/materials?part_id=${sel}`), api<typeof summary>("/api/materials/summary")]);
    setRows(r); setSummary(sm);
  }, [sel]);
  useEffect(() => { load(); }, [load]);

  const cnt = (pid: number | null, tid?: number) => summary.filter((x) => x.part_id === pid && (tid === undefined ? cols.some((c) => c.id === x.type_id) : x.type_id === tid)).reduce((a, x) => a + x.n, 0);
  const due = (pid: number | null) => summary.filter((x) => x.part_id === pid).reduce((a, x) => a + x.overdue, 0);
  const partId = sel === "none" ? null : Number(sel);
  const partName = sel === "none" ? "공통 (전 파트)" : parts.find((p) => String(p.id) === sel)?.name ?? "";
  const others = rows?.filter((m) => !cols.some((c) => c.id === m.type_id)) ?? [];
  const after = () => { setEdit(null); load(); onChanged(); };
  const del = async (m: Mat) => {
    if (!confirm(`'${m.title}' v${m.version} 자료를 삭제할까요?`)) return;
    try { await api(`/api/materials/${m.id}`, { method: "DELETE" }); toast("삭제되었습니다."); load(); onChanged(); }
    catch (e) { alert(e instanceof Error ? e.message : "실패"); }
  };

  const List = ({ list, typeId }: { list: Mat[]; typeId: number | null }) => (
    <>
      {!list.length && <div className="muted small" style={{ padding: "6px 0" }}>등록된 자료가 없습니다.</div>}
      {list.map((m) => (
        <div key={m.id} className="file-row" style={{ alignItems: "flex-start" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div>{m.topic && <span className="muted small">[{m.topic}] </span>}<b>{m.title}</b> <span className="mono small">v{m.version}</span> <StatusBadge s={m.status} /></div>
            <div className="row small" style={{ gap: 10 }}>
              <span className="muted">개정 {m.revised_at ?? "-"}</span>
              <span>검토 <ReviewDate d={m.next_review} status={m.status} /></span>
              <MatOpen m={m} />
              {(m.version_count ?? 1) > 1 || (m.used_count ?? 0) > 0 ? <button className="btn sm ghost" onClick={() => setHist(m)}>🕘 이력·사용 {m.used_count}건</button> : null}
            </div>
          </div>
          <div className="nowrap">
            {m.status !== "retired" && <button className="btn sm" onClick={() => setEdit({ mode: "revise", m })}>개정</button>}{" "}
            <button className="btn sm" onClick={() => setEdit({ mode: "edit", m })}>수정</button>{" "}
            <button className="btn sm danger" onClick={() => del(m)}>삭제</button>
          </div>
        </div>
      ))}
      <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setEdit({ mode: "new", preset: { type_id: typeId, part_id: partId } })}>+ 등록</button>
    </>
  );

  return (
    <div className="part-layout">
      <div className="card part-list">
        {active.map((p) => {
          const n = cnt(p.id), d = due(p.id);
          return (
            <button key={p.id} className={`part-item${sel === String(p.id) ? " on" : ""}`} onClick={() => setSel(String(p.id))}>
              <span>{p.name}</span>
              <span className="row" style={{ gap: 4 }}>
                {d > 0 && <span className="badge bad" title="검토일 지난 자료">{d}</span>}
                <span className={`badge ${n ? "brand" : ""}`}>{n}</span>
              </span>
            </button>
          );
        })}
        <button className={`part-item${sel === "none" ? " on" : ""}`} onClick={() => setSel("none")}>
          <span className="muted">공통 (전 파트)</span><span className="badge">{cnt(null)}</span>
        </button>
        <button className="btn sm ghost" style={{ marginTop: 8, width: "100%" }} onClick={() => setShowAll(true)}>📊 파트별 현황표</button>
      </div>

      <div className="stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>{partName}</h2>
          <button className="btn" onClick={() => download("/api/materials/export").catch((e) => alert(e.message))}>⬇ 자료 목록 엑셀</button>
        </div>
        {!cols.length && <div className="alert warn small">[교육 유형 기준] 탭에서 '파트별 관리'에 체크한 유형이 없습니다.</div>}
        {!rows && <p className="muted">불러오는 중...</p>}
        {rows && cols.map((t) => {
          const list = rows.filter((m) => m.type_id === t.id);
          return (
            <div className="card" key={t.id}>
              <div className="row" style={{ marginBottom: 4 }}>
                <h3 style={{ margin: 0 }}>{t.name}</h3>
                <span className="badge brand">{list.length}</span>
                {t.timing && <span className="muted small">{t.timing}</span>}
              </div>
              <List list={list} typeId={t.id} />
            </div>
          );
        })}
        {rows && others.length > 0 && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>기타 유형 자료 <span className="badge">{others.length}</span></h3>
            {others.map((m) => (
              <div key={m.id} className="file-row">
                <span style={{ flex: 1 }}><span className="muted small">{m.type_name ?? "미분류"} · </span><b>{m.title}</b> <span className="mono small">v{m.version}</span> <StatusBadge s={m.status} /></span>
                <MatOpen m={m} />
                <button className="btn sm" onClick={() => setEdit({ mode: "edit", m })}>수정</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {edit && <MaterialModal mode={edit.mode} init={edit.m} preset={edit.preset} types={types} parts={parts} onClose={() => setEdit(null)} onSaved={after} />}
      {hist && <HistoryModal m={hist} onClose={() => setHist(null)} />}
      {showAll && (
        <Modal wide title="파트별 자료 현황" onClose={() => setShowAll(false)}>
          <div className="table-wrap">
            <table>
              <thead><tr><th>파트</th>{cols.map((t) => <th key={t.id} className="center">{t.name}</th>)}<th className="center">검토 지남</th></tr></thead>
              <tbody>
                {[...active.map((p) => ({ id: p.id as number | null, name: p.name })), { id: null, name: "공통 (전 파트)" }].map((p) => (
                  <tr key={p.name} style={{ cursor: "pointer" }} onClick={() => { setSel(p.id === null ? "none" : String(p.id)); setShowAll(false); }}>
                    <td><b>{p.name}</b></td>
                    {cols.map((t) => { const n = cnt(p.id, t.id); return <td key={t.id} className="center">{n ? <span className="badge ok">{n}</span> : <span className="badge bad">0</span>}</td>; })}
                    <td className="center">{due(p.id) ? <span className="badge bad">{due(p.id)}</span> : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="small muted" style={{ marginTop: 8 }}>빨간 0 = 해당 유형 자료 없음. 행을 누르면 그 파트로 이동합니다.</div>
        </Modal>
      )}
    </div>
  );
}

/** 파트 관리: 추가·이름 변경·순서·사용 여부 */
function Parts({ parts, reload }: { parts: Part[]; reload: () => void }) {
  const [rows, setRows] = useState<Part[]>([]);
  const [name, setName] = useState("");
  useEffect(() => setRows(parts), [parts]);
  const call = async (fn: () => Promise<unknown>, msg?: string) => {
    try { await fn(); if (msg) toast(msg); reload(); } catch (e) { alert(e instanceof Error ? e.message : "실패"); }
  };
  return (
    <div className="card" style={{ maxWidth: 720 }}>
      <form className="row" style={{ marginBottom: 12 }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) call(() => api("/api/parts", { body: { name } }), "파트가 추가되었습니다.").then(() => setName("")); }}>
        <input placeholder="새 파트명 (예: CM23파트)" value={name} onChange={(e) => setName(e.target.value)} style={{ maxWidth: 280 }} />
        <button className="btn primary">+ 파트 추가</button>
      </form>
      <div className="table-wrap">
        <table>
          <thead><tr><th>순서</th><th>파트명</th><th>사용</th><th className="num">자료</th><th></th></tr></thead>
          <tbody>
            {rows.map((p, i) => (
              <tr key={p.id}>
                <td className="nowrap">
                  <button className="btn sm ghost" disabled={i === 0} onClick={() => call(() => api(`/api/parts/${p.id}`, { method: "PATCH", body: { move: -1 } }))}>▲</button>
                  <button className="btn sm ghost" disabled={i === rows.length - 1} onClick={() => call(() => api(`/api/parts/${p.id}`, { method: "PATCH", body: { move: 1 } }))}>▼</button>
                </td>
                <td><input value={p.name} onChange={(e) => setRows(rows.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)))} /></td>
                <td className="center"><input type="checkbox" checked={p.active} onChange={(e) => call(() => api(`/api/parts/${p.id}`, { method: "PATCH", body: { active: e.target.checked } }))} /></td>
                <td className="num">{p.material_count}</td>
                <td className="right nowrap">
                  <button className="btn sm primary" onClick={() => call(() => api(`/api/parts/${p.id}`, { method: "PATCH", body: { name: p.name } }), "저장되었습니다.")}>저장</button>{" "}
                  <button className="btn sm danger" onClick={() => confirm(`'${p.name}' 파트를 삭제할까요?`) && call(() => api(`/api/parts/${p.id}`, { method: "DELETE" }), "삭제되었습니다.")}>삭제</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="small muted" style={{ marginTop: 8 }}>자료가 있는 파트는 삭제 대신 '사용' 체크를 해제하세요. (목록에서 숨겨지고 자료는 보존)</div>
    </div>
  );
}
