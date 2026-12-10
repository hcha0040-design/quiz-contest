-- ① 응시·제출·순위표 함수 (DESIGN 4.3, 4.4)
-- 모두 security definer + search_path = '' (H-29). 실패하면 「막힘: 까닭」 〔2.4절〕
-- 시각은 모두 DB의 now() (H-05). 시각·점수·정오·횟수는 인자로 받지 않음

-- 응시 시작: 응시자만, 진행 중, 승인 5~20개, 한 번만. 문항·선택지 순서를 섞어 저장 〔2.2절 3번·4번·7번〕
create or replace function public.qz_start_attempt(p_contest_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_c public.qz_contests;
  v_count integer;
  v_id uuid;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select role into v_role from public.qz_profiles where user_id = v_uid;
  -- 출제자는 어느 대회에도 응시할 수 없음 (R-07, D-Q2, H-17)
  if v_role is distinct from 'player' then
    raise exception '막힘: 응시자만 응시할 수 있습니다';
  end if;
  -- 승인·승인 취소(대회 행 for update)와 겹치지 않게 함
  select * into v_c from public.qz_contests where id = p_contest_id for share;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if not (v_c.starts_at <= now() and now() < v_c.ends_at) then
    raise exception '막힘: 진행 중인 대회가 아닙니다';
  end if;
  select count(*) into v_count from public.qz_questions where contest_id = p_contest_id and approved;
  if v_count not between 5 and 20 then
    raise exception '막힘: 승인 문항이 5~20개인 대회만 응시할 수 있습니다';
  end if;
  if exists (select 1 from public.qz_attempts where contest_id = p_contest_id and player_id = v_uid) then
    raise exception '막힘: 이미 응시한 대회입니다';
  end if;
  begin
    insert into public.qz_attempts (contest_id, player_id, started_at)
    values (p_contest_id, v_uid, now())
    returning id into v_id;
  exception
    -- 같은 요청을 동시에 보낸 경우 UNIQUE가 막음 (H-07)
    when unique_violation then
      raise exception '막힘: 이미 응시한 대회입니다';
  end;
  -- 문항 순서와 문항마다 선택지 순서를 섞음 (R-39). 선택지 순서는 문항마다 따로 섞도록 q.id를 참조함
  insert into public.qz_attempt_items (attempt_id, question_id, position, choice_order)
  select v_id,
         q.id,
         row_number() over (order by random())::smallint,
         (select array_agg(x order by random())
            from unnest(array[1, 2, 3, 4]::smallint[]) as x
           where q.id is not null)
    from public.qz_questions q
   where q.contest_id = p_contest_id and q.approved;
  return v_id;
end;
$$;

-- 응시 화면: 본인만. 섞인 순서의 본문·선택지·내 답. 정답·판단 기준·근거는 돌려주지 않음 (H-01, H-33)
create or replace function public.qz_get_attempt_questions(p_attempt_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_a public.qz_attempts;
  v_c public.qz_contests;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_a from public.qz_attempts where id = p_attempt_id;
  if not found or v_a.player_id is distinct from v_uid then
    raise exception '막힘: 본인의 응시가 아닙니다';
  end if;
  select * into v_c from public.qz_contests where id = v_a.contest_id;
  return jsonb_build_object(
    'attempt_id', v_a.id,
    'contest_id', v_a.contest_id,
    'contest_title', v_c.title,
    'started_at', v_a.started_at,
    'deadline', v_a.started_at + interval '5 minutes',
    'submitted_at', v_a.submitted_at,
    'is_late', v_a.is_late,
    'leave_count', v_a.leave_count,
    'server_now', now(),
    'questions', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'question_id', q.id,
                 'position', i.position,
                 'body', q.body,
                 -- no = 섞기 전 번호(서버로 보낼 값), text = 선택지 글. 배열 순서가 화면 순서
                 'choices', (select jsonb_agg(jsonb_build_object('no', o.no, 'text', q.choices[o.no]) order by o.ord)
                               from unnest(i.choice_order) with ordinality as o (no, ord)),
                 'my_choice', r.choice)
               order by i.position)
        from public.qz_attempt_items i
        join public.qz_questions q on q.id = i.question_id
        left join public.qz_responses r on r.attempt_id = i.attempt_id and r.question_id = i.question_id
       where i.attempt_id = v_a.id), '[]'::jsonb)
  );
end;
$$;

-- 답 저장(고를 때마다): 본인, 제출 전, 그 응시의 문항, 1~4. 5분이 지나도 제출 전이면 동작
-- 〔2.2절 5번 「제한 시간이 지난 뒤 응시 화면에」 불릿 · 12-04 더함〕 (R-33a, R-37b)
create or replace function public.qz_save_response(p_attempt_id uuid, p_question_id uuid, p_choice integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_a public.qz_attempts;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  -- 제출과 겹치지 않게 응시 행을 잠금
  select * into v_a from public.qz_attempts where id = p_attempt_id for update;
  if not found or v_a.player_id is distinct from v_uid then
    raise exception '막힘: 본인의 응시가 아닙니다';
  end if;
  if v_a.submitted_at is not null then
    raise exception '막힘: 이미 제출한 응시입니다';
  end if;
  if p_choice is null or p_choice not between 1 and 4 then
    raise exception '막힘: 선택지 번호는 1~4여야 합니다';
  end if;
  if not exists (select 1 from public.qz_attempt_items
                  where attempt_id = p_attempt_id and question_id = p_question_id) then
    raise exception '막힘: 이 응시의 문항이 아닙니다';
  end if;
  insert into public.qz_responses (attempt_id, question_id, choice, updated_at)
  values (p_attempt_id, p_question_id, p_choice::smallint, now())
  on conflict (attempt_id, question_id) do update set choice = excluded.choice, updated_at = excluded.updated_at;
end;
$$;

-- 제출: 본인, 제출 전(행 잠금으로 1번만). 답 전체를 저장하고 DB가 지각·점수를 계산
-- 지각 = now() - started_at > 5분(정확히 5분은 제한 안), 지각이면 0점. 종료 시각은 보지 않음 (R-36~R-38, R-50)
-- p_answers 형식: [{"question_id": "...", "choice": 1}, ...]. choice가 null이면 미응답
create or replace function public.qz_submit_attempt(p_attempt_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_a public.qz_attempts;
  v_item jsonb;
  v_qid uuid;
  v_choice integer;
  v_late boolean;
  v_score integer;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  -- 동시에 두 번 제출해도 1번만 처리됨 (H-11)
  select * into v_a from public.qz_attempts where id = p_attempt_id for update;
  if not found or v_a.player_id is distinct from v_uid then
    raise exception '막힘: 본인의 응시가 아닙니다';
  end if;
  if v_a.submitted_at is not null then
    raise exception '막힘: 이미 제출한 응시입니다';
  end if;
  if p_answers is not null and jsonb_typeof(p_answers) <> 'array' then
    raise exception '막힘: 답 목록 형식이 올바르지 않습니다';
  end if;
  for v_item in select value from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception '막힘: 답 목록 형식이 올바르지 않습니다';
    end if;
    begin
      v_qid := (v_item ->> 'question_id')::uuid;
      v_choice := (v_item ->> 'choice')::integer;
    exception
      when invalid_text_representation or numeric_value_out_of_range then
        raise exception '막힘: 답 목록 형식이 올바르지 않습니다';
    end;
    if v_choice is null then
      continue;  -- 미응답 (R-44)
    end if;
    if v_qid is null or not exists (select 1 from public.qz_attempt_items
                                     where attempt_id = p_attempt_id and question_id = v_qid) then
      raise exception '막힘: 이 응시의 문항이 아닙니다';
    end if;
    if v_choice not between 1 and 4 then
      raise exception '막힘: 선택지 번호는 1~4여야 합니다';
    end if;
    insert into public.qz_responses (attempt_id, question_id, choice, updated_at)
    values (p_attempt_id, v_qid, v_choice::smallint, now())
    on conflict (attempt_id, question_id) do update set choice = excluded.choice, updated_at = excluded.updated_at;
  end loop;

  v_late := now() - v_a.started_at > interval '5 minutes';
  if v_late then
    v_score := 0;
  else
    select count(*) into v_score
      from public.qz_responses r
      join public.qz_questions q on q.id = r.question_id
     where r.attempt_id = p_attempt_id and r.choice = q.correct_choice;
  end if;
  update public.qz_attempts
     set submitted_at = now(), is_late = v_late, score = v_score::smallint
   where id = p_attempt_id;
  return jsonb_build_object('submitted_at', now(), 'is_late', v_late, 'score', v_score);
end;
$$;

-- 이탈 기록: 본인, 제출 전. 숫자는 받지 않고 +1만 (R-40, R-40a, H-12)
create or replace function public.qz_record_leave(p_attempt_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_a public.qz_attempts;
  v_count integer;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_a from public.qz_attempts where id = p_attempt_id for update;
  if not found or v_a.player_id is distinct from v_uid then
    raise exception '막힘: 본인의 응시가 아닙니다';
  end if;
  if v_a.submitted_at is not null then
    raise exception '막힘: 이미 제출한 응시입니다';
  end if;
  update public.qz_attempts set leave_count = leave_count + 1
   where id = p_attempt_id
   returning leave_count into v_count;
  return v_count;
end;
$$;

-- 내 답안: 본인, 제출 뒤. 정답은 now() >= ends_at + 5분일 때만 (R-60~R-65, H-21) 〔2.3절 1번·2번〕
create or replace function public.qz_get_my_answers(p_contest_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_a public.qz_attempts;
  v_c public.qz_contests;
  v_reveal boolean;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select * into v_a from public.qz_attempts where contest_id = p_contest_id and player_id = v_uid;
  if not found then
    raise exception '막힘: 이 대회에 응시한 기록이 없습니다';
  end if;
  if v_a.submitted_at is null then
    raise exception '막힘: 제출한 뒤에 볼 수 있습니다';
  end if;
  select * into v_c from public.qz_contests where id = p_contest_id;
  v_reveal := now() >= v_c.ends_at + interval '5 minutes';
  return jsonb_build_object(
    'contest_id', p_contest_id,
    'score', v_a.score,
    'is_late', v_a.is_late,
    'started_at', v_a.started_at,
    'submitted_at', v_a.submitted_at,
    'elapsed', floor(extract(epoch from (v_a.submitted_at - v_a.started_at)))::bigint,
    'revealed', v_reveal,
    'reveal_at', v_c.ends_at + interval '5 minutes',
    'answers', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'question_id', q.id,
                 'position', i.position,
                 'body', q.body,
                 'choices', (select jsonb_agg(jsonb_build_object('no', o.no, 'text', q.choices[o.no]) order by o.ord)
                               from unnest(i.choice_order) with ordinality as o (no, ord)),
                 'my_choice', r.choice)
               -- 공개 전에는 correct_choice 키 자체를 넣지 않음
               || case when v_reveal then jsonb_build_object('correct_choice', q.correct_choice) else '{}'::jsonb end
               order by i.position)
        from public.qz_attempt_items i
        join public.qz_questions q on q.id = i.question_id
        left join public.qz_responses r on r.attempt_id = i.attempt_id and r.question_id = i.question_id
       where i.attempt_id = v_a.id), '[]'::jsonb)
  );
end;
$$;

-- 응시 목록: 대회 주인만. 문항별 답은 돌려주지 않음 (R-42, H-22) 〔2.2절 8번〕
-- status: submitted(제출), late(지각 제출), in_progress(5분 안, 제출 전), overdue(5분 지남, 제출 전)
create or replace function public.qz_get_attempt_list(p_contest_id uuid)
returns table (
  display_name text, started_at timestamptz, submitted_at timestamptz, status text,
  score smallint, elapsed bigint, leave_count integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요합니다';
  end if;
  select c.setter_id into v_owner from public.qz_contests c where c.id = p_contest_id;
  if not found then
    raise exception '막힘: 대회가 없습니다';
  end if;
  if v_owner is distinct from v_uid then
    raise exception '막힘: 대회 주인만 볼 수 있습니다';
  end if;
  return query
    select p.display_name,
           a.started_at,
           a.submitted_at,
           case when a.submitted_at is not null and a.is_late then 'late'
                when a.submitted_at is not null then 'submitted'
                when now() - a.started_at > interval '5 minutes' then 'overdue'
                else 'in_progress' end,
           a.score,
           floor(extract(epoch from (a.submitted_at - a.started_at)))::bigint,
           a.leave_count
      from public.qz_attempts a
      join public.qz_profiles p on p.user_id = a.player_id
     where a.contest_id = p_contest_id
     order by a.started_at;
end;
$$;

-- 순위표: 누구나. rank·display_name·score·elapsed 4개만. 지각·미제출 제외 (R-51~R-58, H-19, H-20) 〔2.3절 4번〕
create or replace function public.qz_get_leaderboard(p_contest_id uuid)
returns table (rank bigint, display_name text, score integer, elapsed bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select t.rnk, t.display_name, t.score, t.elapsed
    from (
      select rank() over (order by a.score desc,
                                   floor(extract(epoch from (a.submitted_at - a.started_at))) asc) as rnk,
             p.display_name,
             a.score::integer as score,
             floor(extract(epoch from (a.submitted_at - a.started_at)))::bigint as elapsed
        from public.qz_attempts a
        join public.qz_profiles p on p.user_id = a.player_id
       where a.contest_id = p_contest_id
         and a.submitted_at is not null
         and a.is_late = false
    ) t
   order by t.rnk, t.elapsed, t.display_name;
$$;

-- 주인과 실행 권한 (DESIGN 4.3, 4.5의 4번)
alter function public.qz_start_attempt(uuid) owner to postgres;
alter function public.qz_get_attempt_questions(uuid) owner to postgres;
alter function public.qz_save_response(uuid, uuid, integer) owner to postgres;
alter function public.qz_submit_attempt(uuid, jsonb) owner to postgres;
alter function public.qz_record_leave(uuid) owner to postgres;
alter function public.qz_get_my_answers(uuid) owner to postgres;
alter function public.qz_get_attempt_list(uuid) owner to postgres;
alter function public.qz_get_leaderboard(uuid) owner to postgres;

revoke all on function
  public.qz_start_attempt(uuid),
  public.qz_get_attempt_questions(uuid),
  public.qz_save_response(uuid, uuid, integer),
  public.qz_submit_attempt(uuid, jsonb),
  public.qz_record_leave(uuid),
  public.qz_get_my_answers(uuid),
  public.qz_get_attempt_list(uuid),
  public.qz_get_leaderboard(uuid)
  from public, anon, authenticated;

-- 외부인도: 순위표 (R-57, R-58)
grant execute on function public.qz_get_leaderboard(uuid) to anon, authenticated;
-- 로그인 사용자만
grant execute on function
  public.qz_start_attempt(uuid),
  public.qz_get_attempt_questions(uuid),
  public.qz_save_response(uuid, uuid, integer),
  public.qz_submit_attempt(uuid, jsonb),
  public.qz_record_leave(uuid),
  public.qz_get_my_answers(uuid),
  public.qz_get_attempt_list(uuid)
  to authenticated;
