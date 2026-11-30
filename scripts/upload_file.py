#!/usr/bin/env python3
"""어벤져스타워: 사진·파일을 office-files 저장소에 올리고 '영구 링크'를 알려 주는 스크립트 (표준 라이브러리만)

임시 링크(만료되는 주소·로그인이 필요한 주소)를 자료실에 넣으면 타워에서 사진이 안 열려요.
이 스크립트로 올리면 만료되지 않는 공개 주소가 나오고, 자료실 본문에 그대로 붙이면 됩니다.

사용:  python3 scripts/upload_file.py 사진.png [더 많은 파일...]
출력:  각 파일의 공개 URL 과, 자료실/채팅에 붙일 마크다운 한 줄
환경변수(없으면 기본값): SB_URL, SB_KEY
"""
import mimetypes
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

SB_URL = os.environ.get("SB_URL", "https://qebbpadabmkeeecnzfrm.supabase.co").rstrip("/")
SB_KEY = os.environ.get("SB_KEY", "sb_publishable_dgSAZviMpxNeJ0YYik4FZw_HIPQeRdg")
BUCKET = "office-files"


def human(n):
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return f"{n:.0f}{unit}" if unit == "B" else f"{n:.1f}{unit}"
        n /= 1024


def upload(path):
    name = os.path.basename(path)
    safe = re.sub(r"[^\w.\-]+", "_", name).lstrip("_") or "file"
    key = f"docs/{time.strftime('%Y%m')}/{int(time.time())}-{safe}"
    data = open(path, "rb").read()
    ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
    req = urllib.request.Request(
        f"{SB_URL}/storage/v1/object/{BUCKET}/{urllib.parse.quote(key)}", data=data, method="POST",
        headers={"apikey": SB_KEY, "Authorization": f"Bearer {SB_KEY}", "Content-Type": ctype, "x-upsert": "false"})
    try:
        urllib.request.urlopen(req, timeout=120).read()
    except urllib.error.HTTPError as err:
        raise SystemExit(f"업로드 실패 ({name}): HTTP {err.code} {err.read().decode('utf-8', 'replace')[:200]}\n"
                         "→ 버킷이 없으면 AGENT_SYNC.md §3-3 의 SQL 을 대장님이 한 번 실행해야 해요.")
    url = f"{SB_URL}/storage/v1/object/public/{BUCKET}/{urllib.parse.quote(key)}"
    if ctype.startswith("image/"):
        line = f"![{name}]({url})"
    elif ctype.startswith("video/"):
        line = f"🎬 [{name}]({url}) · {human(len(data))}"
    else:
        line = f"📎 [{name}]({url}) · {human(len(data))}"
    return url, line


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    for path in sys.argv[1:]:
        url, line = upload(path)
        print(f"{path}\n  URL : {url}\n  붙이기: {line}")


if __name__ == "__main__":
    main()
