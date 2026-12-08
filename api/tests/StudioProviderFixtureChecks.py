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
from urllib.parse import urlencode, urlsplit
from urllib.request import ProxyHandler, Request, build_opener


def check(work):
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        origin = f"http://127.0.0.1:{listener.getsockname()[1]}"

    env = {
        **os.environ,
        "ConnectionStrings__DefaultConnection": f"Data Source={work / 'studio.db'}",
        "Security__BootstrapToken": "a" * 64,
    }
    opener = build_opener(ProxyHandler({}))
    api = "/api/studio"

    def request(method, path, expected):
        try:
            response = opener.open(Request(origin + path, method=method), timeout=8)
        except HTTPError as error:
            response = error
        with response:
            assert response.status == expected, (method, urlsplit(path).path, response.status, expected)
            content_type = response.headers.get_content_type()
            if content_type == "application/json":
                return json.load(response)
            if content_type == "image/png":
                return response.read()
            return None

    with (work / "api.log").open("wb") as log:
        process = subprocess.Popen(
            ["dotnet", str(work / "bin/Release/net10.0/Fixture.dll"), "--contentRoot", str(work), "--urls", origin],
            env=env, stdout=log, stderr=log, start_new_session=True,
        )
        try:
            deadline = time.monotonic() + 20
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    raise RuntimeError("Provider fixture API exited before startup")
                try:
                    request("GET", "/fixture-ready", 200)
                    break
                except (URLError, TimeoutError):
                    time.sleep(0.2)
            else:
                raise RuntimeError("Provider fixture API did not become ready")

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
            assert latest["schemaVersion"] == 2 and latest["isDay"] is True
            assert latest["location"]["source"] == "fallback" and latest["location"]["timezone"] == "Asia/Shanghai"
            assert latest["hourly"][0]["temperature"] == 19 and latest["hourly"][1].get("temperature") is None
            assert [day["date"] for day in latest["daily"]] == ["2026-11-29", "2026-11-30"]
            assert latest["windGusts"] == 8.5 and latest["visibility"] == 8500 and latest["dewPoint"] == 10
            assert latest["hourly"][0]["windSpeed"] == 6.3 and latest["hourly"][0]["windDirection"] == 40
            assert latest["hourly"][1].get("windSpeed") is None
            assert latest["daily"][1]["windGustsMax"] == 12
            assert latest["airQuality"]["aqi"] == 42 and latest["airQuality"]["standard"] == "US"
            fahrenheit = request("GET", weather + "?unit=F", 200)
            assert abs(fahrenheit["hourly"][0]["temperature"] - 66.2) < 0.001
            assert abs(fahrenheit["daily"][1]["low"] - 53.6) < 0.001
            assert abs(fahrenheit["dewPoint"] - 50) < 0.001
            assert abs(fahrenheit["hourly"][0]["feelsLike"] - 62.6) < 0.001
            assert fahrenheit["hourly"][0]["windSpeed"] == 6.3 and fahrenheit["visibility"] == 8500
            assert fahrenheit["airQuality"]["aqi"] == 42
            assert request("GET", weather, 200)["hourly"][0]["temperature"] == 19
            request("POST", "/fixture-provider-outage", 200)
            stale_weather = request("GET", weather, 200)
            assert stale_weather["stale"] is True and stale_weather["airQuality"]["stale"] is True
            assert request("GET", weibo, 200)["stale"] is True
            assert request("GET", weather + "?city=ColdFixture", 502)["code"] == "weather_unavailable"
            request("POST", "/fixture-provider-recover", 200)
            assert request("GET", weather, 200)["stale"] is False
            assert request("GET", weibo, 200)["stale"] is False
            print("PASS server-side stale samples, cold outage and recovery", flush=True)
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
