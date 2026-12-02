"""HTTP checks against an isolated API and synthetic loopback SMTP inbox."""
import base64
import concurrent.futures
import json
import os
import re
import signal
import socketserver
import sqlite3
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from email import policy
from email.parser import BytesParser
from email.utils import parsedate_to_datetime
from queue import Queue
from threading import Thread
from time import monotonic, sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import ProxyHandler, Request, build_opener


class Inbox(socketserver.StreamRequestHandler):
    def handle(self):
        self.request.settimeout(10)
        self.reply(b"220 fixture.test SMTP")
        body = None
        recipient = b""
        while line := self.rfile.readline(16384):
            if body is not None:
                if line == b".\r\n":
                    self.server.messages.put(b"".join(body))
                    self.reply(b"250 accepted")
                    body = None
                else:
                    body.append(line[1:] if line.startswith(b"..") else line)
                continue
            command = line.strip()
            upper = command.upper()
            if upper.startswith((b"EHLO ", b"HELO ", b"MAIL FROM:")):
                self.reply(b"250 fixture.test")
            elif upper.startswith(b"RCPT TO:"):
                recipient = upper
                self.reply(b"550 fixture rejection" if b"FAIL@" in recipient else b"250 accepted")
            elif upper == b"DATA" and recipient and b"FAIL@" not in recipient:
                body = []
                self.reply(b"354 end with a dot")
            elif upper == b"QUIT":
                self.reply(b"221 bye")
                return
            else:
                self.reply(b"503 unexpected command")

    def reply(self, line):
        self.wfile.write(line + b"\r\n")


def run_checks(base, db_path, command):
    parsed = urlsplit(base)
    assert parsed.scheme == "http" and parsed.hostname == "127.0.0.1" and parsed.port
    admin = os.environ["Security__BootstrapToken"]
    manager = {"X-Api-Bootstrap-Token": admin}

    def send(method, path, expected, *, data=None, raw=None, headers=None, cookie=None, origin=base):
        values = dict(headers or {})
        if method != "GET" and origin is not None:
            values["Origin"] = origin
        if data is not None:
            values["Content-Type"] = "application/json"
            raw = json.dumps(data).encode()
        if cookie:
            values["Cookie"] = cookie
        req = Request(base + path, raw, values, method=method)
        try:
            res = build_opener(ProxyHandler({})).open(req, timeout=15)
        except HTTPError as exc:
            res = exc
        with res:
            assert res.status == expected, (method, path, res.status, expected)
            body = res.read()
            return res.headers, json.loads(body) if res.headers.get_content_type() == "application/json" and body else body

    with socketserver.ThreadingTCPServer(("127.0.0.1", 0), Inbox) as smtp:
        smtp.messages = Queue()
        thread = Thread(target=smtp.serve_forever, daemon=True)
        thread.start()
        env = {
            **os.environ, "Modules__Studio__Enabled": "true", "ConnectionStrings__DefaultConnection": "Data Source=" + db_path,
            "Modules__Studio__Smtp__Host": "127.0.0.1",
            "Modules__Studio__Smtp__Port": str(smtp.server_address[1]),
            "Modules__Studio__Smtp__Security": "None", "Modules__Studio__Smtp__From": "studio@fixture.test",
            "Modules__Studio__Smtp__Username": "", "Modules__Studio__Smtp__Password": "",
        }
        host = subprocess.Popen(command, env=env, start_new_session=True)
        try:
            deadline = monotonic() + 20
            while monotonic() < deadline and host.poll() is None:
                try:
                    send("GET", "/setup", 200)
                    break
                except (URLError, TimeoutError):
                    sleep(0.2)
            else:
                raise RuntimeError("Isolated Studio API failed to start")
            assert "Studio 数据统计".encode() in send("GET", "/setup/", 200)[1]
            stats = "/api/studio/setup/stats"
            send("GET", stats, 401)
            assert send("GET", stats, 200, headers=manager)[1]["users"] == 0
            with sqlite3.connect(db_path) as db:
                db.execute("CREATE TABLE IF NOT EXISTS fixture_shared(value TEXT)")
                db.execute("INSERT INTO fixture_shared VALUES ('other module')")
            email = "user+test@fixture.test"
            challenge = "/api/studio/auth/email/challenges"
            verify = "/api/studio/auth/email/verify"
            send("POST", challenge, 403, data={"email": email}, origin="https://other.fixture.test")

            message_ids = set()

            def read_code(recipient=email):
                msg = BytesParser(policy=policy.default).parsebytes(smtp.messages.get(timeout=3))
                assert msg["To"].addresses[0].addr_spec == recipient
                assert len(msg.get_all("Message-ID", [])) == 1
                message_id = str(msg["Message-ID"])
                assert re.fullmatch(r"<[0-9a-f]{32}@fixture\.test>", message_id)
                assert message_id not in message_ids
                message_ids.add(message_id)
                assert parsedate_to_datetime(str(msg["Date"])).tzinfo is not None
                return re.search(r"(?<!\d)\d{6}(?!\d)", msg.get_body().get_content())[0]

            def advance_cooldown():
                with sqlite3.connect(db_path) as db:
                    db.execute("UPDATE studio_login_challenges SET created_at=?", ((datetime.now(timezone.utc) - timedelta(seconds=70)).isoformat(),))

            first = send("POST", challenge, 202, data={"email": " USER+TEST@fixture.test "})[1]
            first_code = read_code()
            send("POST", challenge, 429, data={"email": email})
            advance_cooldown()
            second = send("POST", challenge, 202, data={"email": email})[1]
            code = read_code()
            send("POST", verify, 400, data={"challengeId": first["challengeId"], "code": first_code})
            attempt = {"challengeId": second["challengeId"], "code": code}
            def verify_once():
                try:
                    return send("POST", verify, 200, data=attempt)
                except AssertionError as error:
                    assert error.args[0][2] == 400
                    return None
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                results = [value for value in pool.map(lambda _: verify_once(), range(2)) if value]
            assert len(results) == 1
            headers, user = results[0]
            token_header = headers["Set-Cookie"]
            for attr in ("httponly", "secure", "samesite=lax"):
                assert attr in token_header.lower()
            cookie = token_header.split(";", 1)[0]
            assert "path=/api/studio" in token_header.lower() and "max-age=2592000" in token_header.lower()
            with sqlite3.connect(db_path) as db:
                columns = {row[1] for row in db.execute("PRAGMA table_info(studio_users)")}
                assert not columns.intersection({"role", "username", "password_hash", "email_verified"})
                assert db.execute("SELECT token_hash FROM studio_sessions").fetchone()[0] != cookie.split("=", 1)[1]
            send("POST", verify, 400, data=attempt)
            assert user["email"] == email and "role" not in user and "username" not in user

            advance_cooldown()
            other = send("POST", challenge, 202, data={"email": email})[1]
            headers2, same = send("POST", verify, 200, data={"challengeId": other["challengeId"], "code": read_code()})
            assert same["id"] == user["id"]
            cookie2 = headers2["Set-Cookie"].split(";", 1)[0]

            layout = "/api/studio/layout"
            prefs = "/api/studio/user/preferences"
            payload = {"layout": {"pages": [[{"id": "one", "title": "One", "type": "link", "url": "https://example.test"}]]}}
            assert send("GET", layout, 200, cookie=cookie)[1]["exists"] is False
            assert send("PUT", layout, 200, data=payload, headers={"If-Match": '"layout-0"'}, cookie=cookie)[1]["revision"] == 1
            assert send("PUT", layout, 409, data=payload, headers={"If-Match": '"layout-0"'}, cookie=cookie2)[1]["current"]["revision"] == 1
            send("PUT", layout, 400, data=payload, headers={"If-Match": "*"}, cookie=cookie2)
            pref = {"preferences": {"language": "zh", "lockIdleTimeout": 300}}
            send("PUT", prefs, 200, data=pref, headers={"If-Match": '"preferences-0"'}, cookie=cookie)
            assert send("PUT", prefs, 409, data=pref, headers={"If-Match": '"preferences-0"'}, cookie=cookie2)[1]["current"]["revision"] == 1

            image = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO87/1sAAAAASUVORK5CYII=")
            image_data = (b'--studio\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\n'
                          b'Content-Type: image/png\r\n\r\n' + image + b'\r\n--studio--\r\n')
            upload = {"Content-Type": "multipart/form-data; boundary=studio"}
            send("POST", "/api/studio/user/avatar", 204, raw=image_data, headers=upload, cookie=cookie)
            assert send("GET", "/api/studio/user/avatar", 200, cookie=cookie2)[1].startswith(b"\x89PNG")
            send("DELETE", "/api/studio/user/avatar", 204, cookie=cookie)
            assert send("GET", "/api/studio/user/profile", 200, cookie=cookie2)[1]["hasCustomAvatar"] is False

            send("POST", "/api/studio/user/background", 200, raw=image_data, headers=upload, cookie=cookie)
            assert send("GET", prefs, 200, cookie=cookie2)[1]["revision"] == 2
            assert send("GET", "/api/studio/user/background", 200, cookie=cookie2)[1] == image

            send("GET", stats, 401, cookie=cookie2)
            send("GET", "/api/studio/user/profile", 401, cookie=cookie2,
                 headers={"X-Studio-User": "00000000-0000-0000-0000-000000000000"})
            _, public = send("POST", "/api/auth/access-code", 200, headers=manager)
            if public.get("accessCode"):
                send("GET", stats, 401, headers={"Authorization": "Bearer " + public["accessCode"]})
            metrics = send("GET", stats, 200, headers=manager)[1]
            assert metrics["users"] == metrics["layoutItems"] == metrics["backgrounds"] == 1
            assert metrics["activeSessions"] == 2
            send("POST", "/api/studio/auth/logout", 204, cookie=cookie)
            send("GET", "/api/studio/user/profile", 401, cookie=cookie)

            advance_cooldown()
            removal = send("POST", "/api/studio/user/account/challenges", 202, cookie=cookie2, headers={"X-Forwarded-For": "192.0.2.3"})[1]
            delete = {"challengeId": removal["challengeId"], "code": read_code()}
            send("POST", verify, 400, data=delete)
            send("DELETE", "/api/studio/user/account", 204, data=delete, cookie=cookie2)
            send("GET", "/api/studio/user/profile", 401, cookie=cookie2)
            assert send("GET", stats, 200, headers=manager)[1]["users"] == 0
            with sqlite3.connect(db_path) as db:
                assert db.execute("SELECT value FROM fixture_shared").fetchone() == ("other module",)
            send("POST", challenge, 503, data={"email": "fail@fixture.test"}, headers={"X-Forwarded-For": "192.0.2.1"})
            guess_email = "guess@fixture.test"
            limit_headers = {"X-Forwarded-For": "192.0.2.8"}
            guess = send("POST", challenge, 202, data={"email": guess_email}, headers=limit_headers)[1]
            right = read_code(guess_email)
            wrong = "000000" if right != "000000" else "999999"
            for _ in range(5):
                send("POST", verify, 400, data={"challengeId": guess["challengeId"], "code": wrong}, headers=limit_headers)
            send("POST", verify, 400, data={"challengeId": guess["challengeId"], "code": right}, headers=limit_headers)
            with sqlite3.connect(db_path) as db:
                assert db.execute("SELECT attempts FROM studio_login_challenges WHERE id=?", (guess["challengeId"],)).fetchone()[0] == 5
            expiry_email = "expired@fixture.test"
            exp = send("POST", challenge, 202, data={"email": expiry_email}, headers=limit_headers)[1]
            right = read_code(expiry_email)
            with sqlite3.connect(db_path) as db:
                db.execute("UPDATE studio_login_challenges SET expires_at='2000-01-01T00:00:00Z' WHERE id=?", (exp["challengeId"],))
            send("POST", verify, 400, data={"challengeId": exp["challengeId"], "code": right}, headers=limit_headers)
            send("GET", "/api/studio/admin/users", 404)
            print("PASS Studio email login, sessions, avatar, versioned sync, account deletion and /setup statistics")
        finally:
            if host.poll() is None:
                os.killpg(host.pid, signal.SIGTERM)
                host.wait(timeout=10)
            smtp.shutdown()
            thread.join(timeout=5)


if __name__ == "__main__":
    run_checks(sys.argv[1], sys.argv[2], sys.argv[3:])
