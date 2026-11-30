import json
import os
import signal
import socket
import socketserver
import subprocess
import sys
from contextlib import contextmanager
from email import policy
from email.parser import BytesParser
from html.parser import HTMLParser
from queue import Queue
from threading import Thread
from time import monotonic, sleep
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit
from urllib.request import ProxyHandler, Request, build_opener


FRONTEND = "http://localhost:4002"
RECIPIENT = "recovery@fixture.test"
ACCOUNT = {"username": "mailfixture", "email": RECIPIENT, "password": "FixtureMailPass1234"}
NEW_PASSWORD = "FixtureNewMailPass1234"


class Inbox(socketserver.StreamRequestHandler):
    def handle(self):
        self.request.settimeout(10)
        self.reply(b"220 fixture.test SMTP")
        recipient_allowed = False
        lines = None
        while line := self.rfile.readline(16384):
            if lines is not None:
                if line == b".\r\n":
                    self.server.inbox.put(b"".join(lines))
                    self.reply(b"250 accepted")
                    lines = None
                    recipient_allowed = False
                else:
                    lines.append(line[1:] if line.startswith(b"..") else line)
                continue

            command = line.strip().upper()
            if command.startswith((b"EHLO ", b"HELO ", b"MAIL FROM:")):
                self.reply(b"250 fixture.test")
            elif command.startswith(b"RCPT TO:"):
                recipients = getattr(self.server, "recipients", (RECIPIENT,))
                recipient_allowed = any(command == b"RCPT TO:<" + address.upper().encode() + b">" for address in recipients)
                self.reply(b"250 accepted" if recipient_allowed else b"550 fixture recipient only")
            elif command == b"DATA" and recipient_allowed:
                lines = []
                self.reply(b"354 end with a dot")
            elif command == b"QUIT":
                self.reply(b"221 bye")
                return
            else:
                self.reply(b"503 unexpected command")

    def reply(self, line):
        self.wfile.write(line + b"\r\n")


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.urls.extend(value for key, value in attrs if key == "href" and value)


def mail_token(inbox, route, recipient=RECIPIENT):
    message = BytesParser(policy=policy.default).parsebytes(inbox.get(timeout=20))
    assert message["To"].addresses[0].addr_spec == recipient
    parser = Links()
    parser.feed(message.get_body(preferencelist=("html",)).get_content())
    assert len(parser.urls) == 1, "expected one recovery link"
    link = urlsplit(parser.urls[0])
    assert f"{link.scheme}://{link.netloc}" == FRONTEND and link.path == route, "invalid recovery destination"
    tokens = parse_qs(link.query).get("token", [])
    assert len(tokens) == 1 and tokens[0], "no token in recovery link"
    return tokens[0]


def api_client(origin):
    opener = build_opener(ProxyHandler({}))

    def request(method, path, expected, *, payload=None, token=None, extra_headers=None):
        headers = dict(extra_headers or {})
        if payload is not None:
            headers["Content-Type"] = "application/json"
        if token:
            headers["Authorization"] = "Bearer " + token
        data = json.dumps(payload).encode() if payload is not None else None
        try:
            response = opener.open(Request(origin + path, data, headers, method=method), timeout=4)
        except HTTPError as error:
            response = error
        with response:
            assert response.status == expected, (method, path, response.status, expected)
            return json.load(response)

    return request


@contextmanager
def isolated_api(command, origin, log_path, smtp_port, registration):
    # Refuse to send test account operations to another process using the selected port.
    destination = urlsplit(origin)
    assert destination.scheme == "http" and destination.hostname == "127.0.0.1" and destination.port
    with socket.socket() as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        probe.bind(("127.0.0.1", destination.port))

    env = {
        **os.environ,
        "Modules__Studio__RegistrationEnabled": str(registration).lower(),
        "Modules__Studio__RequireEmailVerification": "true",
        "Modules__Studio__PublicBaseUrl": FRONTEND,
        "Modules__Studio__DispatcherIntervalSeconds": "5",
        "Modules__Studio__Smtp__Host": "127.0.0.1",
        "Modules__Studio__Smtp__Security": "None",
        "Modules__Studio__Smtp__Port": str(smtp_port),
        "Modules__Studio__Smtp__From": "studio@fixture.test",
        "Modules__Studio__Smtp__Username": "",
        "Modules__Studio__Smtp__Password": "",
    }
    with open(log_path, "ab") as log:
        host = subprocess.Popen(command, env=env, stdout=log, stderr=log, start_new_session=True)
        try:
            request = api_client(origin)
            deadline = monotonic() + 20
            while monotonic() < deadline and host.poll() is None:
                try:
                    request("GET", "/api/health", 200)
                except (URLError, TimeoutError):
                    sleep(0.2)
                else:
                    break
            else:
                raise RuntimeError("test API did not become ready")
            yield request
        finally:
            if host.poll() is None:
                os.killpg(host.pid, signal.SIGTERM)
            try:
                host.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(host.pid, signal.SIGKILL)
                host.wait()


def check(origin, log_path, command):
    with socketserver.ThreadingTCPServer(("127.0.0.1", 0), Inbox) as smtp:
        smtp.inbox = Queue()
        thread = Thread(target=smtp.serve_forever, daemon=True)
        thread.start()
        try:
            with isolated_api(command, origin, log_path, smtp.server_address[1], registration=False) as request:
                config = request("GET", "/api/studio/auth/config", 200)
                assert config["registration_enabled"] is False and config["mail_configured"] is True
                denied = request("POST", "/api/studio/auth/register", 403, payload=ACCOUNT)
                assert denied["code"] == "registration_disabled" and smtp.inbox.empty()
            print("PASS closed registration with SMTP configured", flush=True)

            with isolated_api(command, origin, log_path, smtp.server_address[1], registration=True) as request:
                auth = "/api/studio/auth/"
                session = {"identifier": ACCOUNT["username"], "password": ACCOUNT["password"]}
                registration = request("POST", auth + "register", 201, payload=ACCOUNT)
                assert registration["requires_verification"] and registration.get("token") is None
                assert request("POST", auth + "login", 403, payload=session)["code"] == "email_unverified"
                first_token = mail_token(smtp.inbox, "/verify-email")
                request("POST", auth + "resend-verification", 200, payload={"email": "unknown@fixture.test"})
                assert smtp.inbox.empty(), "unknown resend must not emit mail"
                request("POST", auth + "resend-verification", 200, payload={"email": RECIPIENT})
                assert request("POST", auth + "verify-email", 400, payload={"token": first_token})["code"] == "invalid_token"
                verification = {"token": mail_token(smtp.inbox, "/verify-email")}
                request("POST", auth + "verify-email", 200, payload=verification)
                assert request("POST", auth + "verify-email", 400, payload=verification)["code"] == "invalid_token"
                bearer = request("POST", auth + "login", 200, payload=session)["token"]
                print("PASS SMTP delivery, anonymous resend, token replacement, gated login and consumed token", flush=True)

                request("POST", auth + "forgot-password", 200, payload={"email": RECIPIENT})
                reset = {"token": mail_token(smtp.inbox, "/reset-password"), "new_password": NEW_PASSWORD}
                request("POST", auth + "reset-password", 200, payload=reset)
                assert request("POST", auth + "reset-password", 400, payload=reset)["code"] == "invalid_token"
                request("GET", "/api/studio/user/profile", 401, token=bearer)
                request("POST", auth + "login", 401, payload=session)
                request("POST", auth + "login", 200, payload={**session, "password": NEW_PASSWORD})
                print("PASS SMTP password reset, consumed token, new password and revoked session", flush=True)
        finally:
            smtp.shutdown()
            thread.join()


if __name__ == "__main__":
    check(sys.argv[1], sys.argv[2], sys.argv[3:])
