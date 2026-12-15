"""Local-only checks. The attestation report is a simulated connector response."""
import base64
from copy import deepcopy
import hashlib
import unittest
import zlib

if __package__:
    from . import relay as r
else:
    import relay as r


POD = "http://pod.example.invalid:3000/pods/test-owner/"
USER = "test-owner"
SIGNER = "did:example:owner-agent"
STATUS = dict(userId=USER, pod=POD, sessionAgent=dict(did=SIGNER))
ABSENT = dict(urn=r.GRAPH, podUrl=POD, message=r.ABSENT)
URL = POD + "context-graph-0001.ttl"
CID = "bafktest1"
HEAD = dict(urn=r.GRAPH, podUrl=POD, forked=False, head=dict(cid=CID, descriptorUrl=URL))
STATE = dict(version=1, revision=1, count=10, updated="2026-12-14T12:34:56Z",
             horizon_days=28, sources={"a": 3, "b": 7}, fingerprint="0"*64,
             prediction={"project": [{"label": "Example", "p": .75}],
                         "app": [{"label": "a", "p": .6}],
                         "action": [{"label": "edit", "p": .55}]},
             metrics={"scored": 9, "project": {"model": {"n": 9, "accuracy": .5},
                                               "latent": {"n": 0, "accuracy": None}}},
             ledger=[{"id": hashlib.sha256(str(i).encode()).hexdigest()} for i in range(10)])


def descriptor(text=None):
    if text is None:
        text = r.graph_text(STATE)
    return dict(url=URL,
                graph=dict(url=POD+"graph.trig", encrypted=True, content=text),
                authorship=dict(authorshipVerified=True, contentBinding="bound",
                                descriptorBinding=dict(bound=True), signedBy=SIGNER))


class CheckpointTests(unittest.TestCase):
    def test_absence_requires_exact_message_and_valid_owner(self):
        self.assertEqual(r.incoming(STATUS, ABSENT), (None, None))
        self.assertEqual(r.incoming(STATUS, dict(ABSENT, forked=False, head=None)), (None, None))
        for head in [dict(ABSENT, message="No descriptor: access denied"),
                     dict(ABSENT, forked=True), dict(ABSENT, head={}), dict(ABSENT, urn="urn:other")]:
            with self.assertRaises(r.IntegrityError):
                r.incoming(STATUS, head)
        with self.assertRaises(r.IntegrityError):
            r.incoming(STATUS, ABSENT, descriptor())
        for status in [dict(STATUS, sessionAgent={}), dict(STATUS, userId="another"),
                       dict(STATUS, pod="http://example.invalid/another/")]:
            with self.assertRaises(r.IntegrityError):
                r.incoming(status, ABSENT)

    def test_private_first_write_and_conditional_update(self):
        args = r.publish_args(USER, STATE, None)
        self.assertEqual(args, dict(graph_iri=r.GRAPH, graph_content=r.graph_text(STATE),
                                    visibility="private", sign_authorship=True, pod_name=USER,
                                    modal_status="Asserted"))
        new = dict(STATE, revision=2)
        args = r.publish_args(USER, new, CID)
        self.assertEqual(args["if_match"], CID)
        self.assertIs(args["auto_supersede_prior"], True)
        self.assertEqual(r.incoming(STATUS, HEAD, descriptor(args["graph_content"])), (new, CID))
        for user, s, cid in [(USER, STATE, CID), (USER, new, None), (USER, new, ""),
                             (USER, new, "bad\ncid"), ("owner/other", STATE, None)]:
            with self.assertRaises(r.IntegrityError):
                r.publish_args(user, s, cid)

    def test_realistic_graph_wrapper_and_projection(self):
        body = r.graph_text(STATE)
        self.assertNotIn("ledger", body)
        self.assertNotIn(STATE["ledger"][0]["id"], body)
        self.assertIn('#nextApp> "a"', body)
        self.assertIn('#projectModelAccuracy> 0.5', body)
        self.assertIn('#eventCount> 10', body)
        self.assertEqual(r.graph_text(dict(reversed(list(STATE.items())))), body)
        wrapped = "@prefix t: <urn:test:> .\n<urn:meta> t:date \"today\" .\n"
        wrapped += "<" + r.GRAPH + "> {\n    " + "\n    ".join(body.splitlines()) + "\n}\n"
        self.assertEqual(r.incoming(STATUS, HEAD, descriptor(wrapped)), (STATE, CID))
        for bad in (wrapped.replace(r.GRAPH, "urn:other", 1), wrapped+wrapped,
                    body+"\n"+body, body.replace("> 10 .", "> 11 ."),
                    body.replace(r.digest(STATE), "f"*64)):
            with self.assertRaises(r.IntegrityError):
                r.incoming(STATUS, HEAD, descriptor(bad))

    def test_scope_attestation_and_encryption(self):
        d = descriptor()
        for change in (dict(forked=True), dict(urn="urn:not-this-app"),
                       dict(podUrl=POD + "different/"), dict(head=dict(HEAD["head"], cid=None))):
            with self.assertRaises(r.IntegrityError):
                r.incoming(STATUS, dict(HEAD, **change), d)
        for url in ("http://elsewhere.invalid/graph", POD+"../another/graph", POD+"%2E%2E/target"):
            with self.assertRaises(r.IntegrityError):
                r.incoming(STATUS, dict(HEAD, head=dict(HEAD["head"], descriptorUrl=url)),
                           dict(d, url=url))
        for field, value in (("signedBy", "did:example:other"), ("authorshipVerified", "true"),
                             ("contentBinding", "unbound"), ("descriptorBinding", {"bound": 1})):
            with self.assertRaises(r.IntegrityError):
                r.incoming(STATUS, HEAD, dict(d, authorship={**d["authorship"], field: value}))
        for change in (dict(url=URL+"2"), dict(graph=dict(d["graph"], encrypted=False)),
                       dict(graph=dict(d["graph"], url="https://elsewhere.invalid/graph"))):
            with self.assertRaises(r.IntegrityError):
                r.incoming(STATUS, HEAD, dict(d, **change))

    def test_bounded_decoding_and_encoding(self):
        original = r.graph_text(STATE)
        for data in (b"not zlib", zlib.compress(b"[]"), zlib.compress(b"{}")+b"\0",
                     zlib.compress(b"x"*(r.MAX_STATE+1)),
                     zlib.compress(r.pack(STATE).encode())[:-1]):
            text = original.splitlines()[:-1]
            encoded = base64.urlsafe_b64encode(data).decode()
            text.append(f'{r.ROOT} <{r.NS}state> "{encoded}" .')
            with self.assertRaises(r.IntegrityError):
                r.incoming(STATUS, HEAD, descriptor("\n".join(text)))
        with self.assertRaises(r.IntegrityError):
            r.graph_text(dict(STATE, ledger="x" * r.MAX_STATE))
        with self.assertRaises(r.IntegrityError):
            r.graph_text(dict(STATE, ledger=[hashlib.sha256(str(i).encode()).hexdigest()
                                              for i in range(2000)]))

    def test_bad_state_and_escaped_label(self):
        for key, value in (("count", True), ("revision", 0), ("version", 2),
                           ("updated", "tomorrow"), ("sources", {"bad": -1}),
                           ("prediction", {"app":[{"label":"a","p":1.1}]})):
            with self.assertRaises(r.IntegrityError):
                r.graph_text(dict(STATE, **{key: value}))
        s = deepcopy(STATE)
        s["prediction"]["project"][0]["label"] = 'A" .\n<urn:f> <urn:g> "unicode \u2603'
        data = r.graph_text(s)
        self.assertFalse(any(l.startswith("<urn:f>") for l in data.splitlines()))
        self.assertEqual(r.incoming(STATUS, HEAD, descriptor(data))[0], s)


if __name__ == "__main__":
    unittest.main()
