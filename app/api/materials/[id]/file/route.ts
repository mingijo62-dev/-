import { db } from "@/lib/db";
import { errorResponse, HttpError, int } from "@/lib/api";
import { getUser } from "@/lib/auth";
import { verifyWeeklyToken } from "@/lib/weekly";

/** 자료 파일 열람: 로그인 사용자 / 직원은 오늘 출석 QR 토큰 + 진행 중 교육에 연결된 자료만 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const id = int((await ctx.params).id);
    const sql = await db();
    if (!(await getUser())) {
      const t = new URL(req.url).searchParams.get("t") || "";
      if (!(await verifyWeeklyToken(sql, t))) throw new HttpError(401, "접근 권한이 없습니다.");
      const [linked] = await sql`SELECT 1 FROM training_materials tm JOIN trainings t ON t.id = tm.training_id
                                 WHERE tm.material_id = ${id} AND t.status = 'active' LIMIT 1`;
      if (!linked) throw new HttpError(403, "공개되지 않은 자료입니다.");
    }
    const [f] = await sql`SELECT filename, mime, data FROM materials WHERE id = ${id}`;
    if (!f || !f.data) throw new HttpError(404, "파일을 찾을 수 없습니다.");
    const inline = /^(application\/pdf|image\/)/.test(f.mime);
    return new Response(new Uint8Array(f.data as Buffer), {
      headers: {
        "Content-Type": f.mime,
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="file"; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
