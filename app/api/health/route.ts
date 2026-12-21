import { NextResponse } from "next/server";
import { client, db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** 비밀번호·접속주소가 섞이지 않도록 오류 문구 정리 */
function safe(e: unknown) {
  const err = e as { code?: string; errno?: string; severity?: string; message?: string };
  const msg = String(err?.message ?? e)
    .replace(/postgres(ql)?:\/\/\S+/gi, "[url]")
    .replace(/password[^,;]*/gi, "password …")
    .slice(0, 300);
  return { code: err?.code ?? err?.errno ?? null, message: msg };
}

/**
 * 장애 진단용 (로그인 불필요, 개인정보 미포함)
 *  1) 환경변수 존재 여부  2) DB 접속(SELECT 1)  3) 스키마 준비(db())
 */
export async function GET() {
  const out: Record<string, unknown> = {
    env: {
      DATABASE_URL: !!(process.env.DATABASE_URL || process.env.POSTGRES_URL),
      AUTH_SECRET: (process.env.AUTH_SECRET?.length ?? 0) >= 16,
    },
  };
  const t0 = Date.now();
  try {
    await client()`SELECT 1`;
    out.connect = { ok: true, ms: Date.now() - t0 };
  } catch (e) {
    out.connect = { ok: false, ms: Date.now() - t0, ...safe(e) };
    return NextResponse.json(out, { status: 503 });
  }
  try {
    const sql = await db();
    const [v] = await sql`SELECT value FROM settings WHERE key = 'schema_version'`;
    out.schema = { ok: true, version: v?.value ?? null };
  } catch (e) {
    out.schema = { ok: false, ...safe(e) };
    return NextResponse.json(out, { status: 503 });
  }
  return NextResponse.json({ ...out, ok: true });
}
