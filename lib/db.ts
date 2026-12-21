import postgres from "postgres";

type Sql = ReturnType<typeof postgres>;

const g = globalThis as unknown as { __sql?: Sql; __schema?: Promise<void> };

export function client(): Sql {
  if (!g.__sql) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new Error("DATABASE_URL 환경변수가 설정되지 않았습니다.");
    g.__sql = postgres(url, {
      max: 5,
      idle_timeout: 20,
      prepare: false, // Neon/pgbouncer pooled connection 호환
      onnotice: () => {},
    });
  }
  return g.__sql;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS admins (
  id            SERIAL PRIMARY KEY,
  username      TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin','staff')),
  failed_count  INT  NOT NULL DEFAULT 0,
  locked_until  TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employees (
  id          SERIAL PRIMARY KEY,
  emp_no      TEXT UNIQUE NOT NULL,
  name        TEXT NOT NULL,
  shift_type  TEXT NOT NULL DEFAULT '',
  department  TEXT NOT NULL DEFAULT '',
  work_group  TEXT NOT NULL DEFAULT '',
  position    TEXT NOT NULL DEFAULT '',
  qr_token    TEXT UNIQUE NOT NULL,
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_emp_name ON employees(name);
CREATE INDEX IF NOT EXISTS idx_emp_dept ON employees(department);

CREATE TABLE IF NOT EXISTS trainings (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  target      JSONB NOT NULL DEFAULT '{}'::jsonb,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rounds (
  id          SERIAL PRIMARY KEY,
  training_id INT NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  round_no    INT NOT NULL,
  edu_date    DATE NOT NULL,
  start_time  TEXT NOT NULL DEFAULT '',
  end_time    TEXT NOT NULL DEFAULT '',
  location    TEXT NOT NULL DEFAULT '',
  instructor  TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('ready','open','closed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (training_id, round_no)
);

CREATE TABLE IF NOT EXISTS attendance (
  id          SERIAL PRIMARY KEY,
  training_id INT NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  round_id    INT NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  employee_id INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  checked_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  checked_by  INT REFERENCES admins(id) ON DELETE SET NULL,
  method      TEXT NOT NULL DEFAULT 'qr' CHECK (method IN ('qr','manual')),
  UNIQUE (training_id, employee_id)
);
CREATE INDEX IF NOT EXISTS idx_att_round ON attendance(round_id);
CREATE INDEX IF NOT EXISTS idx_att_time ON attendance(training_id, checked_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id         BIGSERIAL PRIMARY KEY,
  admin_id   INT REFERENCES admins(id) ON DELETE SET NULL,
  username   TEXT NOT NULL DEFAULT '',
  action     TEXT NOT NULL,
  detail     TEXT NOT NULL DEFAULT '',
  ip         TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_logs(created_at DESC);

-- v2: 주간 공용 QR 자가출석
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS device_id TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS ip TEXT NOT NULL DEFAULT '';
ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_method_check;
CREATE INDEX IF NOT EXISTS idx_att_device ON attendance(training_id, device_id);
CREATE INDEX IF NOT EXISTS idx_audit_ip ON audit_logs(ip, action, created_at DESC);

-- v2: 교육 자료 파일
CREATE TABLE IF NOT EXISTS training_files (
  id          SERIAL PRIMARY KEY,
  training_id INT NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  filename    TEXT NOT NULL,
  mime        TEXT NOT NULL DEFAULT 'application/octet-stream',
  size        INT  NOT NULL,
  data        BYTEA NOT NULL,
  uploaded_by INT REFERENCES admins(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_files_training ON training_files(training_id);

-- v2: 사이트 설정 (로고, 회사명, 주간 QR 버전)
-- v2.2: 관리감독자 (법정 교육 이수 면제 → 항상 출석 인정)
ALTER TABLE employees ADD COLUMN IF NOT EXISTS is_supervisor BOOLEAN NOT NULL DEFAULT false;

-- v2.5: 입력 실패 제한을 기기 단위로 (회사 와이파이 공용 IP 대응)
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS device TEXT;
CREATE INDEX IF NOT EXISTS idx_audit_device ON audit_logs(device, action, created_at DESC);

-- v2.6: 교육 유형 + 자료실 (기존 데이터 변경 없음, 추가만)
CREATE TABLE IF NOT EXISTS training_types (
  id          SERIAL PRIMARY KEY,
  name        TEXT UNIQUE NOT NULL,
  timing      TEXT NOT NULL DEFAULT '',   -- 실시 시기
  target_desc TEXT NOT NULL DEFAULT '',   -- 대상
  min_hours   NUMERIC(5,1),               -- 최소 교육시간 (사내 기준 확정 후 입력)
  legal_basis TEXT NOT NULL DEFAULT '',   -- 근거 (법령/사내규정)
  sort        INT NOT NULL DEFAULT 0,
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO training_types (name, timing, target_desc, sort)
SELECT * FROM (VALUES
  ('정기교육', '분기·반기 등 정기', '전 근로자', 10),
  ('채용 시 교육', '채용(입사) 시', '신규 채용자', 20),
  ('작업내용 변경 시 교육', '작업내용(부서·공정·작업) 변경 시', '작업내용 변경 근로자', 30),
  ('특별교육', '해당 유해·위험작업 최초 종사 전', '해당 작업 종사자', 40),
  ('MSDS 교육', '화학물질 취급작업 배치·신규 물질 도입·MSDS 변경 시', '해당 물질 취급 근로자', 50),
  ('관리감독자 교육', '연 1회 등', '관리감독자', 60),
  ('기타', '', '', 99)
) AS v(name, timing, target_desc, sort)
WHERE NOT EXISTS (SELECT 1 FROM training_types);
ALTER TABLE trainings ADD COLUMN IF NOT EXISTS type_id INT REFERENCES training_types(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS materials (
  id          SERIAL PRIMARY KEY,
  group_id    INT,                         -- 같은 자료의 버전 묶음 (최초 등록 id)
  type_id     INT REFERENCES training_types(id) ON DELETE SET NULL,
  topic       TEXT NOT NULL DEFAULT '',    -- 세부 주제 (물질명, 작업명, 공정 등)
  title       TEXT NOT NULL,
  version     TEXT NOT NULL DEFAULT '1',
  revised_at  DATE,
  author      TEXT NOT NULL DEFAULT '',
  reviewer    TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'approved',  -- draft / approved / retired
  next_review DATE,
  departments TEXT NOT NULL DEFAULT '',    -- 적용 부서·공정
  note        TEXT NOT NULL DEFAULT '',
  link_url    TEXT NOT NULL DEFAULT '',
  filename    TEXT,
  mime        TEXT,
  size        INT,
  data        BYTEA,
  created_by  INT REFERENCES admins(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mat_type ON materials(type_id, status);
CREATE INDEX IF NOT EXISTS idx_mat_group ON materials(group_id);

-- 교육 ↔ 자료 연결 (특정 버전을 참조 → 개정돼도 과거 교육엔 당시 버전 유지)
CREATE TABLE IF NOT EXISTS training_materials (
  training_id INT NOT NULL REFERENCES trainings(id) ON DELETE CASCADE,
  material_id INT NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  PRIMARY KEY (training_id, material_id)
);
CREATE INDEX IF NOT EXISTS idx_tm_material ON training_materials(material_id);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- v2.7: 파트별 자료 관리
CREATE TABLE IF NOT EXISTS parts (
  id         SERIAL PRIMARY KEY,
  name       TEXT UNIQUE NOT NULL,
  sort       INT NOT NULL DEFAULT 0,
  active     BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO parts (name, sort)
SELECT * FROM (VALUES
  ('조성파트', 10), ('PM21파트', 20), ('PM22파트', 30), ('PM23파트', 40), ('CM21파트', 50), ('CM22파트', 60),
  ('완정파트', 70), ('품관파트', 80), ('환경파트', 90), ('보전팀', 100), ('보전팀-기계파트', 110),
  ('보전팀-계전파트', 120), ('보전팀-롤연마파트', 130)
) AS v(name, sort)
WHERE NOT EXISTS (SELECT 1 FROM parts);
ALTER TABLE materials ADD COLUMN IF NOT EXISTS part_id INT REFERENCES parts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_mat_part ON materials(part_id, type_id);
ALTER TABLE training_types ADD COLUMN IF NOT EXISTS by_part BOOLEAN NOT NULL DEFAULT false;
UPDATE training_types SET by_part = true
 WHERE name IN ('MSDS 교육', '작업내용 변경 시 교육', '특별교육')
   AND NOT EXISTS (SELECT 1 FROM settings WHERE key = 'by_part_seeded');
UPDATE training_types SET name = '작업변경 시 교육'
 WHERE name = '작업내용 변경 시 교육' AND NOT EXISTS (SELECT 1 FROM training_types WHERE name = '작업변경 시 교육')
   AND NOT EXISTS (SELECT 1 FROM settings WHERE key = 'by_part_seeded');
UPDATE training_types SET sort = 25
 WHERE name = 'MSDS 교육' AND NOT EXISTS (SELECT 1 FROM settings WHERE key = 'by_part_seeded');
INSERT INTO settings (key, value) VALUES ('by_part_seeded', '1') ON CONFLICT (key) DO NOTHING;
`;

/** 스키마 버전: SCHEMA 를 바꾸면 반드시 올릴 것 */
const SCHEMA_VERSION = "2.7";

/** 스키마를 보장한 뒤 SQL 클라이언트를 반환 (프로세스당 1회, 버전이 같으면 조회 1번으로 끝) */
export async function db(): Promise<Sql> {
  const sql = client();
  if (!g.__schema) {
    g.__schema = (async () => {
      // 이미 최신이면 테이블 잠금이 필요한 ALTER 를 건너뜀 (동시 접속으로 서버가 여러 개 뜰 때 대기 방지)
      try {
        const [r] = await sql`SELECT value FROM settings WHERE key = 'schema_version'`;
        if (r?.value === SCHEMA_VERSION) return;
      } catch {
        /* 최초 설치: settings 테이블 없음 */
      }
      await sql.begin(async (tx) => {
        await tx`SELECT pg_advisory_xact_lock(872001)`;
        const [r] = await tx`SELECT to_regclass('settings') AS t`;
        if (r.t) {
          const [v] = await tx`SELECT value FROM settings WHERE key = 'schema_version'`;
          if (v?.value === SCHEMA_VERSION) return; // 다른 서버가 먼저 끝냄
        }
        await tx.unsafe(SCHEMA);
        await tx`INSERT INTO settings (key, value) VALUES ('schema_version', ${SCHEMA_VERSION})
                 ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
      });
    })()
      .catch((e) => {
        g.__schema = undefined;
        throw e;
      });
  }
  await g.__schema;
  return sql;
}

export type { Sql };
