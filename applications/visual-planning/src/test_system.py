"""Exercise a real loopback console and the packaged MCP entry point, offline."""
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import unittest
from unittest.mock import patch

from console_server import Console
from engine import Application


PLAN = dict(goal="Plan a route to the private target", kind="plan", variant="base",
            seed=17, horizon=2, probe_budget=0)


class ConsoleTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.ui = Console(Application(Path(folder.name) / "state.sqlite", connected=False), [])
        server = self.ui.server()
        self.port = server.server_port
        self.origin = "http://127.0.0.1:" + str(self.port)
        thread = Thread(target=server.serve_forever, args=(0.02,), daemon=True)
        thread.start()
        self.addCleanup(thread.join, 3)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)

    def request(self, path, body=None, expected=200, **overrides):
        headers = {"X-Session": self.ui.token, "Origin": self.origin,
                   "Content-Type": "application/json", **overrides}
        raw = json.dumps(body).encode() if body is not None and not isinstance(body, bytes) else body
        conn = HTTPConnection("127.0.0.1", self.port, timeout=30)
        try:
            conn.request("GET" if body is None else "POST", path, raw,
                         {k: v for k, v in headers.items() if v is not None})
            response = conn.getresponse()
            payload = response.read()
            self.assertEqual(response.status, expected, payload[:200])
            self.assertEqual(response.getheader("Cache-Control"), "no-store")
            self.assertEqual(response.getheader("X-Content-Type-Options"), "nosniff")
            self.assertEqual(response.getheader("Referrer-Policy"), "no-referrer")
            self.assertEqual(response.getheader("Cross-Origin-Resource-Policy"), "same-origin")
            if response.headers.get_content_type() == "text/html":
                csp = response.getheader("Content-Security-Policy")
                self.assertIn("frame-ancestors 'none'", csp)
                self.assertIn("connect-src 'self'", csp)
                return payload
            self.assertEqual(response.headers.get_content_type(), "application/json")
            data = json.loads(payload)
            if expected != 200:
                self.assertTrue(data["error"])
            return data
        finally:
            conn.close()

    def test_html_roundtrip_and_offline_isolation(self):
        fragment = '</script><b>fragment</b> & "quoted" \u2028\u0394'
        self.ui.examples = [{"goal": "Sample " + fragment}]
        goal = "Plan a private route " + fragment
        self.request("/api/run", dict(PLAN, goal=goal))

        def decode(page):
            body = page.decode().split("const BOOT=", 1)[1]
            state, end = json.JSONDecoder().raw_decode(body)
            self.assertNotIn("<", body[:end])
            self.assertIn(r"\u003c", body[:end])
            self.assertEqual(state["examples"], self.ui.examples)
            return state

        live = decode(self.request("/", **{"X-Session": None, "Origin": None}))
        self.assertEqual(live["token"], self.ui.token)
        self.assertEqual(live["history"][0]["goal"], goal)
        self.assertEqual(len(live["history"][0]["goal_xy"]), 2)
        self.assertEqual(live, self.request("/api/state"))
        page = self.ui.page(offline=True)
        self.assertNotIn(self.ui.token.encode(), page)
        self.assertNotIn(b"private route", page)
        offline = decode(page)
        self.assertTrue(offline["offline"])
        self.assertEqual(offline["history"], [])
        self.assertEqual(offline["token"], "")

    def test_loopback_session_and_request_validation(self):
        self.request("/", expected=403, Host="other.invalid")
        self.request("/api/state", expected=403, **{"X-Session": None})
        self.request("/api/run", expected=404)
        self.request("/unknown", {}, 404)
        for headers in ({"X-Session": "expired"}, {"Origin": None},
                        {"Origin": "https://other.invalid"}, {"Sec-Fetch-Site": "cross-site"},
                        {"Content-Type": "text/plain"}):
            with self.subTest(headers=headers):
                self.request("/api/run", PLAN, 403, **headers)
        for invalid in (b"{", [], {}, dict(PLAN, seed=-1), dict(PLAN, horizon=True),
                        dict(PLAN, goal="x" * 401), dict(PLAN, unexpected=1)):
            self.request("/api/run", invalid, 400)
        self.request("/api/run", b"", 413)
        self.request("/api/run", b"{}", 413, **{"Content-Length": "16385"})
        self.request("/api/feedback", {"rating": "useful", "id": "0" * 32}, 400)
        self.assertEqual(self.request("/api/state")["history"], [])

    def test_simulation_tracking_abstention_and_feedback(self):
        result = self.request("/api/run", PLAN)
        first = result["history"][0]
        self.assertEqual(first["status"], "completed")
        self.assertEqual(first["language"], "Local commands")
        self.assertFalse(first["verified"])
        self.assertTrue(first["frames"][0].startswith("data:image/png;base64,"))
        self.assertTrue(first["steps"][-1]["alternatives"])
        mirror = self.request("/api/run", dict(PLAN, variant="mirror"))["history"][0]
        self.assertEqual(mirror["status"], "abstained")
        self.assertTrue(mirror["reason"])
        track = self.request("/api/run", {"goal": "Track with the camera"})["history"][0]
        self.assertEqual(track["kind"], "track")
        self.assertEqual(len(track["frames"]), len(track["steps"]))
        for rating in ("useful", "incorrect"):
            feedback = {"id": first["id"], "rating": rating}
            saved = self.request("/api/feedback", feedback)
            self.assertEqual(saved["history"][2]["feedback"], rating)
            self.assertEqual(saved, self.request("/api/feedback", feedback))
        self.assertEqual(saved, self.request("/api/state"))
        self.assertEqual(saved["status"]["episodes"], 3)
        self.assertEqual(saved["status"]["mode"], "local")
        self.assertFalse(saved["status"]["verified"])

    @patch("interface.http.client.HTTPConnection")
    def test_optional_language_adapter(self, model_connection):
        # The already imported HTTPConnection still exercises the real console.
        self.ui.model = "test-model"
        response = model_connection.return_value.getresponse.return_value
        response.status = 200
        proposal = dict(kind="plan", variant="shape", horizon=6, probe_budget=4)
        response.read.return_value = json.dumps({"message": {"content": json.dumps(proposal)}}).encode()
        args = dict(PLAN, kind="auto", variant="clutter")
        state = self.request("/api/run", args)
        model_connection.assert_called_once_with("127.0.0.1", 11434, timeout=60)
        method, route, body, _ = model_connection.return_value.request.call_args.args
        self.assertEqual((method, route), ("POST", "/api/chat"))
        self.assertEqual(json.loads(body)["messages"][-1], {"role": "user", "content": args["goal"]})
        self.assertNotIn(self.ui.token, body)
        self.assertNotIn("data:image/", body)
        run = state["history"][0]
        self.assertEqual(run["language"], "Local LLM")
        for field in ("seed", "horizon", "probe_budget", "variant"):
            self.assertEqual(run[field], args[field])
        response.read.return_value = b"invalid private model response"
        error = self.request("/api/run", args, 400)
        self.assertNotIn("private model response", error["error"])
        self.assertEqual(state, self.request("/api/state"))


class McpTests(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.directory = folder.name

    def exchange(self, *calls):
        version = "2025-06-18"
        requests = [
            dict(id=0, method="tools/list"),
            dict(id=1, method="initialize", params=dict(protocolVersion=version, capabilities={},
                 clientInfo=dict(name="unittest", version="1"))),
            dict(method="notifications/initialized"),
            dict(id=2, method="ping"),
            dict(id=3, method="tools/list"),
        ]
        for i, (name, args) in enumerate(calls, 4):
            requests.append(dict(id=i, method="tools/call", params=dict(name=name, arguments=args)))
        stdin = "".join(json.dumps(dict(r, jsonrpc="2.0")) + "\n" for r in requests)
        env = os.environ.copy()
        env.pop("VISUAL_RELAY_MODE", None)
        env.pop("VISUAL_STATE_DIR", None)
        main = Path(__file__).resolve().with_name("main.py")
        process = subprocess.run([sys.executable, "-B", str(main), "mcp", "--data", self.directory],
                                 input=stdin.encode(), capture_output=True, check=True, env=env, timeout=60)
        self.assertNotIn(PLAN["goal"].encode(), process.stdout)
        self.assertNotIn(b"data:image/", process.stdout)
        replies = [json.loads(line) for line in process.stdout.splitlines()]
        self.assertEqual([r["id"] for r in replies], list(range(4 + len(calls))))
        self.assertTrue(all(r["jsonrpc"] == "2.0" for r in replies))
        self.assertEqual(replies[0]["error"]["code"], -32600)
        self.assertEqual(replies[1]["result"]["protocolVersion"], version)
        self.assertEqual(replies[2]["result"], {})
        tools = replies[3]["result"]["tools"]
        self.assertEqual({t["name"] for t in tools}, {"visual_run", "visual_status", "visual_feedback"})
        self.assertTrue(all(t["inputSchema"]["additionalProperties"] is False for t in tools))
        results = [r["result"] for r in replies[4:]]
        for result in results:
            text = result["content"][0]["text"]
            if result["isError"]:
                self.assertTrue(text)
            else:
                self.assertEqual(json.loads(text), result["structuredContent"])
        return results

    def test_host_calls_recovery_and_restart(self):
        invalid, unknown, good = self.exchange(("visual_run", dict(PLAN, horizon=99)),
                                               ("unknown", {}), ("visual_run", PLAN))
        self.assertTrue(invalid["isError"])
        self.assertTrue(unknown["isError"])
        episode = good["structuredContent"]["episode"]
        self.assertEqual(episode["language"], "LLM host")
        self.assertEqual(episode["status"], "completed")
        self.assertTrue(episode["decisions"])
        self.assertNotIn("frames", episode)
        self.assertNotIn("goal", episode)
        feedback = {"id": episode["id"], "rating": "incorrect"}
        before, saved, after = self.exchange(("visual_status", {}), ("visual_feedback", feedback),
                                             ("visual_status", {}))
        previous = before["structuredContent"]
        self.assertEqual([r["id"] for r in previous["recent"]], [episode["id"]])
        current = after["structuredContent"]["memory"]
        self.assertEqual(current, saved["structuredContent"])
        self.assertEqual(current["pending"], previous["memory"]["pending"] + 1)
        self.assertFalse(current["verified"])


if __name__ == "__main__":
    unittest.main()
