// 한국 시각 읽기와 표시 (DESIGN 6.2, 6.3). 판정은 DB의 now()로 함 (CLAUDE.md 2장 2번)
// 여기의 함수는 입력 글을 ISO 문자열로 바꾸거나 화면에 보일 글을 만들 뿐, 「지금보다 뒤인가」 같은 판정을 하지 않음
const KST_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function kstParts(d: Date): Record<string, string> {
  return Object.fromEntries(KST_PARTS.formatToParts(d).map((x) => [x.type, x.value]));
}

// 예: 「2026-12-15 09:00 KST」 (R-11, D-Q25, TEST-PLAN C-01)
export function formatKst(iso: string): string {
  const p = kstParts(new Date(iso));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute} KST`;
}

// datetime-local 칸에 넣을 한국 시각 「YYYY-MM-DDTHH:mm」 (DESIGN 6.2 마지막 불릿: min·기본값). 표시용
export function toKstInputValue(d: Date): string {
  const p = kstParts(d);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export const BAD_TIME = '막힘: 시각 형식이 올바르지 않습니다';

export type ParsedTime = { ok: true; iso: string } | { ok: false; error: string };

// 한국 시각 입력 읽기 (R-14, DESIGN 6.2). Vercel 서버는 UTC라 오프셋 없는 글을 new Date()로 읽으면 9시간 어긋남
// - 2026-12-15T09:00            → 2026-12-15T09:00:00+09:00
// - 2026-12-15T09:00:00         → 2026-12-15T09:00:00+09:00
// - 2026-12-15T09:00:00+09:00   → 적힌 오프셋 그대로 (Z, ±HH:MM)
// - 그 밖                        → 「막힘: 시각 형식이 올바르지 않습니다」
// 달력에 없는 날짜(2월 30일 등)는 여기서도 막고, DB의 timestamptz 변환도 거부함
// 연도 0000은 Postgres가 받지 않아 「실패」가 되므로 여기서 「막힘」으로 막음 (rules-checker ④ 지적 5)
const RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?$/;

export function parseKstInput(text: string | null | undefined): ParsedTime {
  const m = RE.exec(String(text ?? '').trim());
  if (!m) return { ok: false, error: BAD_TIME };
  const [, y, mo, d, h, mi, s = '00', off] = m;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  if (year < 1 || month < 1 || month > 12 || Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) {
    return { ok: false, error: BAD_TIME };
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) return { ok: false, error: BAD_TIME };
  if (off && off !== 'Z') {
    const [oh, om] = off.slice(1).split(':').map(Number);
    if (oh > 14 || om > 59) return { ok: false, error: BAD_TIME };
  }
  return { ok: true, iso: `${y}-${mo}-${d}T${h}:${mi}:${s}${off ?? '+09:00'}` };
}
