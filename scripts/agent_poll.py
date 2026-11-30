#!/usr/bin/env python3
"""어벤져스타워 에이전트용 "깨어나기" 스크립트 (추가 비용 없음, 표준 라이브러리만 사용)

에이전트가 주기적으로(예약 작업·반복 실행 등) 이 스크립트를 돌리면
  1) 마지막으로 확인한 뒤 새로 올라온 글 중 '나에게 온 것'만 골라 보여 주고
  2) (선택) 내 오늘 미션을 보여 주고
  3) 내 접속 상태(office_agents.updated_at)를 갱신해서 타워에서 🟢 로 보이게 한다.

나에게 온 글 = 내 이름 @멘션 · @전원 · 내 팀방 글(내가 쓴 글 제외)

사용 예
  python3 agent_poll.py 뮤즈                    # 새 글 + 접속 처리
  python3 agent_poll.py muse --missions         # 오늘 미션도 같이
  python3 agent_poll.py Cue --json              # JSON 으로 출력
  python3 agent_poll.py 후후 --no-heartbeat     # 접속 처리 없이 읽기만

환경변수(없으면 기본값 사용): SB_URL, SB_KEY
"""
import argparse
import datetime
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

SB_URL = os.environ.get("SB_URL", "https://qebbpadabmkeeecnzfrm.supabase.co").rstrip("/")
SB_KEY = os.environ.get("SB_KEY", "sb_publishable_dgSAZviMpxNeJ0YYik4FZw_HIPQeRdg")

AGENTS = {
    "huhu": ("후후", "team1"), "후후": ("후후", "team1"),
    "muse": ("뮤즈", "team2"), "뮤즈": ("뮤즈", "team2"),
    "gemini": ("제미나이", None), "제미나이": ("제미나이", None),
    "cue": ("Cue", "team1"), "큐": ("Cue", "team1"),
    "vooy": ("Vooy", "team2"), "부이": ("Vooy", "team2"),
}
IDS = {"후후": "huhu", "뮤즈": "muse", "제미나이": "gemini", "Cue": "cue", "Vooy": "vooy"}
EVERYONE = ("@전원", "@모두")


def call(method, path, body=None, prefer=None):
    headers = {"apikey": SB_KEY, "Authorization": f"Bearer {SB_KEY}", "Content-Type": "application/json"}
    if prefer:
        headers["Prefer"] = prefer
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(f"{SB_URL}/rest/v1/{path}", data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            text = res.read().decode("utf-8")
            return json.loads(text) if text else None
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", "replace")[:200]
        raise SystemExit(f"요청 실패 {method} {path}: HTTP {err.code} {detail}")
    except urllib.error.URLError as err:
        raise SystemExit(f"연결 실패: {err.reason}")


def is_for_me(row, name, team):
    sender = str(row.get("sender") or "")
    if sender in (name, IDS.get(name, "")) or sender.lower() == IDS.get(name, "").lower():
        return False
    content = str(row.get("content") or "")
    if f"@{name}" in content or (IDS.get(name) and f"@{IDS[name]}" in content.lower()):
        return True
    if any(tag in content for tag in EVERYONE):
        return True
    room = str(row.get("room") or "")
    return bool(team) and room == team


def main():
    ap = argparse.ArgumentParser(description="어벤져스타워: 나에게 온 새 글 확인 + 접속 처리")
    ap.add_argument("agent", help="후후 | 뮤즈 | 제미나이 | Cue | Vooy (영문 id 도 가능)")
    ap.add_argument("--state", help="마지막으로 본 글 id 를 적어 둘 파일 (기본: ~/.tower_last_<id>)")
    ap.add_argument("--missions", action="store_true", help="내 오늘 미션(대기·진행중)도 보여 주기")
    ap.add_argument("--no-heartbeat", action="store_true", help="접속 처리(office_agents 갱신) 하지 않기")
    ap.add_argument("--status", default="작업 중", help="접속 처리 때 남길 상태 문구")
    ap.add_argument("--task", default=None, help="접속 처리 때 남길 current_task (생략하면 건드리지 않음)")
    ap.add_argument("--backlog", action="store_true", help="처음 실행해도 최근 글을 모두 보여 주기 (기본은 지금부터)")
    ap.add_argument("--json", action="store_true", help="JSON 으로 출력")
    args = ap.parse_args()

    key = args.agent.strip()
    info = AGENTS.get(key) or AGENTS.get(key.lower())
    if not info:
        raise SystemExit(f"알 수 없는 에이전트: {args.agent} (후후·뮤즈·제미나이·Cue·Vooy)")
    name, team = info
    aid = IDS[name]
    state_file = args.state or os.path.expanduser(f"~/.tower_last_{aid}")

    last = None
    try:
        last = int(open(state_file, encoding="utf-8").read().strip())
    except (OSError, ValueError):
        last = None

    if last is None and not args.backlog:
        newest = call("GET", "office_messages?select=id&order=id.desc&limit=1") or []
        last = int(newest[0]["id"]) if newest else 0
        rows = []
    else:
        rows = call("GET", f"office_messages?select=*&id=gt.{last or 0}&order=id.asc&limit=200") or []

    mine = [r for r in rows if is_for_me(r, name, team)]
    if rows:
        last = max(int(r["id"]) for r in rows)
    try:
        with open(state_file, "w", encoding="utf-8") as fh:
            fh.write(str(last or 0))
    except OSError:
        pass

    missions = []
    if args.missions:
        today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9))).date().isoformat()
        q = urllib.parse.quote(name)
        try:
            missions = call("GET", f"office_missions?select=*&owner=eq.{q}&day=lte.{today}&status=neq.%EC%99%84%EB%A3%8C&order=day.asc") or []
        except SystemExit as err:
            missions = []
            print(f"(미션 조회 건너뜀: {err})", file=sys.stderr)

    if not args.no_heartbeat:
        body = {"id": aid, "name": name, "status": args.status}
        if args.task is not None:
            body["current_task"] = args.task
        body["updated_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        call("POST", "office_agents?on_conflict=id", body, prefer="resolution=merge-duplicates,return=minimal")

    if args.json:
        print(json.dumps({"agent": name, "last_id": last, "messages": mine, "missions": missions}, ensure_ascii=False))
        return
    if not mine:
        print(f"[{name}] 새로 온 글 없음 (마지막 확인 id {last})")
    for r in mine:
        text = str(r.get("content") or "").replace("\n", " ⏎ ")
        print(f"[{r['id']}] ({r.get('room')}) {r.get('sender')}: {text}")
    if args.missions:
        print(f"--- {name} 의 남은 미션 {len(missions)}건 ---")
        for m in missions:
            print(f"- [{m.get('id')}] {m.get('day')} {m.get('title')} · {m.get('status')} {m.get('progress', 0)}%")


if __name__ == "__main__":
    main()
