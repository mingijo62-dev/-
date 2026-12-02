"use client";
import { useCallback, useEffect, useState } from "react";
import { api, download, fmtTime } from "@/lib/client";
import { Modal, toast } from "@/components/ui";
import { ACCEPT, bump, MatOpen, plusYear, ReviewDate, StatusBadge, today, type Mat, type TType } from "@/components/MaterialBits";

export default function LibraryPage() {
  const [tab, setTab] = useState<"mat" | "type">("mat");
  const [types, setTypes] = useState<TType[]>([]);
  const loadTypes = useCallback(() => api<TType[]>("/api/types").then(setTypes), []);
  useEffect(() => { loadTypes(); }, [loadTypes]);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>교육 자료실</h1>
          <div className="muted small">교육 유형별 표준 자료를 한곳에서 관리합니다. 교육을 만들 때 여기서 <b>승인된 자료</b>를 골라 연결하며, 자료를 개정해도 지난 교육에는 당시 버전이 그대로 남습니다.</div>
        </div>
      </div>
      <div className="tabs">
        <button className={tab === "mat" ? "active" : ""} onClick={() => setTab("mat")}>자료 목록</button>
        <button className={tab === "type" ? "active" : ""} onClick={() => setTab("type")}>교육 유형 기준</button>
      </div>
      {tab === "mat" ? <Materials types={types} onTypes={loadTypes} /> : <Types types={types} reload={loadTypes} />}
    </>
  );
}

function Materials({ types, onTypes }: { types: TType[]; onTypes: () => void }) {
  const [f, setF] = useState({ type_id: "", status: "", q: "", review: "" });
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
          <thead><tr><th>유형</th><th>세부주제</th><th>자료명</th><th>버전</th><th>개정일</th><th>상태</th><th>다음 검토</th><th>적용부서</th><th className="num">사용</th><th></th></tr></thead>
          <tbody>
            {rows?.map((m) => (
              <tr key={m.id} style={m.status === "retired" ? { opacity: 0.6 } : undefined}>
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
            {rows && !rows.length && <tr><td colSpan={10} className="empty">등록된 자료가 없습니다. [+ 자료 등록]으로 시작하세요.</td></tr>}
          </tbody>
        </table>
      </div>
      {edit && <MaterialModal mode={edit.mode} init={edit.m} types={types} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); onTypes(); }} />}
      {hist && <HistoryModal m={hist} onClose={() => setHist(null)} />}
    </div>
  );
}

function MaterialModal({ mode, init, types, onClose, onSaved }: { mode: "new" | "edit" | "revise"; init?: Mat; types: TType[]; onClose: () => void; onSaved: () => void }) {
  const t0 = today();
  const [m, setM] = useState({
    type_id: String(init?.type_id ?? ""), topic: init?.topic ?? "", title: init?.title ?? "",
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
          <thead><tr><th>유형명</th><th>실시 시기</th><th>대상</th><th>최소시간(h)</th><th>근거(법령·사내규정)</th><th>사용</th><th className="num">자료/교육</th><th></th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id || `n${i}`}>
                <td><input value={r.name} onChange={(e) => upd(i, "name", e.target.value)} style={{ minWidth: 140 }} /></td>
                <td><input value={r.timing} onChange={(e) => upd(i, "timing", e.target.value)} style={{ minWidth: 200 }} /></td>
                <td><input value={r.target_desc} onChange={(e) => upd(i, "target_desc", e.target.value)} style={{ minWidth: 140 }} /></td>
                <td><input type="number" step="0.5" min="0" value={r.min_hours ?? ""} onChange={(e) => upd(i, "min_hours", e.target.value)} style={{ width: 80 }} /></td>
                <td><input value={r.legal_basis} onChange={(e) => upd(i, "legal_basis", e.target.value)} style={{ minWidth: 160 }} placeholder="예) 산안법 시행규칙 별표4" /></td>
                <td><input type="checkbox" checked={r.active} onChange={(e) => upd(i, "active", e.target.checked)} /></td>
                <td className="num small">{r.material_count ?? 0} / {r.training_count ?? 0}</td>
                <td className="right nowrap"><button className="btn sm primary" onClick={() => save(r)}>저장</button>{" "}<button className="btn sm danger" onClick={() => del(r)}>삭제</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setRows([...rows, { id: 0, name: "", timing: "", target_desc: "", min_hours: null, legal_basis: "", active: true, material_count: 0, training_count: 0 }])}>+ 유형 추가</button>
    </div>
  );
}
