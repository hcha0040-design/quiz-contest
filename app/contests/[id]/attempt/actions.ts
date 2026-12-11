'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { blockedOr } from '@/lib/rpc-error';
import { isUuid } from '@/lib/contest';

export type AttemptState = { result: string | null; ok: boolean };

const NO_ATTEMPT = '막힘: 본인의 응시가 아닙니다';

// 선택지 번호 모양만 봄. 1~4인지, 그 응시의 문항인지, 본인인지, 제출 전인지는 DB 함수가 다시 검사함
function choiceOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 4 ? v : null;
}

// 답 저장: 고를 때마다 (R-33a). 5분이 지나도 제출 전이면 저장됨 (R-37b) 〔2.2절 5번 「제한 시간이 지난 뒤 응시 화면에」 불릿〕
export async function saveResponse(attemptId: string, questionId: string, choice: number): Promise<AttemptState> {
  if (!isUuid(attemptId) || !isUuid(questionId)) return { result: NO_ATTEMPT, ok: false };
  const c = choiceOrNull(choice);
  if (c === null) return { result: '막힘: 선택지 번호는 1~4여야 합니다', ok: false };
  const supabase = await createClient();
  const { error } = await supabase.rpc('qz_save_response', { p_attempt_id: attemptId, p_question_id: questionId, p_choice: c });
  if (error) return { result: blockedOr(error, '실패: 답을 저장하지 못했습니다'), ok: false };
  return { result: null, ok: true };
}

// 제출: 화면의 답 전체를 함께 보냄 (R-33a, R-44). 점수·지각은 DB가 now()와 started_at으로 정함 (R-36, R-37)
// 결과 글: 제한 시간 안이면 「제출」, 지각이면 「지각」 〔2.6.6항 result〕 (R-43). 문항별 정오는 보이지 않음 (R-63)
export async function submitAttempt(
  contestId: string,
  attemptId: string,
  answers: { question_id: string; choice: number | null }[],
): Promise<AttemptState> {
  if (!isUuid(attemptId)) return { result: NO_ATTEMPT, ok: false };
  const list = (Array.isArray(answers) ? answers : [])
    .filter((a) => a && typeof a.question_id === 'string' && isUuid(a.question_id))
    .map((a) => ({ question_id: a.question_id, choice: choiceOrNull(a.choice) }));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('qz_submit_attempt', { p_attempt_id: attemptId, p_answers: list });
  if (error) return { result: blockedOr(error, '실패: 답안을 내지 못했습니다'), ok: false };
  if (isUuid(contestId)) revalidatePath(`/contests/${contestId}`);
  const r = data as { is_late: boolean; score: number };
  return {
    result: r.is_late ? '지각: 제한 시간이 지나 0점으로 처리했습니다' : `제출: 점수 ${r.score}점`,
    ok: true,
  };
}

// 이탈 기록 (R-40, R-40a, DESIGN 2.3). 브라우저는 「벗어났다」만 알리고, 횟수는 DB가 1 더한 값을 돌려줌 (R-41)
// 본인·제출 전 검사는 qz_record_leave가 함 (H-12)
export async function recordLeave(attemptId: string): Promise<{ count: number | null }> {
  if (!isUuid(attemptId)) return { count: null };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('qz_record_leave', { p_attempt_id: attemptId });
  if (error || typeof data !== 'number') return { count: null };
  return { count: data };
}
