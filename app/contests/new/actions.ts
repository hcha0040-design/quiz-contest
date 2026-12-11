'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { parseKstInput } from '@/lib/time';
import { timeBlockedOr } from '@/lib/rpc-error';

export type ContestFormState = { result: string } | null;

// 대회 개최 (R-10, R-12, R-13, R-14) 〔2.2절 1번·3번〕〔2.6.3항〕〔2.6.10항〕
// - 시각 칸은 한국 시각으로 읽음(lib/time.ts). 형식만 여기서 보고, 「지금 이후」「6분~24시간」「출제자만」은 DB 함수가 판정함
export async function createContest(_prev: ContestFormState, formData: FormData): Promise<ContestFormState> {
  const title = String(formData.get('title') ?? '');
  const starts = parseKstInput(String(formData.get('starts_at') ?? ''));
  const ends = parseKstInput(String(formData.get('ends_at') ?? ''));
  if (!starts.ok) return { result: starts.error };
  if (!ends.ok) return { result: ends.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('qz_create_contest', {
    p_title: title,
    p_starts_at: starts.iso,
    p_ends_at: ends.iso,
  });
  if (error || typeof data !== 'string') {
    return { result: timeBlockedOr(error, '실패: 대회를 저장하지 못했습니다') };
  }
  redirect(`/contests/${data}`);
}
