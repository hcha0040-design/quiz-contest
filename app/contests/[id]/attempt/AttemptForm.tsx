'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { recordLeave, saveResponse, submitAttempt } from './actions';

export type AttemptQuestion = {
  question_id: string;
  position: number;
  body: string;
  choices: { no: number; text: string }[]; // 배열 순서 = 화면 순서, no = 섞기 전 번호 (R-39)
  my_choice: number | null;
};

type Props = {
  contestId: string;
  attemptId: string;
  questions: AttemptQuestion[];
  deadline: string;
  serverNow: string;
  leaveCount: number;
  submitted: boolean;
};

function remainText(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, '0')}초`;
}

// 응시 화면의 문항·선택지·제출 (DESIGN 2.2)
// - 문항 전체를 한 화면에, 저장된 섞인 순서대로 (R-33, R-39) 〔2.6.6항 attempt-question, answer-choice〕
// - 고를 때마다 서버에 저장 (R-33a). 5분이 지나도 제출 전이면 고르고 낼 수 있음 (R-37b)
// - 남은 시간은 서버 시각에서 시작해 브라우저는 표시만 줄임. 0이 되어도 자동 제출하지 않음 (R-37a)
// - submit-answers는 확인 창 없이 바로 제출, 화면의 답 전체를 보냄 (R-44)
export default function AttemptForm({ contestId, attemptId, questions, deadline, serverNow, leaveCount, submitted }: Props) {
  const [answers, setAnswers] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const q of questions) if (q.my_choice) init[q.question_id] = q.my_choice;
    return init;
  });
  const [result, setResult] = useState<string | null>(submitted ? '막힘: 이미 제출했습니다' : null);
  const [done, setDone] = useState(submitted);
  const doneRef = useRef(submitted);
  // 답 저장과 제출을 따로 둠: 저장 중이어도 제출 단추를 막지 않음 (R-44)
  const [, startSave] = useTransition();
  const [submitting, startSubmit] = useTransition();

  // 서버 시각과 브라우저 시각의 차이를 처음 한 번 구해, 남은 시간을 서버 시각 기준으로 셈 (H-05: 표시에만 씀)
  const [remainMs, setRemainMs] = useState(() => new Date(deadline).getTime() - new Date(serverNow).getTime());
  useEffect(() => {
    const offset = new Date(serverNow).getTime() - Date.now();
    const tick = () => setRemainMs(new Date(deadline).getTime() - (Date.now() + offset));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [deadline, serverNow]);

  // 이탈 세기 (DESIGN 2.3, R-40, R-40a, DQ-6, DQ-14)
  // - 다른 탭(visibilitychange → hidden)이나 다른 창(blur) 가운데 먼저 온 것에서 1번만 셈. visible·focus로 돌아올 때까지 더 세지 않음
  // - 새로 고침·탭 닫기·다른 주소 이동은 세지 않음: beforeunload·pagehide가 오면 「떠나는 중」을 켜고,
  //   hidden·blur는 약 300ms 기다린 뒤 떠나는 중이 아닐 때만 보냄(페이지가 닫히면 타이머가 돌지 않음)
  // - 제출한 뒤에는 세지 않음(DB도 제출 뒤 요청을 거부). 화면의 횟수는 DB가 돌려준 값
  const [leaves, setLeaves] = useState(leaveCount);
  useEffect(() => {
    if (submitted) return;
    let away = false;
    let unloading = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let unloadTimer: ReturnType<typeof setTimeout> | null = null;
    // beforeunload는 이동을 시작했다는 뜻일 뿐, 이동이 취소되면(내려받기 링크, 204 응답, Esc) 페이지가 그대로 남음
    // 그래서 잠시(1초)만 「떠나는 중」으로 두고 되돌림. 실제로 떠나면 페이지가 없어져 이 타이머는 돌지 않음
    // (security-reviewer ⑤ 지적 1: 고치기 전에는 한 번 켜지면 다시 꺼지지 않아 그 뒤 이탈을 세지 않았음)
    const markLeaving = () => {
      unloading = true;
      if (unloadTimer) clearTimeout(unloadTimer);
      unloadTimer = setTimeout(() => {
        unloadTimer = null;
        unloading = false;
      }, 1000);
    };
    // pagehide는 페이지를 정말 떠날 때 옴. 뒤로 가기 캐시에서 되살아나면(pageshow) 다시 셈
    const markUnloading = () => {
      if (unloadTimer) clearTimeout(unloadTimer);
      unloadTimer = null;
      unloading = true;
    };
    const onPageShow = () => {
      unloading = false;
    };
    const goAway = () => {
      if (away || unloading || doneRef.current || timer) return;
      timer = setTimeout(() => {
        timer = null;
        if (away || unloading || doneRef.current) return;
        // 300ms 안에 돌아왔어도 1번으로 셈. 이미 돌아와 있으면 다음 이탈을 다시 셀 수 있게 둠
        away = !(document.visibilityState === 'visible' && document.hasFocus());
        recordLeave(attemptId).then((r) => {
          if (r.count !== null) setLeaves(r.count);
        });
      }, 300);
    };
    const comeBack = () => {
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        away = false;
      }
    };
    const onVisibility = () => (document.visibilityState === 'hidden' ? goAway() : comeBack());
    window.addEventListener('beforeunload', markLeaving);
    window.addEventListener('pagehide', markUnloading);
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', goAway);
    window.addEventListener('focus', comeBack);
    return () => {
      if (timer) clearTimeout(timer);
      if (unloadTimer) clearTimeout(unloadTimer);
      window.removeEventListener('beforeunload', markLeaving);
      window.removeEventListener('pagehide', markUnloading);
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', goAway);
      window.removeEventListener('focus', comeBack);
    };
  }, [attemptId, submitted]);

  const unanswered = questions.filter((q) => !answers[q.question_id]).length;

  function choose(questionId: string, no: number) {
    if (done) return;
    setAnswers((prev) => ({ ...prev, [questionId]: no }));
    setResult(null);
    startSave(async () => {
      const r = await saveResponse(attemptId, questionId, no);
      // 제출 결과를 저장 실패 글로 덮지 않음
      if (!r.ok && !doneRef.current) setResult(r.result);
    });
  }

  function submit() {
    if (done || submitting) return;
    setResult(null); // 누른 그때 이전 결과를 지움 (E-06)
    const list = questions.map((q) => ({ question_id: q.question_id, choice: answers[q.question_id] ?? null }));
    startSubmit(async () => {
      const r = await submitAttempt(contestId, attemptId, list);
      if (r.ok) doneRef.current = true;
      setResult(r.result);
      if (r.ok) setDone(true);
    });
  }

  return (
    <>
      <div>
        {result ? (
          <p data-testid="result" role="status" className="result-bar static">
            {result}
          </p>
        ) : null}
        {done ? (
          <p>
            <Link href={`/contests/${contestId}`}>대회 화면으로 가기</Link>
          </p>
        ) : null}
      </div>

      {!done ? (
        <section className="box attempt-status">
          <p>
            {remainMs > 0
              ? `남은 시간: ${remainText(remainMs)}`
              : '제한 시간이 지났습니다. 지금 내면 지각(0점)으로 처리됩니다.'}
          </p>
          <p>답하지 않은 문항 {unanswered}개</p>
          <p>
            응시 화면을 {leaves}번 벗어났습니다. 이 횟수는 출제자에게 보입니다. 다른 탭이나 다른 창으로 옮기면 1번으로 세고,
            주소창을 누르는 것도 벗어난 것으로 셉니다. 새로 고침은 세지 않습니다.
          </p>
        </section>
      ) : null}

      {questions.map((q) => (
        <section key={q.question_id} data-testid="attempt-question" className="box">
          <p className="question-body">
            {q.position}. {q.body}
          </p>
          {q.choices.map((ch) => (
            <label key={ch.no} data-testid="answer-choice" className="choice">
              <input
                type="radio"
                name={`q-${q.question_id}`}
                value={ch.no}
                checked={answers[q.question_id] === ch.no}
                disabled={done}
                onChange={() => choose(q.question_id, ch.no)}
              />{' '}
              {ch.text}
            </label>
          ))}
        </section>
      ))}

      {!done ? (
        <button type="button" data-testid="submit-answers" disabled={submitting} onClick={submit}>
          답안 제출
        </button>
      ) : null}
    </>
  );
}
