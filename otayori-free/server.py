#!/usr/bin/env python3
"""おたより自由帳のサーバ。

静的ファイルを配りながら、Claude API への問い合わせを中継する。
APIキーはこのプロセスだけが持ち、ブラウザには一切渡さない。

    python server.py            # http://127.0.0.1:8788
    python server.py --port 9000

おたより工房（../otayori）のサーバから、キーの扱いと「AIに描いてもらう絵」を写してある。
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import secrets
import sys
import time
import threading
import traceback
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(errors="replace")
    except Exception:
        pass

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
PROMPTS = ROOT / "prompts"
DATA = Path(os.environ.get("OTAYORI_FREE_DATA") or ROOT / "data")

MODELS = [
    {"id": "claude-opus-5-5", "label": "Opus 5.5（いちばん賢い・既定）"},
    {"id": "claude-sonnet-5-5", "label": "Sonnet 5.5（速くて安い）"},
    {"id": "claude-haiku-5-5", "label": "Haiku 5.5（いちばん速い）"},
]
DEFAULT_MODEL = MODELS[0]["id"]
EFFORTS = ["low", "medium", "high", "xhigh", "max"]

_client = None
_client_lock = threading.Lock()

# 画面から設定したキーの置き場所。data/ は .gitignore 済み。環境変数より優先する。
ENV_FILE = Path(os.environ.get("OTAYORI_FREE_ENV_FILE") or DATA / ".env")
KEY_NAME = "ANTHROPIC_API_KEY"


def read_saved_key() -> str:
    if not ENV_FILE.exists():
        return ""
    for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
        name, sep, value = line.partition("=")
        if sep and name.strip() == KEY_NAME:
            return value.strip().strip('"').strip("'")
    return ""


def write_saved_key(key: str) -> None:
    """.env のキーの行だけを書きかえる。空文字なら消す。ほかの行は残す。"""
    lines = ENV_FILE.read_text(encoding="utf-8").splitlines() if ENV_FILE.exists() else []
    lines = [l for l in lines if l.partition("=")[0].strip() != KEY_NAME]
    if key:
        lines.append(f"{KEY_NAME}={key}")
    if lines:
        ENV_FILE.parent.mkdir(parents=True, exist_ok=True)
        ENV_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")
    elif ENV_FILE.exists():
        ENV_FILE.unlink()


def reset_client() -> None:
    global _client
    with _client_lock:
        _client = None


def get_client():
    """Anthropic クライアントを遅延生成する。資格情報が無ければ RuntimeError。"""
    global _client
    with _client_lock:
        if _client is None:
            try:
                import anthropic
            except ImportError as exc:  # pragma: no cover
                raise RuntimeError(
                    "anthropic パッケージが入っていません。`pip install anthropic` を実行してください。"
                ) from exc
            saved = read_saved_key()
            try:
                _client = anthropic.Anthropic(api_key=saved) if saved else anthropic.Anthropic()
            except Exception as exc:
                raise RuntimeError(
                    "APIキーがまだ設定されていません。画面の「AI」から設定してください。"
                ) from exc
        return _client


def read_prompt(name: str) -> str:
    """prompts/<name>.txt を毎回読み直す。編集したら次のリクエストから効く。"""
    path = PROMPTS / f"{name}.txt"
    if not path.exists():
        raise RuntimeError(f"プロンプトが見つかりません: {path}")
    return path.read_text(encoding="utf-8")


def fill(template: str, values: dict) -> str:
    out = template
    for key, value in values.items():
        out = out.replace(f"<<{key}>>", str(value))
    return out


NEED_KEY = "APIキーが使えませんでした。左上の「AI」を押して、キーを設定してください。"


def ask(messages, *, model: str, effort: str = "high", max_tokens: int = 16000, system: str | None = None,
        meter: dict | None = None, task: str = "") -> str:
    """Claude に投げて本文テキストを返す。長い出力でも落ちないよう streaming を使う。"""
    client = get_client()
    kwargs = {
        "model": model,
        "max_tokens": max_tokens,
        "messages": messages,
        "thinking": {"type": "adaptive"},
        "output_config": {"effort": effort},
    }
    if system:
        kwargs["system"] = system
    import anthropic
    try:
        with client.messages.stream(**kwargs) as stream:
            message = stream.get_final_message()
    except anthropic.AuthenticationError as exc:
        raise RuntimeError(NEED_KEY) from exc
    except TypeError as exc:
        if "authentication" in str(exc).lower():
            raise RuntimeError(NEED_KEY) from exc
        raise
    rec = record_usage(message, task or "ask")
    if meter is not None:
        meter.update(rec)
    if message.stop_reason == "refusal":
        raise RuntimeError("この内容には答えられませんでした。")
    text = "".join(b.text for b in message.content if b.type == "text")
    if not text.strip():
        raise RuntimeError("返事が空でした。もう一度お試しください。")
    return text


_FENCE = re.compile(r"```(?:json)?\s*(.+?)\s*```", re.S)


def parse_json(text: str):
    candidates = [text.strip()]
    fence = _FENCE.search(text)
    if fence:
        candidates.append(fence.group(1).strip())
    for opener, closer in (("{", "}"), ("[", "]")):
        start, end = text.find(opener), text.rfind(closer)
        if start != -1 and end > start:
            candidates.append(text[start: end + 1])
    for candidate in candidates:
        try:
            return json.loads(candidate)
        except json.JSONDecodeError:
            continue
    raise RuntimeError("返事の形がくずれていて読み取れませんでした。もう一度お試しください。")


def pick_model(payload: dict) -> str:
    model = payload.get("model") or DEFAULT_MODEL
    return model if any(m["id"] == model for m in MODELS) else DEFAULT_MODEL


def pick_effort(payload: dict, fallback: str = "high") -> str:
    effort = payload.get("effort") or fallback
    return effort if effort in EFFORTS else fallback


# ---------------------------------------------------------------- 料金のめやす
#
# 返事についてくる使ったトークン数（usage）に、公開されている1トークンあたりの値段をかけて計算する。
# 請求そのものではない（請求は Anthropic の Console で確かめる）。合計は data/usage.json に足していく。

# モデル: (入力, 出力, キャッシュ読み, キャッシュ書き 5分) いずれも 100万トークンあたりのドル
PRICES = {
    "claude-opus-5-5": (4.0, 20.0, 0.20, 5.0),
    "claude-sonnet-5-5": (2.0, 10.0, 0.10, 2.5),
    "claude-haiku-5-5": (0.10, 0.50, 0.01, 0.125),
    "claude-fable-5-2": (8.0, 40.0, 0.20, 10.0),
    "claude-opus-5": (5.0, 25.0, 0.50, 6.25),
    "claude-opus-4-8": (5.0, 25.0, 0.50, 6.25),
    "claude-sonnet-5": (2.0, 10.0, 0.20, 2.5),
}
USAGE_FILE = DATA / "usage.json"
_usage_lock = threading.Lock()


def _tok(obj, name):
    v = getattr(obj, name, None)
    if v is None and isinstance(obj, dict):
        v = obj.get(name)
    return int(v or 0)


def cost_of(message) -> dict:
    """1回の返事の料金のめやす。代わりのモデルに回ったときは、回数ごと（iterations）にそのモデルの値段で数える。"""
    usage = message.usage
    parts = []
    for it in (getattr(usage, "iterations", None) or []):
        if _tok(it, "input_tokens") or _tok(it, "output_tokens"):
            parts.append((getattr(it, "model", None) or message.model, it))
    if not parts:
        parts = [(message.model, usage)]
    total = {"usd": 0.0, "input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "models": []}
    for model, u in parts:
        price = PRICES.get(str(model), PRICES["claude-opus-5-5"])
        i, o = _tok(u, "input_tokens"), _tok(u, "output_tokens")
        cr, cw = _tok(u, "cache_read_input_tokens"), _tok(u, "cache_creation_input_tokens")
        total["usd"] += (i * price[0] + o * price[1] + cr * price[2] + cw * price[3]) / 1_000_000
        total["input"] += i; total["output"] += o; total["cache_read"] += cr; total["cache_write"] += cw
        if model not in total["models"]:
            total["models"].append(str(model))
    total["usd"] = round(total["usd"], 6)
    return total


def read_usage() -> dict:
    try:
        data = json.loads(USAGE_FILE.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            return data
    except (OSError, ValueError):
        pass
    return {"total_usd": 0.0, "calls": 0, "months": {}, "since": ""}


def usage_summary(data=None) -> dict:
    from datetime import datetime, timedelta, timezone
    data = data or read_usage()
    month = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m")
    m = data.get("months", {}).get(month, {"usd": 0.0, "calls": 0})
    return {"total_usd": round(data.get("total_usd", 0.0), 6), "calls": data.get("calls", 0),
            "month": month, "month_usd": round(m.get("usd", 0.0), 6), "month_calls": m.get("calls", 0),
            "since": data.get("since", "")}


def record_usage(message, task: str) -> dict:
    """料金を足して、{cost, usage} を返す。記録に失敗しても AI の返事は返す。"""
    from datetime import datetime, timedelta, timezone
    cost = cost_of(message)
    now = datetime.now(timezone(timedelta(hours=9)))
    with _usage_lock:
        data = read_usage()
        data["total_usd"] = data.get("total_usd", 0.0) + cost["usd"]
        data["calls"] = data.get("calls", 0) + 1
        data["since"] = data.get("since") or now.strftime("%Y-%m-%d")
        m = data.setdefault("months", {}).setdefault(now.strftime("%Y-%m"), {"usd": 0.0, "calls": 0})
        m["usd"] += cost["usd"]; m["calls"] += 1
        data["last"] = {"time": now.strftime("%Y-%m-%dT%H:%M:%S"), "task": task, **cost}
        try:
            DATA.mkdir(exist_ok=True)
            USAGE_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        except OSError:
            pass
    return {"cost": cost, "usage": usage_summary(data)}


def api_usage(payload):
    if payload.get("reset"):
        with _usage_lock:
            try:
                USAGE_FILE.unlink(missing_ok=True)
            except OSError:
                pass
    return usage_summary()


# ---------------------------------------------------------------- キー

def api_config(_payload):
    ready, has_key, message = False, False, ""
    try:
        client = get_client()
        ready = True
        has_key = bool(getattr(client, "api_key", None) or getattr(client, "auth_token", None))
        if not has_key:
            message = "APIキーが見つかりませんでした。AIを使うときは、ここからキーを設定してください。"
    except RuntimeError as exc:
        message = str(exc)
    saved = read_saved_key()
    if saved:
        source = "screen"
    elif os.environ.get(KEY_NAME):
        source = "env"
    else:
        source = "other" if has_key else "none"
    return {
        "models": MODELS,
        "defaultModel": DEFAULT_MODEL,
        "efforts": EFFORTS,
        "ready": ready,
        "hasKey": has_key,
        "keySource": source,
        "keyHint": ("…" + saved[-4:]) if saved else "",
        "message": message,
        "form": form_info(),
        "usage": usage_summary(),
    }


def api_set_key(payload):
    key = str(payload.get("key") or "").strip()
    if not key:
        raise RuntimeError("キーを貼りつけてください。")
    if not key.startswith("sk-ant-") or any(c.isspace() for c in key):
        raise RuntimeError("「sk-ant-」ではじまるキーを、そのまま貼りつけてください。")
    import anthropic
    try:
        anthropic.Anthropic(api_key=key, max_retries=0, timeout=20).models.list(limit=1)
    except anthropic.AuthenticationError:
        raise RuntimeError("このキーでは入れませんでした。コピーし直して、もう一度貼りつけてください。")
    except anthropic.PermissionDeniedError:
        raise RuntimeError("このキーには使う権限がありません。Anthropic の画面でキーの状態を確かめてください。")
    except anthropic.APIConnectionError:
        raise RuntimeError("Anthropic につながりませんでした。インターネットの接続を確かめてください。")
    except anthropic.APIStatusError as exc:
        raise RuntimeError(f"キーを確かめられませんでした（{exc.status_code}）。少しおいてもう一度お試しください。")
    write_saved_key(key)
    reset_client()
    return api_config({})


def api_clear_key(_payload):
    write_saved_key("")
    reset_client()
    return api_config({})


# ---------------------------------------------------------------- 自作のイラスト
# 画面で縮めて背景を抜いた PNG を data/illust/<id>.png に置く。名前は index.json。（おたより工房から写した）

ILLUST = DATA / "illust"
ILLUST_INDEX = ILLUST / "index.json"
ILLUST_MAX_BYTES = 3 * 1024 * 1024
_PNG_PREFIX = "data:image/png;base64,"


def _illust_index() -> dict:
    if not ILLUST_INDEX.exists():
        return {}
    try:
        data = json.loads(ILLUST_INDEX.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


def _illust_list():
    items = []
    for ident, name in _illust_index().items():
        path = ILLUST / f"{ident}.png"
        if path.exists():
            items.append({"id": ident, "name": name,
                          "src": _PNG_PREFIX + base64.b64encode(path.read_bytes()).decode("ascii")})
    return {"items": items}


def api_illust_list(_payload):
    return _illust_list()


def api_illust_add(payload):
    src = str(payload.get("src") or "")
    if not src.startswith(_PNG_PREFIX):
        raise RuntimeError("イラストを読みとれませんでした。")
    try:
        raw = base64.b64decode(src[len(_PNG_PREFIX):], validate=True)
    except ValueError:
        raise RuntimeError("イラストを読みとれませんでした。")
    if not raw.startswith(b"\x89PNG") or len(raw) > ILLUST_MAX_BYTES:
        raise RuntimeError("イラストが大きすぎるか、形式がちがいます。")
    name = re.sub(r"\s+", " ", str(payload.get("name") or "")).strip()[:20] or "じぶんの絵"
    ILLUST.mkdir(parents=True, exist_ok=True)
    ident = time.strftime("%Y%m%d%H%M%S") + secrets.token_hex(3)
    (ILLUST / f"{ident}.png").write_bytes(raw)
    index = _illust_index()
    index[ident] = name
    ILLUST_INDEX.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    return _illust_list()


def api_illust_del(payload):
    ident = str(payload.get("id") or "")
    if not re.fullmatch(r"[0-9a-f]{20}", ident):
        raise RuntimeError("そのイラストは見つかりません。")
    index = _illust_index()
    index.pop(ident, None)
    ILLUST_INDEX.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    (ILLUST / f"{ident}.png").unlink(missing_ok=True)
    return _illust_list()


# ---------------------------------------------------------------- AIに描いてもらう絵
# AIが返した SVG は、図形と塗りだけに組み直してから画面へ返す（スクリプトや外への参照は残さない）。

_SVG_NS = "{http://www.w3.org/2000/svg}"
_SVG_TAGS = {"svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon"}
_SVG_ATTRS = {"d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "points",
              "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "opacity",
              "fill-opacity", "stroke-opacity", "fill-rule", "transform"}
_SVG_VALUE = re.compile(r"^[#A-Za-z0-9 ,.\-()%]*$")


def clean_svg(text: str) -> str | None:
    """許した要素と属性だけで SVG を組み直す。読めなければ None。"""
    import xml.etree.ElementTree as ET
    text = (text or "").strip()
    if not text.startswith("<svg") or len(text) > 60000 or "<!" in text:
        return None
    try:
        root = ET.fromstring(text)
    except ET.ParseError:
        return None
    count = 0

    def walk(el):
        nonlocal count
        tag = el.tag.replace(_SVG_NS, "")
        if tag not in _SVG_TAGS:
            return ""
        count += 1
        attrs = []
        for k, v in el.attrib.items():
            k = k.replace(_SVG_NS, "")
            v = v.strip()
            if k in _SVG_ATTRS and _SVG_VALUE.match(v) and "url" not in v.lower():
                attrs.append(f'{k}="{v}"')
        inner = "".join(walk(c) for c in el)
        if tag == "svg":
            return inner
        a = (" " + " ".join(attrs)) if attrs else ""
        return f"<{tag}{a}>{inner}</{tag}>" if inner else f"<{tag}{a}/>"

    body = walk(root)
    if count < 2 or not body:
        return None
    vb = root.attrib.get("viewBox", "0 0 48 48").split()
    try:
        x, y, w, h = (float(n) for n in vb)
    except ValueError:
        x, y, w, h = 0.0, 0.0, 48.0, 48.0
    if w <= 0 or h <= 0:
        return None
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x:g} {y:g} {w:g} {h:g}">{body}</svg>'


def api_illust_draw(payload):
    what = re.sub(r"\s+", " ", str(payload.get("what") or "")).strip()
    if not what:
        raise RuntimeError("どんな絵がほしいか書いてください。")
    if len(what) > 80:
        raise RuntimeError("80字までにしてください。")
    prompt = fill(read_prompt("draw"), {"WHAT": what})
    meter = {}
    data = parse_json(ask([{"role": "user", "content": prompt}], model=pick_model(payload),
                          effort=pick_effort(payload, "high"), max_tokens=16000, meter=meter, task="draw"))
    raw = data.get("svgs") if isinstance(data, dict) else data
    svgs = [s for s in (clean_svg(str(x)) for x in (raw or [])[:4]) if s]
    if not svgs:
        raise RuntimeError("うまく描けませんでした。言いかえて、もう一度お試しください。")
    return {"svgs": svgs, **meter}


# ---------------------------------------------------------------- Googleフォーム連携
#
# 取り込み先は2通り。どちらも「区分ごとの最新1件」にまとめて画面へ返す。
#   - apps_script/Code.gs をフォームに置いて出した JSON（おすすめ）
#   - 回答スプレッドシートを「ウェブに公開」した CSV

FORM_CONFIG = DATA / "form_source.json"
# 自由帳でまだ設定していないときは、おたより工房の設定をそのまま使う（読むだけ）
KOBO_FORM_CONFIG = ROOT.parent / "otayori" / "data" / "form_source.json"
FORM_HOSTS = ("script.google.com", "script.googleusercontent.com", "docs.google.com")
_LABEL_SUFFIX = re.compile(r"[（(][^（）()]*[)）]\s*$")
_SHEET_TIME = re.compile(r"^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?")


def form_source():
    """(url, どこの設定か)。自由帳の設定がなければ工房の設定を見る。"""
    for path, where in ((FORM_CONFIG, "self"), (KOBO_FORM_CONFIG, "kobo")):
        if path.exists():
            try:
                return str(json.loads(path.read_text(encoding="utf-8")).get("url") or ""), where
            except Exception:
                continue
    return "", ""


def form_url() -> str:
    return form_source()[0]


def mask_url(url: str) -> str:
    """画面に出すとき key= の中身は伏せる。"""
    return re.sub(r"(key=)[^&]+", r"\1••••", url)


def short_label(title: str) -> str:
    """「本文（保健から）」→「本文」、「ねらい（ひよこ）」→「ねらい」。"""
    return _LABEL_SUFFIX.sub("", title).strip() or title.strip()


def sheet_time(value: str) -> str:
    """「2026/11/8 9:05:03」→「2026-11-08T09:05:03」。読めなければそのまま。"""
    m = _SHEET_TIME.match(value.strip())
    if not m:
        return value.strip()
    y, mo, d, h, mi, s = m.groups()
    return f"{y}-{int(mo):02d}-{int(d):02d}T{int(h):02d}:{mi}:{int(s or 0):02d}"


MERGE_DAYS = 21   # 同じ区分の提出を合わせる幅（いちばん新しい提出から何日前まで）


def latest_by_kubun(rows):
    """rows: [(time, {設問タイトル: 回答})] → {区分: {time, fields, count}}。

    同じクラスを2人で分けて入力できるよう、区分ごとに、いちばん新しい提出から MERGE_DAYS 日以内の提出を
    欄ごとに合わせる（同じ欄は新しい方が勝つ。空の欄は前の提出の文を消さない）。
    それより古い提出（前の号）は合わせない。"""
    from datetime import datetime, timedelta
    def when(t):
        try:
            return datetime.fromisoformat(str(t)[:19])
        except ValueError:
            return None
    groups = {}
    for time, answers in rows:
        kubun = str(answers.get("区分") or "").strip()
        if kubun:
            groups.setdefault(kubun, []).append((time, answers))
    out = {}
    for kubun, items in groups.items():
        items.sort(key=lambda x: x[0])
        newest = when(items[-1][0])
        fields, count = {}, 0
        for time, answers in items:
            t = when(time)
            if newest and t and newest - t > timedelta(days=MERGE_DAYS):
                continue
            count += 1
            for title, value in answers.items():
                text = str(value or "").replace("\r\n", "\n").replace("\r", "\n").strip()
                if title == "区分" or not text:
                    continue
                fields[short_label(title)] = text
        out[kubun] = {"time": items[-1][0], "fields": fields, "count": count}
    return out


def html_text(page: str) -> str:
    """Google が返したエラーページの、目に見える文字だけを取り出す。"""
    import html as _html
    page = re.sub(r"<script.*?</script>|<style.*?</style>", " ", page, flags=re.S | re.I)
    return re.sub(r"\s+", " ", _html.unescape(re.sub(r"<[^>]+>", " ", page))).strip()


def explain_html(page: str, final_url: str) -> str:
    """JSON のかわりにウェブページが返ってきたとき、何が起きたかを言葉にする。"""
    host = urlparse(final_url).hostname or ""
    if host.startswith("accounts.") or "ServiceLogin" in page:
        return ("ログイン画面が返ってきました。デプロイの「アクセスできるユーザー」を"
                "「Google アカウントを持つ全員」ではなく「全員」にして、新しいバージョンでデプロイし直してください。")
    text = re.sub(r"^エラー\s*", "", html_text(page))[:200]
    if "getResponses" in text and "null" in text:
        return ("スクリプトがフォームにつながっていません（" + text + "）。"
                "フォームの編集画面の︙→「スクリプト エディタ」から作り直すか、"
                "Code.gs の FORM_EDIT_URL にフォームの編集画面の URL を入れて、新しいバージョンでデプロイし直してください。")
    if "doGet" in text:
        return "スクリプトに doGet が見つかりません。Code.gs を保存してから、新しいバージョンでデプロイし直してください。"
    return "Apps Script の実行でエラーになりました：" + (text or "（本文なし）")


def parse_form_payload(body: bytes, content_type: str, final_url: str = ""):
    text = body.decode("utf-8-sig", errors="replace")
    head = text.lstrip()[:200].lower()
    if "html" in content_type.lower() or head.startswith("<!doctype") or head.startswith("<html"):
        raise RuntimeError(explain_html(text, final_url))
    if head.startswith("{"):
        data = json.loads(text)
        if not data.get("ok"):
            raise RuntimeError(f"フォーム側のエラー: {data.get('error') or '不明'}")
        rows = [(str(r.get("time") or ""), r.get("answers") or {}) for r in data.get("responses") or []]
        return {"form": data.get("form") or "", "sections": latest_by_kubun(rows)}

    import csv
    import io
    reader = csv.reader(io.StringIO(text))
    header = next(reader, None)
    if not header or "区分" not in header:
        raise RuntimeError("CSV に「区分」の列が見つかりません。回答シートを公開したURLか確かめてください。")
    rows = []
    for record in reader:
        answers = {header[i]: record[i] for i in range(min(len(header), len(record)))}
        stamp = answers.pop("タイムスタンプ", None) or answers.pop("Timestamp", "") or ""
        rows.append((sheet_time(stamp), answers))
    return {"form": "", "sections": latest_by_kubun(rows)}


def api_form_config(payload):
    url = str(payload.get("url") or "").strip()
    if url:
        parsed = urlparse(url)
        if parsed.scheme != "https" or parsed.hostname not in FORM_HOSTS:
            raise RuntimeError("Google の Apps Script か、公開したスプレッドシートの https の URL を入れてください。")
        if parsed.hostname == "script.google.com" and parsed.path.endswith("/dev"):
            raise RuntimeError("/dev はテスト用の URL で、外からは開けません。デプロイで出た /exec の URL を使ってください。")
        if parsed.hostname == "script.google.com" and "key=" not in (parsed.query or ""):
            raise RuntimeError("URL の最後に ?key=（スクリプトの KEY と同じ文字列）を付けてください。")
    FORM_CONFIG.parent.mkdir(parents=True, exist_ok=True)
    FORM_CONFIG.write_text(json.dumps({"url": url}, ensure_ascii=False), encoding="utf-8")
    return form_info()


def form_info():
    url, where = form_source()
    return {"configured": bool(url), "url": mask_url(url), "fromKobo": where == "kobo"}


def api_form_fetch(_payload):
    import urllib.error
    import urllib.request
    url = form_url()
    if not url:
        raise RuntimeError("まだ取り込み先の URL が設定されていません。")
    request = urllib.request.Request(url, headers={"User-Agent": "otayori-free/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=25) as res:
            body = res.read(8 * 1024 * 1024)
            content_type = res.headers.get("Content-Type", "")
            final_url = res.geturl()
    except urllib.error.HTTPError as exc:
        raise RuntimeError(f"フォームの取り込みに失敗しました（HTTP {exc.code}）。URL を確かめてください。") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"フォームにつながりませんでした（{exc.reason}）。") from exc
    data = parse_form_payload(body, content_type, final_url)
    # コンテナの時計は世界標準時なので、日本時間（夏時間なし）で記録する
    from datetime import datetime, timedelta, timezone
    data["fetchedAt"] = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%dT%H:%M:%S")
    return data



# ---------------------------------------------------------------- AIの手伝い（操作の一覧を返させる）
#
# AI には紙面をまるごと返させない。「部品を足す・動かす・文を書きかえる…」という操作の一覧だけを、
# 構造化出力（JSON スキーマ）で返させる。画面がひとつずつ検査してから当てる。

_CATALOG = None


def catalog():
    """イラスト・かざり・図形・字の形の一覧を、static の JS から読みとる（画面と同じものを使うため）。"""
    global _CATALOG
    if _CATALOG is not None:
        return _CATALOG
    illusts = []   # (key, 分類, 名前)
    text = (STATIC / "illust.js").read_text(encoding="utf-8")
    for m in re.finditer(r"^(\w+):\['([^']*)','([^']*)'", text, re.M):
        illusts.append((m.group(1), m.group(2), m.group(3)))
    fluent = (STATIC / "illust_fluent.js").read_text(encoding="utf-8")
    start = fluent.find("var F = ")
    end = fluent.find("};", start)
    if start >= 0 and end > start:
        try:
            for k, v in json.loads(fluent[start + 8:end + 1]).items():
                illusts.append((k, v[0], v[1]))
        except (ValueError, IndexError):
            pass
    shapes_js = (STATIC / "shapes.js").read_text(encoding="utf-8")
    fonts = re.findall(r'^\s*\["(\w+)",\s*"([^"]+)"', shapes_js, re.M)
    sec = shapes_js[shapes_js.find("var SHAPES"):shapes_js.find("var SHAPE_KEYS")]
    shapes = re.findall(r'^\s*(\w+):\s*\{name: "([^"]+)"\}', sec, re.M)
    sec = shapes_js[shapes_js.find("var DECOS"):shapes_js.find("var DECO_KEYS")]
    decos = re.findall(r'^\s*(\w+):\s*\{name: "([^"]+)"', sec, re.M)
    _CATALOG = {"illusts": illusts, "fonts": fonts, "shapes": shapes, "decos": decos}
    return _CATALOG


# 省いてよい値は null ではなく空文字・0 で表す（JSON スキーマの anyOf を増やさないため）。画面側で「標準」に読みかえる
def _nstr():
    return {"type": "string"}


def _nnum():
    return {"type": "number"}


def _nenum(values):
    # 選べる値はプロンプトに書き、ここでは文字列とだけ決める（列挙を入れると文法が大きくなりすぎて 400 になる）。
    # 知らない値は画面側の検査で「標準」に読みかえるか、当てずに知らせる
    return {"type": "string"}


def _obj(props):
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


def ops_schema():
    """操作はひとつの平らな形にする（種類ごとの形を anyOf で並べると、文法が大きすぎて 400 になる）。
    使わない欄は ""・0・[] でうめさせ、どの欄を読むかは op ごとに画面側で決める。"""
    num, st = {"type": "number"}, {"type": "string"}
    op = _obj({
        "op": {"type": "string", "enum": ["add_text", "add_illust", "add_deco", "add_shape", "set_text", "set_size",
                                         "move", "resize", "remove", "group", "set_bg"]},
        "id": st, "page": st, "x": num, "y": num, "w": num, "h": num, "rotate": num,
        "text": st, "role": st, "font": st, "size": num, "color": st, "align": st, "frame": st,
        "fill": st, "stroke": st, "key": st, "kind": st, "pattern": st,
        "ids": {"type": "array", "items": st},
    })
    return _obj({"message": st, "ops": {"type": "array", "items": op}})


def ai_system() -> str:
    c = catalog()
    groups = {}
    for key, cat, name in c["illusts"]:
        groups.setdefault(cat, []).append(f"{key}:{name}")
    # 先生が足した絵（じぶんの絵）。足すたびに変わるので、キャッシュはそのとき作りなおしになる
    for ident, name in _illust_index().items():
        if (ILLUST / f"{ident}.png").exists():
            groups.setdefault("じぶんの絵", []).append(f"u_{ident}:{name}")
    return fill(read_prompt("ai"), {
        "FONTS": "、".join(f"{k}={n}" for k, n in c["fonts"]),
        "DECOS": "、".join(f"{k}={n}" for k, n in c["decos"]),
        "SHAPES": "、".join(f"{k}={n}" for k, n in c["shapes"]),
        "ILLUSTS": "\n".join(f"［{cat}］" + " ".join(items) for cat, items in groups.items()),
    })


AI_TASKS = {
    # 依頼の種類: (考える量, 依頼の前置き)
    "ask": ("medium", "先生からの依頼です。"),
    "draft": ("high", "先生が伝えたいことをもとに、指定のページに、おたよりの最初の下書き（ざっくりした配置）を作ってください。"
                      "題字・見出し・本文の枠を置き、文の下書きを書き、イラストとかざりもたっぷり盛ってください。"
                      "見出し・本文・イラストのかたまりは group でまとめてください。先生はあとで自由に動かします。"),
    "write": ("medium", "えらばれた文字の枠に、見出しと本文の下書きを書いてください（set_text）。"
                        "枠に入らないときは、見出し用の枠を add_text で足してもかまいません。"),
    "fit": ("medium", "えらばれた文字の枠の文を、指定の字数に収まるよう縮めてください（set_text）。"
                      "言いたいことの順番と、子どもの具体的な様子は残し、前置き・くり返し・なくても通じる言葉を削ります。"),
    "illust": ("medium", "紙面に合うイラストとかざりを「空いている場所」に盛ってください（add_illust・add_deco）。"
                         "季節や内容に合うものを選び、同じ絵ばかりにならないようにします。既にある部品は動かしません。"),
    "review": ("high", "紙面の画像と情報を見て、保護者に読みやすく、にぎやかでかわいい紙面になっているか講評してください。"
                       "message に良い所と直すとよい所を、短い箇条書きで書いてください（全体で 400 字くらいまで）。"
                       "すぐ直せる具体的な提案は ops に入れてください（先生が見て、当てるかどうか決めます）。"),
    "scan": ("medium", "画像は、紙のおたよりをスキャンしたもの（1ページ分）です。これを自由帳の新しいページに、同じ配置で作りなおす操作を返してください。"
                       "画像の左上が紙面の情報の scan_area の (x, y)、右下が (x + w, y + h) mm に当たります。位置と大きさは、この mm で書いてください。\n"
                       "- 文字はすべて読み取り、まとまり（題字・見出し・本文の段落・予定の表・ひとこと など）ごとに add_text で、同じ位置・同じくらいの大きさに置く。"
                       "書いてある文はそのまま使う（言いかえない・直さない・略さない・まとめない）。改行は元のとおり。読めない字は「□」にする。\n"
                       "- 題字は role title、見出しは heading、本文は body、手書きのひとことや吹き出しの中は note。"
                       "手書きの文字は font を tegaki、活字は kaku か maru にする。size はもとの字の高さから決める（1mm ≒ 2.8pt）。\n"
                       "- 手描きの絵・イラスト・カットは add_illust で key を \"scan\" にし、x・y・w・h でその絵の範囲（少し余白をつけて）を指す。"
                       "画面がスキャンからその範囲を切り抜いて使う。文字が入らないように範囲を取る。小さな飾り（星・音符・花など）も絵として取る。\n"
                       "- 文字のまわりの囲み（丸い囲み・波の囲み・ふきだし など）は、その文字の枠の frame（round / cloud / scallop / balloon2 など）で表す。\n"
                       "- 白黒の紙なので、色は \"\" でよい（role の色になる）。group は使わない。"),
}


def api_ai(payload):
    task = str(payload.get("task") or "ask")
    if task not in AI_TASKS:
        raise RuntimeError("頼みごとの種類がわかりません。")
    effort, lead = AI_TASKS[task]
    instruction = str(payload.get("instruction") or "").strip()[:2000]
    if task in ("ask", "draft") and not instruction:
        raise RuntimeError("何をしてほしいか書いてください。")
    context = payload.get("context")
    if not isinstance(context, dict):
        raise RuntimeError("紙面の情報が送られてきませんでした。")
    text = (f"# 依頼\n{lead}\n" + (f"\n{instruction}\n" if instruction else "") +
            "\n# 紙面の情報（JSON）\n" + json.dumps(context, ensure_ascii=False))
    content = []
    image = str(payload.get("image") or "")
    if image.startswith("data:image/jpeg;base64,") and len(image) < 6_000_000:
        content.append({"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                                    "data": image.split(",", 1)[1]}})
    content.append({"type": "text", "text": text})

    client = get_client()
    import anthropic
    try:
        # 構造化出力で、操作の一覧の形を保証させる。長くなるので streaming で受ける。
        # 安全のための判定で断られたときは、サーバ側で別のモデルに回す（fallbacks）
        with client.beta.messages.stream(
            model=pick_model(payload),
            max_tokens=32000,
            system=[{"type": "text", "text": ai_system(), "cache_control": {"type": "ephemeral"}}],
            messages=[{"role": "user", "content": content}],
            thinking={"type": "adaptive"},
            output_config={"effort": pick_effort(payload, effort),
                           "format": {"type": "json_schema", "schema": ops_schema()}},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        ) as stream:
            message = stream.get_final_message()
    except anthropic.AuthenticationError as exc:
        raise RuntimeError(NEED_KEY) from exc
    except anthropic.RateLimitError as exc:
        raise RuntimeError("いま混みあっています。少しおいてから、もう一度お試しください。") from exc
    except anthropic.APIConnectionError as exc:
        raise RuntimeError("Anthropic につながりませんでした。インターネットの接続を確かめてください。") from exc
    except TypeError as exc:
        if "authentication" in str(exc).lower():
            raise RuntimeError(NEED_KEY) from exc
        raise
    meter = record_usage(message, task)   # 断られても、途中で切れても料金はかかるので先に記録する
    if message.stop_reason == "refusal":
        raise RuntimeError("この内容には答えられませんでした。言いかえて、もう一度お試しください。")
    if message.stop_reason == "max_tokens":
        raise RuntimeError("返事が長くなりすぎて途中で切れました。頼む範囲をせまくして、もう一度お試しください。")
    raw = next((b.text for b in message.content if b.type == "text"), "")
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise RuntimeError("返事の形がくずれていて読み取れませんでした。もう一度お試しください。") from exc
    if not isinstance(data, dict) or not isinstance(data.get("ops"), list):
        raise RuntimeError("返事の形がくずれていて読み取れませんでした。もう一度お試しください。")
    # 「AIの直しが当たらない」ときに確かめられるよう、最後の1回だけ控えておく（data/ は git に入らない）
    try:
        DATA.mkdir(exist_ok=True)
        (DATA / "last_ai.json").write_text(json.dumps(
            {"task": task, "instruction": instruction, "context": context, "reply": data},
            ensure_ascii=False, indent=1), encoding="utf-8")
    except OSError:
        pass
    return {"message": str(data.get("message") or ""), "ops": data["ops"][:200], "model": message.model, **meter}


ROUTES = {
    "/api/config": api_config,
    "/api/key": api_set_key,
    "/api/key/clear": api_clear_key,
    "/api/illust/draw": api_illust_draw,
    "/api/illust/list": api_illust_list,
    "/api/illust/add": api_illust_add,
    "/api/illust/del": api_illust_del,
    "/api/form/config": api_form_config,
    "/api/form/fetch": api_form_fetch,
    "/api/ai": api_ai,
    "/api/usage": api_usage,
}

CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".txt": "text/plain; charset=utf-8",
    ".ico": "image/x-icon",
}


class Handler(BaseHTTPRequestHandler):
    server_version = "otayori-free/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        sys.stderr.write("  %s\n" % (fmt % args))

    def _send(self, status, body: bytes, content_type: str):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status, obj):
        self._send(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def do_GET(self):
        path = unquote(urlparse(self.path).path)
        if path in ("/", "/index.html"):
            path = "/static/index.html"
        if path == "/api/config":
            try:
                self._json(200, api_config({}))
            except Exception as exc:
                self._json(500, {"error": str(exc)})
            return
        if not path.startswith("/static/"):
            self._json(404, {"error": "not found"})
            return
        target = (STATIC / path[len("/static/"):]).resolve()
        if not str(target).startswith(str(STATIC.resolve())) or not target.is_file():
            self._json(404, {"error": "not found"})
            return
        self._send(200, target.read_bytes(), CONTENT_TYPES.get(target.suffix, "application/octet-stream"))

    def do_POST(self):
        path = unquote(urlparse(self.path).path)
        # 本文は、断るときでも先に読み切る（残すと次のリクエストとして読まれ、キーがログに出る）
        try:
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length > 0 else b""
        except Exception:
            self.close_connection = True
            self._json(400, {"error": "送られてきた内容を読み取れませんでした。"})
            return
        handler = ROUTES.get(path)
        if handler is None:
            self._json(404, {"error": "not found"})
            return
        # ほかのサイトのページから、このサーバのキーを書きかえたり使ったりさせない
        origin = self.headers.get("Origin")
        hosts = {self.headers.get("Host"), self.headers.get("X-Forwarded-Host")}
        if origin and urlparse(origin).netloc not in hosts:
            self._json(403, {"error": "このページからは使えません。"})
            return
        try:
            payload = json.loads(raw or b"{}")
        except Exception:
            self._json(400, {"error": "送られてきた内容を読み取れませんでした。"})
            return
        try:
            self._json(200, handler(payload))
        except RuntimeError as exc:
            self._json(400, {"error": str(exc)})
        except Exception as exc:
            traceback.print_exc()
            self._json(500, {"error": f"{type(exc).__name__}: {exc}"})


def watch_interface(name: str, grace: int = 90) -> None:
    """Tailscale のコンテナとネットワークを共有しているとき用（おたより工房と同じ）。

    相手のコンテナが起動し直すと、こちらは古いネットワークに取り残されて外から届かなくなる。
    そのネットワークの tailscale0 が grace 秒消えたままなら、自分を終わらせる。
    restart: unless-stopped で起こし直されると、相手の新しいネットワークに入り直す。
    """
    import time

    def loop():
        missing = 0
        while True:
            time.sleep(10)
            missing = 0 if os.path.exists(f"/sys/class/net/{name}") else missing + 10
            if missing >= grace:
                print(f"{name} が {grace} 秒見つかりません。ネットワークに入り直すため終了します。", flush=True)
                os._exit(3)
    threading.Thread(target=loop, daemon=True).start()


def main():
    parser = argparse.ArgumentParser(description="おたより自由帳")
    parser.add_argument("--port", type=int, default=8788)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--no-open", action="store_true", help="ブラウザを開かない")
    args = parser.parse_args()

    DATA.mkdir(exist_ok=True)
    url = f"http://{args.host}:{args.port}/"
    if os.environ.get("OTAYORI_WATCH_IFACE"):
        watch_interface(os.environ["OTAYORI_WATCH_IFACE"])
    try:
        get_client()
        print("Claude への接続: 準備できています")
    except RuntimeError as exc:
        print(f"Claude への接続: まだです。{exc}")

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"おたより自由帳 {url}  (止めるには Ctrl+C)")
    if not args.no_open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n終了します。")
        server.shutdown()


if __name__ == "__main__":
    main()
