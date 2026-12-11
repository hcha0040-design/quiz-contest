'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { parseKstInput } from '@/lib/time';
import { blockedOr } from '@/lib/rpc-error';
import { isUuid } from '@/lib/contest';

export type ActionState = { result: string } | null;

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
  if (error) return { result: blockedOr(error, '실패: 대회를 고치지 못했습니다') };
  revalidatePath(`/contests/${contestId}`);
  return { result: '저장: 대회를 고쳤습니다' };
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
  return {
    result:
      reverted > 0
        ? `저장: 자료를 저장했습니다. 근거가 자료에 없어진 승인 문항 ${reverted}개를 초안으로 되돌렸습니다`
        : '저장: 자료를 저장했습니다',
  };
}
