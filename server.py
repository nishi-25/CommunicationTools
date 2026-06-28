#!/usr/bin/env python3
"""UDS知識ベースの軽量ローカルサーバー(Python標準ライブラリのみ、pipインストール不要)。

静的ファイル配信 + 追加/編集/削除の書き込みAPIを提供する。書き込みは
data/<category>.json に直接反映され、tools/build_bundle.py によるバンドル
再生成も同じプロセス内で自動的に行われる(file://モードでも最新データが
見えるようにするため)。

認証なし・127.0.0.1限定バインドが既定値(個人/チーム向けのローカルツールという
前提のため)。同一オリジンからのみ配信するのでCORS設定は不要。

起動:
    python3 server.py [--port 8765] [--host 127.0.0.1]
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import os
import re
import sys
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

PROJECT_ROOT = Path(__file__).resolve().parent
DATA_DIR = PROJECT_ROOT / "data"

sys.path.insert(0, str(PROJECT_ROOT / "tools"))
from build_bundle import regenerate_bundle, ARRAY_CATEGORIES  # noqa: E402

ARRAY_CATEGORY_SET = set(ARRAY_CATEGORIES)
ALL_CATEGORY_SET = ARRAY_CATEGORY_SET | {"protocols"}

CODE_RE = re.compile(r"^0x[0-9A-Fa-f]+$")

WRITE_LOCK = threading.Lock()


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def read_array_category(category: str) -> list:
    path = DATA_DIR / f"{category}.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def write_array_category(category: str, entries: list) -> None:
    path = DATA_DIR / f"{category}.json"
    tmp_path = path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(entries, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp_path, path)


def read_protocols() -> dict:
    path = DATA_DIR / "protocols.json"
    if not path.exists():
        return {"protocols": [], "comparisonTable": {"columns": [], "rows": []}}
    return json.loads(path.read_text(encoding="utf-8"))


def write_protocols(data: dict) -> None:
    path = DATA_DIR / "protocols.json"
    tmp_path = path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp_path, path)


def read_category_array(category: str) -> list:
    """書き込みAPIから見た「配列」を返す。protocolsだけはprotocols.json内のprotocols配列を指す
    (comparisonTableは別物なので、CRUD対象には含めない)。"""
    if category == "protocols":
        return read_protocols().get("protocols", [])
    return read_array_category(category)


def write_category_array(category: str, entries: list) -> None:
    if category == "protocols":
        data = read_protocols()
        data["protocols"] = entries
        write_protocols(data)
    else:
        write_array_category(category, entries)


class ValidationError(Exception):
    pass


def validate_payload(payload: dict) -> None:
    """個人/チーム向けローカルツールとして、JSONを壊さない程度の最小限の検証のみ行う。"""
    if not isinstance(payload, dict):
        raise ValidationError("リクエストボディはJSONオブジェクトである必要があります。")
    code = payload.get("code")
    if not code or not isinstance(code, str) or not CODE_RE.match(code):
        raise ValidationError("code は '0x' + 16進数 の形式で指定してください(例: 0x22)。")
    if not payload.get("nameEn") and not payload.get("nameJa"):
        raise ValidationError("nameEn または nameJa のいずれかは必須です。")
    if "details" in payload and not isinstance(payload["details"], dict):
        raise ValidationError("details はJSONオブジェクトである必要があります。")


def build_entry(category: str, payload: dict) -> dict:
    code = payload["code"]
    slug = code[2:].lower()
    timestamp = now_iso()
    # entry.category はデータ上は単数形・大文字(SID/NRC/.../PROTOCOL)。
    # store key(URLパス)は protocols(複数形)なのでここだけ特別扱いする。
    category_field = "PROTOCOL" if category == "protocols" else category.upper()
    return {
        "id": f"{category}-{slug}",
        "category": category_field,
        "code": code,
        "codeInt": int(code, 16),
        "nameEn": payload.get("nameEn", ""),
        "nameJa": payload.get("nameJa", ""),
        "description": payload.get("description", ""),
        "tags": payload.get("tags", []),
        "source": payload.get("source", ""),
        "isUserDefined": True,
        "createdAt": timestamp,
        "updatedAt": timestamp,
        "details": payload.get("details", {}),
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "UDSKnowledgeServer/1.0"

    def log_message(self, fmt, *args):  # アクセスログを簡潔にする
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    # ---- ユーティリティ ----
    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length == 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def _safe_static_path(self, url_path: str) -> "Path | None":
        rel = url_path.lstrip("/") or "index.html"
        candidate = (PROJECT_ROOT / rel).resolve()
        try:
            candidate.relative_to(PROJECT_ROOT)
        except ValueError:
            return None
        return candidate

    # ---- GET (静的配信 + 読み取りAPI) ----
    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/"):
            self._handle_api_get(path)
            return

        static_path = self._safe_static_path(path)
        if static_path is None:
            self._send_json(404, {"ok": False, "error": "not_found"})
            return
        if static_path.is_dir():
            static_path = static_path / "index.html"
        if not static_path.exists() or not static_path.is_file():
            self._send_json(404, {"ok": False, "error": "not_found"})
            return

        content_type, _ = mimetypes.guess_type(str(static_path))
        body = static_path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type or "application/octet-stream")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _handle_api_get(self, path: str) -> None:
        parts = [p for p in path.split("/") if p]  # ["api", "<category>", ...]
        if len(parts) < 2 or parts[1] not in ALL_CATEGORY_SET:
            self._send_json(404, {"ok": False, "error": "unknown_category"})
            return
        category = parts[1]
        if category == "protocols":
            self._send_json(200, read_protocols())
        else:
            self._send_json(200, read_array_category(category))

    # ---- POST (新規作成 / 一括import) ----
    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        parts = [p for p in parsed.path.split("/") if p]

        if parts == ["api", "import"]:
            self._handle_import()
            return

        if len(parts) == 2 and parts[0] == "api" and parts[1] in ALL_CATEGORY_SET:
            self._handle_create(parts[1])
            return

        self._send_json(404, {"ok": False, "error": "not_found"})

    def _handle_create(self, category: str) -> None:
        try:
            payload = self._read_json_body()
            validate_payload(payload)
        except (ValidationError, json.JSONDecodeError) as exc:
            self._send_json(400, {"ok": False, "error": "validation_error", "details": str(exc)})
            return

        with WRITE_LOCK:
            entries = read_category_array(category)
            if any(e["code"].lower() == payload["code"].lower() for e in entries):
                self._send_json(
                    400,
                    {"ok": False, "error": "duplicate_code", "details": f"{payload['code']} は既に存在します。"},
                )
                return
            entry = build_entry(category, payload)
            entries.append(entry)
            write_category_array(category, entries)
            regenerate_bundle()

        self._send_json(201, {"ok": True, "entry": entry})

    def _handle_import(self) -> None:
        try:
            payload = self._read_json_body()
        except json.JSONDecodeError as exc:
            self._send_json(400, {"ok": False, "error": "invalid_json", "details": str(exc)})
            return

        mode = payload.get("mode", "merge")
        data = payload.get("data", {})
        counts: dict = {}

        with WRITE_LOCK:
            for category in ARRAY_CATEGORY_SET:
                incoming = data.get(category)
                if incoming is None:
                    continue
                if mode == "replace":
                    merged = incoming
                else:
                    existing = read_array_category(category)
                    existing_ids = {e["id"] for e in existing}
                    merged = existing + [e for e in incoming if e.get("id") not in existing_ids]
                write_array_category(category, merged)
                counts[category] = len(merged)

            if "protocols" in data:
                write_protocols(data["protocols"])
                counts["protocols"] = len(data["protocols"].get("protocols", []))

            regenerate_bundle()

        self._send_json(200, {"ok": True, "counts": counts})

    # ---- PUT (更新) ----
    def do_PUT(self) -> None:
        parsed = urlparse(self.path)
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) != 3 or parts[0] != "api" or parts[1] not in ALL_CATEGORY_SET:
            self._send_json(404, {"ok": False, "error": "not_found"})
            return
        category, entry_id = parts[1], parts[2]

        try:
            payload = self._read_json_body()
        except json.JSONDecodeError as exc:
            self._send_json(400, {"ok": False, "error": "invalid_json", "details": str(exc)})
            return

        with WRITE_LOCK:
            entries = read_category_array(category)
            for i, entry in enumerate(entries):
                if entry["id"] == entry_id:
                    updated = {**entry, **payload}
                    updated["id"] = entry["id"]
                    updated["category"] = entry["category"]
                    updated["createdAt"] = entry["createdAt"]
                    if "code" in payload:
                        updated["codeInt"] = int(payload["code"], 16)
                    updated["updatedAt"] = now_iso()
                    entries[i] = updated
                    write_category_array(category, entries)
                    regenerate_bundle()
                    self._send_json(200, {"ok": True, "entry": updated})
                    return

        self._send_json(404, {"ok": False, "error": "not_found"})

    # ---- DELETE ----
    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) != 3 or parts[0] != "api" or parts[1] not in ALL_CATEGORY_SET:
            self._send_json(404, {"ok": False, "error": "not_found"})
            return
        category, entry_id = parts[1], parts[2]

        with WRITE_LOCK:
            entries = read_category_array(category)
            filtered = [e for e in entries if e["id"] != entry_id]
            if len(filtered) == len(entries):
                self._send_json(404, {"ok": False, "error": "not_found"})
                return
            write_category_array(category, filtered)
            regenerate_bundle()

        self._send_json(200, {"ok": True, "deletedId": entry_id})


def main() -> None:
    parser = argparse.ArgumentParser(description="UDS Knowledge Base local server")
    parser.add_argument("--host", default="127.0.0.1", help="バインドするホスト(既定: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8765, help="ポート番号(既定: 8765)")
    args = parser.parse_args()

    regenerate_bundle()  # 起動時にも最新化しておく

    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    url = f"http://{args.host}:{args.port}/"
    print(f"UDS Knowledge Base サーバーを起動しました: {url}")
    print("終了するには Ctrl+C を押してください。")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nサーバーを停止しました。")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
