'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { parseKstInput } from '@/lib/time';
import { blockedOr, timeBlockedOr } from '@/lib/rpc-error';
import { isUuid } from '@/lib/contest';
import { generateDrafts } from '@/lib/ai';

// refreshed: 이 동작이 revalidatePath를 불러, 다시 그린 대회 화면이 같은 응답에 뒤따라 옴.
// 화면(ResultArea)은 그 화면(새 카드 목록·승인 상태)이 반영된 뒤에 result를 보임 (E-14)
type Done = { result: string; ok?: boolean; refreshed?: boolean };
export type ActionState = Done | null;

// revalidatePath를 부른 뒤에 돌려주는 결과에만 씀 (E-14)
function refreshed(state: Done): Done {
  return { ...state, refreshed: true };
}

const NO_CONTEST = '막힘: 대회가 없습니다';

// 대회 수정: 대회 주인, 시작 전 (R-15, R-16, H-34). 주인·시각 검사는 DB 함수가 함
// contestId는 화면이 묶어 보낸 값이라 바꿔 보낼 수 있음. 그래도 DB가 auth.uid()로 주인을 확인하므로 남의 대회는 막힘
export async function updateContest(contestId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!isUuid(contestId)) return { result: NO_CONTEST };
  const starts = parseKstInput(String(formData.get('starts_at') ?? ''));
  const ends = parseKstInput(String(formData.get('ends_at') ?? ''));
  if (!starts.ok) return { result: starts.error };
  if (!ends.ok) return { result: ends.error };
  const supabase = await createClient();
  const { error } = await supabase.rpc('qz_update_contest', {
    p_contest_id: contestId,
    p_title: String(formData.get('title') ?? ''),
    p_starts_at: starts.iso,
    p_ends_at: ends.iso,
  });
  if (error) return { result: timeBlockedOr(error, '실패: 대회를 고치지 못했습니다') };
  revalidatePath(`/contests/${contestId}`);
  return refreshed({ result: '저장: 대회를 고쳤습니다' });
}

// 대회 삭제: 대회 주인, 시작 전 (R-16, D-Q18). 자료·문항은 DB가 함께 지움
export async function deleteContest(contestId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  if (!isUuid(contestId)) return { result: NO_CONTEST };
  const supabase = await createClient();
  const { error } = await supabase.rpc('qz_delete_contest', { p_contest_id: contestId });
  if (error) return { result: blockedOr(error, '실패: 대회를 지우지 못했습니다') };
  redirect('/');
}

// 자료 저장: 대회 주인, 시작 전, 20,000자 이하 (R-29, D-Q10) 〔2.5절 3번〕〔2.6.4항 source-save〕
// 근거가 새 자료에 없어진 승인 문항은 DB 함수가 초안으로 되돌리고 그 개수를 돌려줌
export async function saveSource(contestId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!isUuid(contestId)) return { result: NO_CONTEST };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('qz_save_source', {
    p_contest_id: contestId,
    p_text: String(formData.get('source_text') ?? ''),
  });
  if (error) return { result: blockedOr(error, '실패: 자료를 저장하지 못했습니다') };
  revalidatePath(`/contests/${contestId}`);
  const reverted = Number((data as { reverted?: number } | null)?.reverted ?? 0);
  return refreshed({
    result:
      reverted > 0
        ? `저장: 자료를 저장했습니다. 근거가 자료에 없어진 승인 문항 ${reverted}개를 초안으로 되돌렸습니다`
        : '저장: 자료를 저장했습니다',
  });
}

// AI 초안: 대회 주인, 시작 전 (R-23, R-23a, R-24, DESIGN 7.1) 〔2.5절 1번·2번〕〔2.6.4항 ai-draft〕
// 1. DB 함수 qz_begin_ai_draft가 로그인·주인·시작 전을 보고, 자료가 qz_norm_text 기준으로 비었으면 「막힘」(자료를 저장하지 않음),
//    같은 대회에 처리 중인 요청이 있으면 「막힘」. 통과하면 현재 source-text 칸의 자료를 저장함(D-Q23). 막히면 AI를 부르지 않음
//    (security-reviewer ⑥ 지적 1·2, 참고 1, E-10. 2026-12-11 사용자 결정)
// 2. lib/ai.ts가 기본 모델로 1번, 실패하면 대체 모델로 1번 부름. 마감은 이 함수가 시작한 때부터 55초
// 3. 검사를 통과한 문항을 origin 'ai'의 초안으로 넣음. 근거의 출처는 비워 둠(DQ-10). 승인 조건은 손으로 넣은 문항과 같음
// 4. 끝나면(성공·실패 모두) qz_end_ai_draft로 처리 중 표시를 지움. 함수가 끊겨 못 지워도 DB가 65초 뒤 새 요청을 받음
// 실패하면 「실패: …」와 손으로 넣는 칸 안내 (R-24). 저장한 자료는 남음
export async function aiDraft(contestId: string, sourceText: string): Promise<ActionState> {
  const startedAt = Date.now(); // AI 호출의 시간 제한 계산에만 씀. 판정에는 쓰지 않음
  if (!isUuid(contestId)) return { result: NO_CONTEST };
  const supabase = await createClient();
  const { error: beginError } = await supabase.rpc('qz_begin_ai_draft', { p_contest_id: contestId, p_text: String(sourceText ?? '') });
  if (beginError) return { result: blockedOr(beginError, '실패: 자료를 저장하지 못해 AI 초안을 만들지 않았습니다') };
  revalidatePath(`/contests/${contestId}`);
  try {
    // 위에서 revalidatePath를 불렀으므로 성공·실패 모두 다시 그린 화면이 뒤따라 옴 (E-14)
    return refreshed(await makeDrafts(supabase, contestId, String(sourceText), startedAt));
  } finally {
    const { error } = await supabase.rpc('qz_end_ai_draft', { p_contest_id: contestId });
    if (error) console.warn(`[ai] 처리 중 표시를 지우지 못함: ${error.message}`);
  }
}

async function makeDrafts(supabase: Awaited<ReturnType<typeof createClient>>, contestId: string, sourceText: string, startedAt: number): Promise<Done> {
  const outcome = await generateDrafts(sourceText, startedAt);
  if (!outcome.ok) return { result: aiFailText(outcome.reason) };

  let saved = 0;
  for (const q of outcome.questions) {
    const { error } = await supabase.rpc('qz_add_question', {
      p_contest_id: contestId,
      p_body: q.body,
      p_choices: q.choices,
      p_correct_choice: q.correct_choice,
      p_criterion: q.criterion,
      p_evidence: q.evidence,
      p_evidence_source: '',
      p_origin: 'ai',
    });
    if (error) {
      // 자료 저장 뒤 대회가 시작됐거나 DB가 문항을 받지 않은 경우. 까닭만 남기고 문항 글은 남기지 않음
      console.warn(`[ai] 초안 저장 실패: ${error.message}`);
      if (saved === 0 && error.message.startsWith('막힘:')) return { result: error.message };
      continue;
    }
    saved++;
  }
  revalidatePath(`/contests/${contestId}`);
  if (saved === 0) return { result: aiFailText('초안을 저장하지 못함') };
  return { result: `AI 초안 ${saved}개를 만들었습니다. 근거의 출처를 채운 뒤 승인하세요.`, ok: true };
}

function aiFailText(reason: string) {
  return `실패: AI 초안을 만들지 못했습니다(${reason}). 아래 문항 넣기 칸에 손으로 문항을 넣어 주세요.`;
}

// 문항 양식의 값을 DB 함수 인자로 옮김. 검사(본문·선택지 4개·정답 1~4)는 DB 함수가 함
function questionArgs(formData: FormData) {
  const correctText = String(formData.get('correct') ?? '').trim();
  // 숫자만 있어도 9자리를 넘으면 DB integer 범위를 넘어 「실패」가 되므로 0으로 보내, DB가 「막힘: 정답은 1~4…」로 막게 함
  // (security-reviewer ④ 지적 8). 숫자가 아니면 null을 보내 같은 「막힘」이 됨. 범위 판정은 DB 함수가 함
  const digits = /^\d+$/.test(correctText) ? correctText.replace(/^0+(?=\d)/, '') : null;
  const correct = digits === null ? null : digits.length <= 9 ? Number(digits) : 0;
  return {
    p_body: String(formData.get('body') ?? ''),
    p_choices: [1, 2, 3, 4].map((n) => String(formData.get(`choice_${n}`) ?? '')),
    p_correct_choice: correct,
    p_criterion: String(formData.get('criterion') ?? ''),
    p_evidence: String(formData.get('evidence') ?? ''),
    p_evidence_source: String(formData.get('evidence_source') ?? ''),
  };
}

// 문항 넣기: 저장하면 초안이 됨 (R-20, R-21) 〔2.2절 1번〕〔2.6.4항 question-save〕
// 승인 여부는 받지 않음. DB 함수가 approved = false로만 넣음 (H-15)
export async function addQuestion(contestId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!isUuid(contestId)) return { result: NO_CONTEST };
  const supabase = await createClient();
  const { error } = await supabase.rpc('qz_add_question', { p_contest_id: contestId, ...questionArgs(formData), p_origin: 'manual' });
  if (error) return { result: blockedOr(error, '실패: 문항을 저장하지 못했습니다') };
  revalidatePath(`/contests/${contestId}`);
  return refreshed({ result: '저장: 초안으로 저장했습니다. 아래 초안 카드에서 승인할 수 있습니다', ok: true });
}

// 초안 고치기: 대회 주인, 시작 전, 초안만 (R-27a, D-Q9)
export async function updateQuestion(contestId: string, questionId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!isUuid(contestId) || !isUuid(questionId)) return { result: '막힘: 문항이 없습니다' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('qz_update_question', { p_question_id: questionId, ...questionArgs(formData) });
  if (error) return { result: blockedOr(error, '실패: 문항을 고치지 못했습니다') };
  revalidatePath(`/contests/${contestId}`);
  return refreshed({ result: '저장: 초안을 고쳤습니다', ok: true });
}

// 초안 지우기: 대회 주인, 시작 전, 초안만 (R-27b, D-Q27)
export async function deleteQuestion(contestId: string, questionId: string): Promise<ActionState> {
  if (!isUuid(contestId) || !isUuid(questionId)) return { result: '막힘: 문항이 없습니다' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('qz_delete_question', { p_question_id: questionId });
  if (error) return { result: blockedOr(error, '실패: 문항을 지우지 못했습니다') };
  revalidatePath(`/contests/${contestId}`);
  return refreshed({ result: '저장: 초안을 지웠습니다', ok: true });
}

// 승인: 대회 주인, 시작 전, 초안, 승인 조건 4가지(최상급→판단 기준, 근거가 자료에 그대로, 근거의 출처, 선택지 4개 서로 다름)와
// 20개 상한을 DB 함수가 검사함 (R-25a~d, R-31a, H-16) 〔2.5절 3번〕〔2.6.5항〕
export async function approveQuestion(contestId: string, questionId: string): Promise<ActionState> {
  if (!isUuid(contestId) || !isUuid(questionId)) return { result: '막힘: 문항이 없습니다' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('qz_approve_question', { p_question_id: questionId });
  if (error) return { result: blockedOr(error, '실패: 승인하지 못했습니다') };
  revalidatePath(`/contests/${contestId}`);
  return refreshed({ result: '저장: 승인했습니다', ok: true });
}

// 승인 취소: 대회 주인, 시작 전, 승인 문항 (R-27, R-27a, D-Q9)
export async function unapproveQuestion(contestId: string, questionId: string): Promise<ActionState> {
  if (!isUuid(contestId) || !isUuid(questionId)) return { result: '막힘: 문항이 없습니다' };
  const supabase = await createClient();
  const { error } = await supabase.rpc('qz_unapprove_question', { p_question_id: questionId });
  if (error) return { result: blockedOr(error, '실패: 승인을 취소하지 못했습니다') };
  revalidatePath(`/contests/${contestId}`);
  return refreshed({ result: '저장: 승인을 취소했습니다. 초안으로 돌아갔습니다', ok: true });
}

// 응시 시작: 응시자, 진행 중, 승인 문항 5~20개, 이 대회 응시 없음 (R-31, R-32, R-07, H-07, H-17) 〔2.2절 3번·4번〕
// 검사와 문항·선택지 섞기는 DB 함수 qz_start_attempt가 함. 화면이 단추를 숨긴 것은 안내일 뿐임
export async function startAttempt(contestId: string): Promise<ActionState> {
  if (!isUuid(contestId)) return { result: NO_CONTEST };
  const supabase = await createClient();
  const { error } = await supabase.rpc('qz_start_attempt', { p_contest_id: contestId });
  if (error) return { result: blockedOr(error, '실패: 응시를 시작하지 못했습니다') };
  redirect(`/contests/${contestId}/attempt`);
}
