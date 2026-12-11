// DB 함수 오류를 화면의 result 글로 바꿈 (R-70, DESIGN 4.3 「실패하면 막힘: 까닭」)
// DB 함수가 낸 「막힘: …」만 그대로 보이고, 그 밖의 오류(연결·형식 등)는 정해 둔 문구로 보임 〔2.6.6항 result〕
export function blockedOr(error: { message?: string } | null | undefined, fallback: string): string {
  const msg = error?.message ?? '';
  return msg.startsWith('막힘:') ? msg : fallback;
}
