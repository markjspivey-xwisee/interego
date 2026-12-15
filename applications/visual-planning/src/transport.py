"""Small, scoped Interego MCP transport for the optional direct bearer mode.

Uses the relay's session-based Streamable HTTP protocol (2025-11-25). No
credential discovery, OAuth callbacks, redirects, shelling out, or retries of
a publication. The host-mediated path does not require this class.
"""
import http.client
import json
import os
import re
import threading
import time


GRAPH = "urn:graph:interego:visual-planning:v1"
HOST = "relay.interego.xwisee.com"
PATH = "/mcp"
VERSION = "2025-11-25"
TIMEOUT = 25
MAX_BYTES = 2 * 1024 * 1024


class RelayError(RuntimeError):
    """Messages are safe to display. Never include remote text or credentials."""


class _Expired(RelayError):
    pass


def _require(ok, message="Unexpected Interego reply"):
    if not ok:
        raise RelayError(message)


def _object(pairs):
    obj = dict(pairs)
    _require(len(obj) == len(pairs))
    return obj


def _invalid_number(_):
    raise RelayError("Invalid numeric data in Interego reply")


def _json(raw):
    try:
        obj = json.loads(raw, object_pairs_hook=_object, parse_constant=_invalid_number)
    except (ValueError, RecursionError):
        raise RelayError("Malformed Interego JSON") from None
    _require(isinstance(obj, dict))
    return obj


def _events(response, deadline):
    """Yield JSON-RPC messages. Stop reading as soon as the caller has its reply."""
    kind = response.headers.get_content_type()
    _require(kind in ("application/json", "text/event-stream"),
             "Unsupported Interego response format")
    size = response.getheader("Content-Length")
    if size is not None:
        _require(size.isdigit() and len(size) <= 12 and int(size) <= MAX_BYTES,
                 "Interego response exceeds limit")
    budget = MAX_BYTES
    parts = []
    while True:
        _require(time.monotonic() < deadline, "Interego response timed out")
        buf = (response.read1(min(65536, budget + 1)) if kind == "application/json"
               else response.readline(budget + 1))
        budget -= len(buf)
        _require(budget >= 0, "Interego response exceeds limit")
        if not buf:
            break
        if kind == "application/json":
            parts.append(buf)
        else:
            line = buf.rstrip(b"\r\n")
            if not line:
                if parts:
                    yield _json(b"\n".join(parts).decode("utf-8"))
                    parts = []
            elif line.startswith(b"data:") and line[5:].strip():
                parts.append(line[5:].lstrip(b" "))
    if kind == "application/json":
        yield _json(b"".join(parts).decode("utf-8"))


def _content(result):
    _require(result.get("isError", False) is False and
             result.get("resultType", "complete") == "complete",
             "Interego declined the tool call")
    if "structuredContent" in result:
        obj = result["structuredContent"]
    else:
        items = result.get("content")
        _require(isinstance(items, list) and len(items) == 1 and
                 isinstance(items[0], dict) and items[0].get("type") == "text" and
                 isinstance(items[0].get("text"), str))
        obj = _json(items[0]["text"])
    _require(isinstance(obj, dict) and obj and not obj.get("error")
             and obj.get("ok", True) is True, "Interego returned no usable result")
    return obj


def _connect():
    # http.client uses verified TLS and never automatically follows redirects.
    return http.client.HTTPSConnection(HOST, timeout=TIMEOUT)


class Relay:
    """Owner-scoped tool client. Call get_pod_status first on each instance."""

    def __init__(self):
        bearer = os.environ.get("INTEREGO_BEARER", "")
        _require(re.fullmatch(r"[A-Za-z0-9_.+~/-]+=*", bearer) and len(bearer) <= 16384,
                 "Set INTEREGO_BEARER to a valid Interego bearer token")
        self._authorization = "Bearer " + bearer
        self._session = self._version = None
        self._pod = self._user = None
        self._descriptors = set()
        self._lock = threading.RLock()
        self._id = 0

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def close(self):
        with self._lock:
            if self._session:
                try:
                    self._exchange(None)
                except RelayError:
                    pass   # A failed cleanup must not mask a tool result.
            self._session = self._version = None
            self._authorization = None
            self._descriptors.clear()

    def _exchange(self, message):
        _require(self._authorization, "Interego client is closed")
        headers = {"Accept": "application/json, text/event-stream",
                   "Authorization": self._authorization, "Content-Type": "application/json"}
        if self._version:
            headers["MCP-Protocol-Version"] = self._version
        if self._session:
            headers["MCP-Session-Id"] = self._session
        try:
            data = (None if message is None else
                    json.dumps(message, allow_nan=False, separators=(",", ":")).encode("utf-8"))
        except (TypeError, ValueError, RecursionError):
            raise RelayError("Invalid Interego arguments") from None
        _require(data is None or len(data) <= MAX_BYTES, "Interego request exceeds limit")
        deadline = time.monotonic() + TIMEOUT
        conn = _connect()
        try:
            conn.request("DELETE" if message is None else "POST", PATH, data, headers)
            response = conn.getresponse()
            if message is None:
                return
            if response.status == 404 and self._session:
                raise _Expired("Interego session expired")
            if response.status not in (200, 202, 204):
                raise RelayError(f"Interego HTTP {int(response.status)}")
            if "id" not in message:
                _require(response.status in (202, 204), "Interego rejected initialization")
                return
            _require(response.status == 200)
            for obj in _events(response, deadline):
                _require(obj.get("jsonrpc") == "2.0")
                if "id" not in obj and str(obj.get("method", "")).startswith("notifications/"):
                    continue
                _require(type(obj.get("id")) is int and obj["id"] == message["id"] and
                         "method" not in obj, "Mismatched Interego response")
                _require("error" not in obj, "Interego JSON-RPC request failed")
                _require(isinstance(obj.get("result"), dict))
                if message["method"] == "initialize":
                    sid = response.getheader("MCP-Session-Id")
                    _require(sid is None or re.fullmatch(r"[!-~]{1,1024}", sid),
                             "Invalid Interego session")
                    self._session = sid
                return obj["result"]
            raise RelayError("Interego closed the stream without a response")
        except (OSError, http.client.HTTPException, ValueError):
            raise RelayError("Interego connection or response failed") from None
        finally:
            conn.close()

    def _request(self, method, params):
        self._id += 1
        return self._exchange({"jsonrpc": "2.0", "id": self._id,
                               "method": method, "params": params})

    def _initialize(self):
        result = self._request("initialize", {
            "protocolVersion": VERSION, "capabilities": {},
            "clientInfo": {"name": "interego-visual-planning", "version": "1.0.0"}})
        version = result.get("protocolVersion")
        caps = result.get("capabilities")
        _require(version in (VERSION, "2025-06-18", "2025-03-26") and
                 isinstance(caps, dict) and isinstance(caps.get("tools"), dict),
                 "Incompatible Interego MCP server")
        self._version = version
        try:
            self._exchange({"jsonrpc": "2.0", "method": "notifications/initialized"})
        except RelayError:
            self._session = self._version = None
            raise

    def _allowed(self, name, args):
        if name == "get_pod_status":
            return not args
        if not self._pod:
            return False
        if name == "get_current_head":
            return args == {"urn": GRAPH, "pod_url": self._pod}
        if name == "get_descriptor":
            return (set(args) == {"url"} and isinstance(args["url"], str)
                    and args["url"] in self._descriptors)
        if name != "publish_context":
            return False
        fields = {"graph_content", "graph_iri", "visibility", "sign_authorship",
                  "if_match", "auto_supersede_prior", "pod_name", "modal_status"}
        body = args.get("graph_content")
        return (set(args) <= fields and args.get("graph_iri") == GRAPH
                and args.get("visibility") == "private" and args.get("sign_authorship") is True
                and args.get("pod_name") == self._user
                and args.get("modal_status", "Asserted") == "Asserted"
                and isinstance(args.get("auto_supersede_prior", False), bool)
                and isinstance(body, str) and bool(body.strip())
                and ("if_match" not in args or
                     (isinstance(args["if_match"], str) and bool(args["if_match"].strip()))))

    def _validate(self, name, args, data):
        if name == "get_pod_status":
            pod, user = data.get("pod"), data.get("userId")
            _require(isinstance(pod, str) and pod and isinstance(user, str) and user,
                     "Missing Interego pod identity")
            _require(not self._pod or (self._pod, self._user) == (pod, user),
                     "Interego identity changed")
            self._pod, self._user = pod, user
        elif name == "get_current_head":
            _require(data.get("urn") == GRAPH and data.get("podUrl") == self._pod,
                     "Wrong Interego graph or pod")
            head = data.get("head")
            if head is not None:
                _require(isinstance(head, dict) and isinstance(head.get("descriptorUrl"), str)
                         and head["descriptorUrl"].startswith(self._pod)
                         and isinstance(head.get("cid"), str) and head["cid"])
                self._descriptors.add(head["descriptorUrl"])
            else:
                _require(data.get("forked") is True or
                         data.get("message") == "No descriptor on this pod describes the requested urn.",
                         "Indeterminate Interego graph head")
        elif name == "publish_context":
            _require(data.get("published") is True and data.get("visibility") == "private"
                     and data.get("encrypted") is True and type(data.get("recipients")) is int
                     and data.get("recipients") == 1 and isinstance(data.get("descriptorUrl"), str)
                     and data["descriptorUrl"].startswith(self._pod),
                     "Private Interego publication unconfirmed. Check the graph before retrying")
            self._descriptors.add(data["descriptorUrl"])
        elif name == "get_descriptor":
            graph = data.get("graph") if data.get("graph") is not None else data
            _require(data.get("url") == args["url"] and isinstance(graph, dict)
                     and graph.get("encrypted") is True and isinstance(graph.get("content"), str)
                     and graph["content"], "Encrypted Interego graph unavailable")
        return data

    def call(self, name, args):
        """Call one of four tools within the authenticated visual-planning scope."""
        with self._lock:
            _require(type(args) is dict, "Expected Interego arguments")
            args = args.copy()
            _require(self._allowed(name, args), "Interego call outside visual-planning scope")
            for attempt in range(2):
                if not self._version:
                    self._initialize()
                try:
                    result = self._request("tools/call", {"name": name, "arguments": args})
                    return self._validate(name, args, _content(result))
                except _Expired:
                    self._session = self._version = None
                    if attempt or name == "publish_context":
                        raise
