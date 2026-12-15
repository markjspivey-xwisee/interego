"""Exercise the transport only against an in-process loopback server."""
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import threading
import unittest
from unittest.mock import patch

import transport as t


TOKEN = "unit-test-placeholder"
POD = "https://example.invalid/owner/"
DESC = POD + "check.ttl"
OWNER = {"pod": POD, "userId": "owner"}
HEAD = {"urn": t.GRAPH, "pod_url": POD}
WRITE = {"pod_name": "owner", "visibility": "private", "sign_authorship": True,
         "modal_status": "Asserted", "graph_content": "<urn:s> <urn:p> <urn:o> .",
         "graph_iri": t.GRAPH}
RECEIPT = {"encrypted": True, "visibility": "private", "published": True,
           "recipients": 1, "descriptorUrl": DESC}


def structured(obj):
    return {"structuredContent": obj, "content": [{"type": "text", "text": "summary only"}]}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send(self, status, body=b"", kind="application/json", sid=None):
        self.send_response(status)
        if sid:
            self.send_header("MCP-Session-Id", sid)
        if status == 302:
            self.send_header("Location", f"http://127.0.0.1:{self.server.server_port}/other")
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except OSError:
            pass

    def do_DELETE(self):
        self.server.calls.append(("DELETE", self.path, self.headers, {}))
        self.send(204)

    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        method = data["method"]
        self.server.calls.append((method, self.path, self.headers, data))
        if method == "notifications/initialized":
            return self.send(202)
        sid = None
        if method == "initialize":
            result = {"protocolVersion": self.server.version, "capabilities": {"tools": {}},
                      "serverInfo": {"name": "mock", "version": "1"}}
            sid = self.server.session
        elif self.server.answers:
            result = self.server.answers.pop(0)
        else:
            return self.send(500)
        row = {"jsonrpc": "2.0", "id": data.get("id")}
        if isinstance(result, int):
            return self.send(result, TOKEN.encode())
        if isinstance(result, bytes):
            return self.send(200, result)
        if result == "rpc_error":
            row["error"] = {"code": -32602, "message": TOKEN}
        elif result == "wrong_id":
            row.update(id=0, result=structured(OWNER))
        else:
            row["result"] = result
        body = json.dumps(row).encode()
        if self.server.sse:
            body = (b": keepalive\r\n\r\nevent: message\r\n"
                    b'data: {"jsonrpc":"2.0","method":"notifications/message"}\r\n\r\n'
                    b"event: message\r\ndata: " + body.replace(b', "id":', b',\r\ndata: "id":')
                    + b"\r\n\r\n")
            return self.send(200, body, "text/event-stream; charset=utf-8", sid)
        self.send(200, body, sid=sid)


class TransportTest(unittest.TestCase):
    def setUp(self):
        s = self.mock = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        s.calls, s.answers, s.session, s.version, s.sse = [], [], "mock-session", t.VERSION, False
        thread = threading.Thread(target=s.serve_forever, args=(.025,), daemon=True)
        thread.start()
        self.addCleanup(s.server_close)
        self.addCleanup(s.shutdown)
        self.enterContext(patch.dict(os.environ, INTEREGO_BEARER=TOKEN))
        self.enterContext(patch.object(t, "_connect", lambda:
            http.client.HTTPConnection("127.0.0.1", s.server_port, timeout=3)))
        self.client = self.enterContext(t.Relay())

    def owner(self):
        self.mock.answers.append(structured(OWNER))
        self.assertEqual(self.client.call("get_pod_status", {}), OWNER)

    def test_handshake_and_session(self):
        self.owner()
        self.client.close()
        self.assertEqual([m[0] for m in self.mock.calls],
                         ["initialize", "notifications/initialized", "tools/call", "DELETE"])
        for i, (_, path, headers, body) in enumerate(self.mock.calls):
            self.assertEqual(path, "/mcp")
            self.assertTrue(headers.get("Authorization") == "Bearer " + TOKEN)
            self.assertIn("text/event-stream", headers.get("Accept"))
            self.assertIn("application/json", headers.get("Accept"))
            self.assertNotIn(TOKEN, str(body))
            if i:
                self.assertEqual(headers.get("MCP-Session-Id"), self.mock.session)
                self.assertEqual(headers.get("MCP-Protocol-Version"), t.VERSION)
            else:
                self.assertNotIn("MCP-Session-Id", headers)
                self.assertEqual(body["params"]["protocolVersion"], t.VERSION)
        with self.assertRaises(t.RelayError):
            self.client.call("get_pod_status", {})

    def test_stream_and_plaintext_json(self):
        self.mock.sse = True
        self.mock.answers.append({"content": [{"type": "text", "text": json.dumps(OWNER)}]})
        self.assertEqual(self.client.call("get_pod_status", {}), OWNER)
        self.mock.answers.extend([
            structured({"podUrl": POD, "urn": t.GRAPH,
                        "message": "No descriptor on this pod describes the requested urn."}),
            structured(RECEIPT),
            structured({"podUrl": POD, "urn": t.GRAPH, "head": {"descriptorUrl": DESC, "cid": "cid"}}),
            structured({"url": DESC, "graph": {"encrypted": True, "content": "data"}})])
        self.client.call("get_current_head", HEAD)
        self.assertEqual(self.client.call("publish_context", WRITE), RECEIPT)
        self.client.call("get_current_head", HEAD)
        self.assertEqual(self.client.call("get_descriptor", {"url": DESC})["graph"]["content"], "data")
        self.assertEqual(sum(row[0] == "initialize" for row in self.mock.calls), 1)

    def test_bearer_validation(self):
        for token in ("", "wrong\r\nX: leak", "Bearer placeholder", "x" * 20000):
            with patch.dict(os.environ, INTEREGO_BEARER=token), self.assertRaises(t.RelayError):
                t.Relay()
        self.assertFalse(self.mock.calls)

    def test_no_redirect_no_error_echo(self):
        self.owner()
        for result in (302, 401, 403, 500, "rpc_error", "wrong_id",
                       {"isError": True, "content": [{"type": "text", "text": TOKEN}]},
                       {"structuredContent": {"error": TOKEN}},
                       {"content": [{"type": "text", "text": "[]"}]}, {}, b"bad", b"\xff",
                       b'{"jsonrpc":"2.0","id":2,"id":2}'):
            self.mock.answers.append(result)
            before = len(self.mock.calls)
            with self.assertRaises(t.RelayError) as exc:
                self.client.call("get_pod_status", {})
            self.assertNotIn(TOKEN, str(exc.exception))
            self.assertEqual(len(self.mock.calls), before+1)

    def test_scoped_arguments(self):
        with self.assertRaises(t.RelayError):
            self.client.call("publish_context", WRITE)
        self.owner()
        before = len(self.mock.calls)
        for changes in ({"visibility":"public"}, {"visibility":"shared"}, {"share_with":["guest"]},
                        {"sign_authorship":False}, {"sign_authorship":1}, {"if_match":""},
                        {"pod_name":"another"}, {"graph_iri":"urn:other"},
                        {"agent_did":"override"}, {"graph_content":""}, {"modal_status":"Hypothetical"}):
            with self.assertRaises(t.RelayError):
                self.client.call("publish_context", {**WRITE, **changes})
        for tool, args in (("other", {}), ("get_pod_status", {"pod_url":POD}),
                           ("get_descriptor", {"url":DESC}),
                           ("get_current_head", {**HEAD,"urn":"urn:other"})):
            with self.assertRaises(t.RelayError):
                self.client.call(tool, args)
        self.assertEqual(len(self.mock.calls), before)

    def test_session_expiry_safe_retry(self):
        self.owner()
        self.mock.answers.append(404)
        self.owner()
        self.assertEqual(sum(m[0] == "initialize" for m in self.mock.calls), 2)
        self.mock.answers.append(404)
        with self.assertRaises(t.RelayError):
            self.client.call("publish_context", WRITE)
        self.assertEqual(sum(m[3].get("params",{}).get("name") == "publish_context"
                             for m in self.mock.calls), 1)

    def test_invalid_replies(self):
        self.owner()
        for change in ({"published":False}, {"recipients":2}, {"encrypted":False},
                       {"visibility":"shared"}, {"descriptorUrl":None}):
            self.mock.answers.append(structured({**RECEIPT, **change}))
            with self.assertRaises(t.RelayError):
                self.client.call("publish_context", WRITE)
        self.mock.answers.append(structured({**OWNER,"userId":"other"}))
        with self.assertRaises(t.RelayError):
            self.client.call("get_pod_status", {})

    def test_response_limit(self):
        self.owner()
        with patch.object(t, "MAX_BYTES", 512):
            self.mock.answers.append(structured({"pad":"a"*1024}))
            with self.assertRaisesRegex(t.RelayError, "exceeds limit"):
                self.client.call("get_pod_status", {})

    def test_invalid_protocol(self):
        self.mock.version = "unknown"
        with self.assertRaises(t.RelayError):
            self.client.call("get_pod_status", {})
        self.assertEqual(len(self.mock.calls), 1)

    def test_optional_session(self):
        self.mock.session = None
        self.mock.version = "2025-06-18"
        self.owner()
        self.assertNotIn("MCP-Session-Id", self.mock.calls[-1][2])
        self.assertEqual(self.mock.calls[-1][2]["MCP-Protocol-Version"], self.mock.version)


if __name__ == "__main__":
    unittest.main()
