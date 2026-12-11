import { BAD_TIME } from './time';

// DB 함수 오류를 화면의 result 글로 바꿈 (R-70, DESIGN 4.3 「실패하면 막힘: 까닭」)
// DB 함수가 낸 「막힘: …」만 그대로 보이고, 그 밖의 오류(연결·형식 등)는 정해 둔 문구로 보임 〔2.6.6항 result〕
export function blockedOr(error: { message?: string } | null | undefined, fallback: string): string {
  const msg = error?.message ?? '';
  return msg.startsWith('막힘:') ? msg : fallback;
}

// 시각을 DB가 timestamptz로 바꾸지 못한 오류(22007 형식, 22008 범위)는 「실패」가 아니라 시각 형식 「막힘」으로 보임
// lib/time.ts가 연도 0000 등을 먼저 막지만, 거기서 놓친 값도 「막힘」으로 끝나게 함 (rules-checker ④ 지적 5)
export function timeBlockedOr(error: { message?: string; code?: string } | null | undefined, fallback: string): string {
  if (error?.code === '22007' || error?.code === '22008') return BAD_TIME;
  return blockedOr(error, fallback);
}
