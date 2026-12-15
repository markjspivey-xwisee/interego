"""Private Interego checkpoint codec for a trusted, authenticated host.

The connector authenticates the session and verifies signatures. This module
checks its structured reports, scope and canonical checkpoint bytes. Caller-
supplied JSON by itself is never proof of authorship. No network or disk I/O.
"""
import base64
import binascii
import hashlib
import hmac
import json
import math
import re
import zlib


GRAPH = "urn:graph:interego:work-model:v1"
NS = "https://markjspivey-xwisee.github.io/interego/applications/work-model/wm#"
ROOT = f"<{GRAPH}#model>"
MAX_GRAPH = 60 * 1024
MAX_STATE = 1024 * 1024
ABSENT = "No descriptor on this pod describes the requested urn."
CODEC = "json+zlib+base64url-v1"


class IntegrityError(ValueError):
    """Stop the sync. Never replace an unreadable checkpoint with an empty one."""


def _check(ok, reason):
    if not ok:
        raise IntegrityError(reason)


def pack(value):
    return json.dumps(value, ensure_ascii=True, allow_nan=False, sort_keys=True,
                      separators=(",", ":"))


def digest(state):
    return hashlib.sha256(pack(state).encode("ascii")).hexdigest()


def _integer(n, lo=0):
    return type(n) is int and lo <= n <= (1 << 53) - 1


def _slug(value):
    return isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,100}", value)


def _cid(value):
    return isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,256}", value)


def _prob(p):
    return type(p) in (int, float) and 0 <= p <= 1 and math.isfinite(p)


def _validate(state):
    _check(isinstance(state, dict) and type(state.get("version")) is int
           and state["version"] == 1, "Unsupported work model checkpoint")
    _check(_integer(state.get("revision"), 1) and _integer(state.get("count")),
           "Invalid work model counters")
    _check(isinstance(state.get("fingerprint"), str)
           and re.fullmatch(r"[a-f0-9]{64}", state["fingerprint"]),
           "Invalid evidence fingerprint")
    _check(isinstance(state.get("updated"), str) and
           re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|\+00:00)",
                        state["updated"]), "Use a UTC checkpoint timestamp")
    sources = state.get("sources")
    _check(isinstance(sources, dict) and len(sources) <= 128 and
           all(isinstance(k, str) and _integer(v) for k, v in sources.items()),
           "Invalid source counts")
    pred, metrics = state.get("prediction"), state.get("metrics")
    _check(isinstance(pred, dict) and isinstance(metrics, dict),
           "Invalid checkpoint summary")
    for field in ("project", "app", "action"):
        choices = pred.get(field, [])
        _check(isinstance(choices, list) and all(
            isinstance(x, dict) and isinstance(x.get("label"), str)
            and 1 <= len(x["label"]) <= 160 and _prob(x.get("p"))
            for x in choices), "Invalid work forecast")
    _check(_integer(metrics.get("scored", 0)), "Invalid evaluation count")


def _projection(state):
    """Only a small inspectable summary goes outside the packed state literal."""
    _validate(state)
    lines = [f"{ROOT} <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <{NS}WorkModel> ."]

    def put(name, value):
        lines.append(f"{ROOT} <{NS}{name}> {pack(value)} .")

    put("codec", CODEC)
    put("revision", state["revision"])
    put("updated", state["updated"])
    put("eventCount", state["count"])
    put("sourceCount", len(state["sources"]))
    put("evidenceDigest", state["fingerprint"])
    put("scored", state["metrics"].get("scored", 0))
    for field in ("project", "app", "action"):
        choices = state["prediction"].get(field)
        if choices:
            best = max(choices, key=lambda x: x["p"])
            put("next" + field.title(), best["label"])
            put("next" + field.title() + "Probability", best["p"])
        results = state["metrics"].get(field)
        if isinstance(results, dict):
            for method in ("model", "frequency", "repeat", "latent"):
                info = results.get(method)
                if isinstance(info, dict) and _prob(info.get("accuracy")):
                    put(field + method.title() + "Accuracy", info["accuracy"])
    put("stateDigest", digest(state))
    return lines


def graph_text(state):
    """Return bare triples. Interego's publish_context wraps the named graph."""
    lines = _projection(state)
    raw = pack(state).encode("ascii")
    _check(len(raw) <= MAX_STATE, "Checkpoint exceeds 1 MiB before compression")
    payload = base64.urlsafe_b64encode(zlib.compress(raw, 9)).decode("ascii")
    lines.append(f'{ROOT} <{NS}state> "{payload}" .')
    graph = "\n".join(lines)
    _check(len(graph) <= MAX_GRAPH,
           "Graph exceeds 60 KiB. Reduce retained history and rebuild the checkpoint")
    return graph


def publish_args(owner, state, cid=None):
    """Publish the caller's exact revision. Use the last verified CID for updates."""
    _check(_slug(owner), "Invalid owner pod")
    _check(cid is None or _cid(cid), "Invalid prior CID")
    body = graph_text(state)
    _check((state["revision"] == 1) == (cid is None),
           "An update requires the current CID and an advanced revision")
    args = dict(graph_iri=GRAPH, graph_content=body, visibility="private",
                sign_authorship=True, pod_name=owner, modal_status="Asserted")
    if cid is not None:
        args.update(if_match=cid, auto_supersede_prior=True)
    return args


def _decode(payload):
    try:
        data = base64.b64decode(payload, altchars=b"-_", validate=True)
        decoder = zlib.decompressobj()
        raw = decoder.decompress(data, MAX_STATE + 1)
        _check(len(raw) <= MAX_STATE and decoder.eof and not decoder.unused_data
               and not decoder.unconsumed_tail, "Invalid or oversized checkpoint")
        state = json.loads(raw.decode("ascii"))
        _check(hmac.compare_digest(raw, pack(state).encode("ascii")),
               "Noncanonical checkpoint bytes")
        return state
    except IntegrityError:
        raise
    except (binascii.Error, zlib.error, UnicodeError, RecursionError, ValueError, TypeError):
        raise IntegrityError("Unreadable checkpoint encoding") from None


def _read(content):
    _check(isinstance(content, str) and len(content) <= MAX_GRAPH + 32768,
           "Invalid graph size")
    # The authenticated relay can supply either bare triples or annotated TriG.
    # Ignore the relay's metadata outside the unique expected named graph.
    lines = [line.strip() for line in content.splitlines() if line.strip()]
    openings = [i for i, line in enumerate(lines) if line.endswith("{")]
    if openings:
        _check(len(openings) == 1 and lines[openings[0]] in
               (f"<{GRAPH}> {{", f"GRAPH <{GRAPH}> {{") and lines[-1] == "}",
               "Unexpected graph envelope")
        lines = lines[openings[0]+1:-1]
    _check(len("\n".join(lines)) <= MAX_GRAPH, "Oversized graph body")
    prefix = f'{ROOT} <{NS}state> "'
    values = [line for line in lines if line.startswith(prefix)]
    _check(len(values) == 1 and values[0].endswith('" .'), "Expected one checkpoint")
    payload = values[0][len(prefix):-3]
    _check(re.fullmatch(r"[A-Za-z0-9_-]+={0,2}", payload), "Unexpected state literal")
    state = _decode(payload)
    # Rebuild the projections and digest instead of trusting unrelated triples.
    # Different zlib versions may encode identical JSON with different bytes.
    _check(sorted(lines) == sorted(_projection(state) + values),
           "Checkpoint summary or digest mismatch")
    return state


def incoming(status, head, descriptor=None):
    """Return (verified checkpoint, CID). Only explicit absence yields (None, None)."""
    _check(isinstance(status, dict) and isinstance(head, dict), "Missing host evidence")
    owner, pod = status.get("userId"), status.get("pod")
    # The real connector reports an internal HTTP pod IRI. It is used only as
    # an identity prefix here, never as an endpoint for a network connection.
    _check(_slug(owner) and isinstance(pod, str) and
           re.fullmatch(r"https?://[A-Za-z0-9.-]+(?::\d+)?/(?:[A-Za-z0-9_-]+/)*"
                        + re.escape(owner) + "/", pod),
           "Invalid authenticated owner pod")
    agent = status.get("sessionAgent")
    _check(isinstance(agent, dict) and isinstance(agent.get("did"), str)
           and agent["did"].startswith("did:"), "Missing authenticated session agent")
    _check(head.get("urn") == GRAPH and head.get("podUrl") == pod
           and head.get("forked", False) is False, "Wrong graph, wrong pod or forked head")
    tip = head.get("head")
    if tip is None:
        _check(head.get("message") == ABSENT and descriptor is None,
               "Indeterminate Interego head")
        return None, None
    _check(head.get("forked") is False and isinstance(tip, dict) and _cid(tip.get("cid"))
           and isinstance(descriptor, dict), "Invalid head or missing descriptor")
    url = tip.get("descriptorUrl")
    _check(isinstance(url, str) and descriptor.get("url") == url and url.startswith(pod)
           and re.fullmatch(r"[A-Za-z0-9._/-]+", url[len(pod):])
           and not {"", ".", ".."}.intersection(url[len(pod):].split("/")),
           "Descriptor URL mismatch")
    auth = descriptor.get("authorship")
    _check(isinstance(auth, dict) and auth.get("authorshipVerified") is True
           and auth.get("contentBinding") == "bound"
           and isinstance(auth.get("descriptorBinding"), dict)
           and auth["descriptorBinding"].get("bound") is True
           and auth.get("signedBy") == agent["did"], "Unverified binding or wrong signer")
    graph = descriptor.get("graph", descriptor)
    _check(isinstance(graph, dict) and graph.get("encrypted") is True,
           "Expected encrypted graph distribution")
    if graph.get("url") is not None:
        _check(isinstance(graph["url"], str) and graph["url"].startswith(pod),
               "Distribution outside the authenticated pod")
    return _read(graph.get("content")), tip["cid"]
