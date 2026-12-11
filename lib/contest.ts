// 대회 화면에서 같이 쓰는 형식과 글 (DESIGN 2장, 4.3 qz_get_contest)
export type ContestStatus = 'upcoming' | 'ongoing' | 'ended';

// 상태는 DB의 now()로 계산한 값을 그대로 보임 (CLAUDE.md 2장 2번)
export const STATUS_LABEL: Record<ContestStatus, string> = {
  upcoming: '시작 전',
  ongoing: '진행 중',
  ended: '끝남',
};

export type ContestDetail = {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: ContestStatus;
  server_now: string;
  reveal_at: string;
  startable: boolean;
  is_owner: boolean;
  approved_count: number | null;
  my_attempt: { id: string; started_at: string; submitted_at: string | null; is_late: boolean | null } | null;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 주소의 대회 id 모양만 봄. 있는지·누구 것인지는 DB가 판단함
export function isUuid(v: string): boolean {
  return UUID_RE.test(v);
}

// 대회 주인에게만 보이는 문항 행 (RLS: qz_questions_select_owner) (DESIGN 2.1, 4.2)
export type QuestionRow = {
  id: string;
  body: string;
  choices: string[];
  correct_choice: number;
  criterion: string;
  evidence: string;
  evidence_source: string;
  origin: 'manual' | 'ai';
  approved: boolean;
  created_at: string;
};

export const QUESTION_COLUMNS = 'id, body, choices, correct_choice, criterion, evidence, evidence_source, origin, approved, created_at';
