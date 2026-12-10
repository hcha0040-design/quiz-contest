// 한국 시각 표시 (DESIGN 1장 lib/time.ts). 표시에만 씀. 판정은 DB의 now()로 함 (CLAUDE.md 2장 2번)
const KST_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// 예: 「2026-12-15 09:00 KST」 (TEST-PLAN C-01)
export function formatKst(iso: string): string {
  const p = Object.fromEntries(KST_PARTS.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} KST`;
}
