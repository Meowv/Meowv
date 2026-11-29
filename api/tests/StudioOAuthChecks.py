import json
import os
import signal
import socket
import subprocess
import struct
import sys
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def check(work):
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        origin = f"http://127.0.0.1:{listener.getsockname()[1]}"

    env = {
        **os.environ,
        "ConnectionStrings__DefaultConnection": f"Data Source={work / 'studio.db'}",
        "Security__BootstrapToken": "a" * 64,
        "Modules__Studio__RegistrationEnabled": "true",
        "Modules__Studio__RequireEmailVerification": "false",
        "Modules__Studio__PublicBaseUrl": origin,
        "Modules__Studio__OAuth__GitHub__ClientId": "fixture-github",
        "Modules__Studio__OAuth__GitHub__ClientSecret": "fixture-secret",
        "Modules__Studio__OAuth__Google__ClientId": "fixture-google",
        "Modules__Studio__OAuth__Google__ClientSecret": "fixture-secret",
    }
    opener = build_opener(ProxyHandler({}), NoRedirect())
    partition = "192.0.2.21"
    api = "/api/studio"

    def request(method, path, expected, body=None, bearer=None):
        headers = {"X-Forwarded-For": partition}
        data = None
        if body is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(body).encode()
        if bearer:
            headers["Authorization"] = "Bearer " + bearer
        try:
            response = opener.open(Request(origin + path, data=data, headers=headers, method=method), timeout=8)
        except HTTPError as error:
            response = error
        with response:
            assert response.status == expected, (method, urlsplit(path).path, response.status, expected)
            if expected == 302:
                return response.headers.get("Location")
            if response.headers.get_content_type() == "application/json":
                return json.load(response)
            if response.headers.get_content_type() == "image/png":
                return response.read()
            return None

    def begin(provider, bearer=None):
        base = "/auth/external" if bearer is None else "/user/login-methods"
        response = request("POST", f"{api}{base}/{provider}/start", 200, bearer=bearer)
        url = urlsplit(response["authorizationUrl"])
        query = parse_qs(url.query)
        assert url.scheme == "https" and url.hostname == ("github.com" if provider == "github" else "accounts.google.com")
        assert query["state"] == [response["state"]] and query["code_challenge_method"] == ["S256"]
        assert len(query["code_challenge"][0]) == 43
        assert query["redirect_uri"] == [f"{origin}{api}/auth/external/{provider}/callback"]
        return {key: response[key] for key in ("state", "proof")}

    def callback(provider, attempt, code="fixture-code"):
        query = {"state": attempt["state"]}
        if code is not None:
            query["code"] = code
        dest = request("GET", f"{api}/auth/external/{provider}/callback?{urlencode(query)}", 302)
        assert dest.startswith(origin + "/oauth-return")
        assert "proof" not in dest and "code" not in dest
        return dest

    complete = api + "/auth/external/complete"
    finish_link = api + "/user/login-methods/complete"
    methods = api + "/user/login-methods"
    with (work / "api.log").open("wb") as log:
        process = subprocess.Popen(
            ["dotnet", str(work / "bin/Release/net10.0/Fixture.dll"), "--contentRoot", str(work), "--urls", origin],
            env=env, stdout=log, stderr=log, start_new_session=True,
        )
        try:
            deadline = time.monotonic() + 20
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    raise RuntimeError("OAuth fixture API exited before startup")
                try:
                    request("GET", "/fixture-ready", 200)
                    break
                except (URLError, TimeoutError):
                    time.sleep(0.2)
            else:
                raise RuntimeError("OAuth fixture API did not become ready")

            assert request("GET", api + "/auth/external", 200)["providers"] == ["github", "google"]
            first = begin("github")
            assert callback("google", first) == origin + "/oauth-return"
            assert "state=" in callback("github", first)
            assert request("POST", complete, 400, {**first, "proof": "0" * 64})["code"] == "oauth_expired"
            github = request("POST", complete, 200, first)
            assert github["user"]["email"] == "shared@fixture.test"
            assert request("POST", complete, 400, first)["code"] == "oauth_expired"
            token = github["token"]
            assert request("GET", methods, 200, bearer=token)["passwordAvailable"] is False
            assert request("DELETE", methods + "/github", 409, bearer=token)["code"] == "last_login_method"
            print("PASS GitHub first sign-in, PKCE, browser proof, replay, and last-method protection", flush=True)

            partition = "192.0.2.22"
            duplicate = begin("google")
            callback("google", duplicate)
            assert request("POST", complete, 409, duplicate)["code"] == "conflict"
            request("POST", api + "/user/password", 200, {"current_password": "", "new_password": "SafeFixturePass12"}, token)
            second_session = request("POST", api + "/auth/login", 200, {
                "identifier": "shared@fixture.test", "password": "SafeFixturePass12",
            })["token"]
            link = begin("google", token)
            callback("google", link)
            assert request("POST", finish_link, 400, link, second_session)["code"] == "oauth_expired"
            request("POST", finish_link, 204, link, token)
            assert [item["provider"] for item in request("GET", methods, 200, bearer=token)["identities"]] == ["github", "google"]
            request("GET", methods, 401)
            request("DELETE", methods + "/github", 204, bearer=token)
            github_link = begin("github", token)
            callback("github", github_link)
            request("POST", finish_link, 204, github_link, token)

            partition = "192.0.2.23"
            resumed = begin("google")
            callback("google", resumed)
            assert request("POST", complete, 200, resumed)["user"]["id"] == github["user"]["id"]
            cancelled = begin("google")
            callback("google", cancelled, code=None)
            assert request("POST", complete, 400, cancelled)["code"] == "oauth_cancelled"
            google_new = begin("google")
            callback("google", google_new, code="fixture-google-new")
            created = request("POST", complete, 200, google_new)["user"]
            assert created["email"] == "new@fixture.test" and created["id"] != github["user"]["id"]
            expired = begin("github")
            request("POST", "/fixture-expire", 200)
            assert callback("github", expired) == origin + "/oauth-return"
            assert request("POST", complete, 400, expired)["code"] == "oauth_expired"
            print("PASS Google existing-email isolation, session-bound link, sign-in, cancellation and unlink", flush=True)

            partition = "192.0.2.24"
            def favicon(host):
                body = request("GET", api + "/favicon?" + urlencode({"url": "https://" + host, "size": 64}), 200)
                return struct.unpack_from(">II", body, 16)

            assert favicon("direct.fixture.test") == (48, 48)
            assert favicon("manifest.fixture.test") == (64, 64)
            print("PASS fixed-icon short fallback, favicon.ico, HTML and manifest discovery, and private link rejection", flush=True)
            weather = api + "/weather"
            weibo = api + "/trending/weibo"
            latest = request("GET", weather, 200)
            trends = request("GET", weibo, 200)
            assert latest["stale"] is False and trends["stale"] is False
            assert request("GET", api + "/trending/github?language=python", 200)["period"] == "weekly"
            request("POST", "/fixture-provider-outage", 200)
            assert request("GET", weather, 200)["stale"] is True
            assert request("GET", weibo, 200)["stale"] is True
            assert request("GET", weather + "?city=ColdFixture", 502)["code"] == "weather_unavailable"
            request("POST", "/fixture-provider-recover", 200)
            assert request("GET", weather, 200)["stale"] is False
            assert request("GET", weibo, 200)["stale"] is False
            print("PASS GitHub daily fallback, server-side stale samples, cold outage and recovery", flush=True)
        finally:
            if process.poll() is None:
                os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()


if __name__ == "__main__":
    check(Path(sys.argv[1]))
