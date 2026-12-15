"""Exercise the real engine and SQLite outbox against an in-memory Interego relay."""
from contextlib import nullcontext
import gc
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import engine
import memory as m


POD = "https://example.invalid/owner/"
DID = "did:example:owner"
STATUS = dict(userId="owner", pod=POD, sessionAgent=dict(did=DID))
ABSENT = dict(urn=m.GRAPH, podUrl=POD, forked=False, head=None,
              message="No descriptor on this pod describes the requested urn.")


def checkpoint(text, cid="cid1"):
    url = POD + cid + ".ttl"
    head = dict(urn=m.GRAPH, podUrl=POD, forked=False, head=dict(descriptorUrl=url, cid=cid))
    descriptor = dict(url=url, graph=dict(encrypted=True, content=text),
                      authorship=dict(authorshipVerified=True, signedBy=DID,
                                      contentBinding="bound", descriptorBinding=dict(bound=True)))
    return head, descriptor


def episode(i=1):
    return dict(id=f"{i:032x}", kind="plan", variant="base", goal="private goal",
                frames=["private pixels"], verified=False, feedback=None, status="completed",
                metrics=dict(probes=0, actions=1), steps=[dict(action="left", residual=.25)])


class RelayDouble:
    def __init__(self):
        self.head, self.desc = ABSENT, None
        self.writes = []
        self.delays = 0
        self.lose_reply = False

    def call(self, name, args):
        if name == "get_pod_status" and args == {}:
            return STATUS
        if name == "get_current_head" and args == dict(pod_url=POD, urn=m.GRAPH):
            if self.writes and self.delays:
                self.delays -= 1
                return ABSENT
            return self.head
        if name == "get_descriptor" and args == dict(url=self.desc["url"]):
            return self.desc
        if name == "publish_context":
            self.writes.append(args)
            self.head, self.desc = checkpoint(args["graph_content"], "cid" + str(len(self.writes)))
            if self.lose_reply:
                raise TimeoutError("Simulated loss of reply after commit")
            return dict(published=True, encrypted=True, visibility="private", recipients=1,
                        descriptorUrl=self.desc["url"])
        raise AssertionError(f"Unexpected call {name}")


class MemoryTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.addCleanup(gc.collect)
        self.relay = RelayDouble()
        self.app = engine.Application(self.root / "state.sqlite")
        self.store = self.app.store

    def test_no_self_verification_or_concurrent_write(self):
        self.store.record(dict(episode(),verified=True,feedback="useful"))
        self.assertFalse(self.store.history()[0]["verified"])
        self.assertIsNone(self.store.history()[0]["feedback"])
        with self.assertRaises(m.IntegrityError):
            self.store.reconcile(dict(STATUS,sessionAgent={}),ABSENT,None)
        self.store.reconcile(STATUS,ABSENT,None)
        self.store.stage(allow_existing=False)
        with self.assertRaises(m.IntegrityError):
            self.store.stage(allow_existing=False)

    def test_only_validated_readback_consumes_stage(self):
        self.store.record(episode())
        with self.assertRaises(m.IntegrityError):
            self.store.stage()
        self.store.reconcile(STATUS, ABSENT, None)
        submitted = self.store.stage()
        body = submitted["graph_content"]
        head, desc = checkpoint(body)
        auth = desc["authorship"]
        other = m.graph_text(dict(m.empty(), revision=1))
        wrong_digest = body.replace(m.digest(m.decode_descriptor(desc)), "0" * 64)
        self.assertNotEqual(body, wrong_digest)
        bad = [
            (dict(head, urn="urn:other"), desc),
            (dict(head, podUrl=POD + "other/"), desc),
            (dict(head, forked=True), desc),
            (head, dict(desc, url=POD + "different.ttl")),
            (head, dict(desc, graph=dict(content=body, encrypted=False))),
            (head, dict(desc, authorship={})),
            (head, dict(desc, authorship=dict(auth, signedBy="did:example:other"))),
            (head, dict(desc, authorship=dict(auth, authorshipVerified="true"))),
            (head, dict(desc, authorship=dict(auth, contentBinding="unknown"))),
            (head, dict(desc, authorship=dict(auth, descriptorBinding=dict(bound=False)))),
            checkpoint(wrong_digest),
            checkpoint(body.replace("stateDigest>", "unknownDigest>")),
            checkpoint(body + "\n" + body),
            checkpoint(other),
        ]
        before = self.store.snapshot()
        for index, (h, d) in enumerate(bad):
            with self.subTest(index=index):
                with self.assertRaises(m.IntegrityError):
                    self.store.reconcile(STATUS, h, d)
                self.assertEqual(self.store.snapshot(), before)
                self.assertFalse(self.store.history()[0]["verified"])
        # Reading the actual head after a wrong response recovers the pending write.
        reopened = m.Store(self.store.file)
        reopened.reconcile(STATUS, head, desc)
        self.assertEqual(reopened.snapshot()[3], 0)
        self.assertTrue(reopened.history()[0]["verified"])
        self.assertIsNone(reopened.stage())

    def test_indeterminate_head_cannot_create_a_checkpoint(self):
        for message in ("", "No descriptor due to insufficient access", ABSENT["message"] + " ?"):
            with self.subTest(message=message), self.assertRaises(m.IntegrityError):
                self.store.reconcile(STATUS, dict(ABSENT, message=message), None)
        self.assertIsNone(self.store.snapshot()[0])

    def test_no_rollback_or_replacement_under_an_existing_cid(self):
        tip = checkpoint(m.graph_text(dict(m.empty(), revision=4)))
        self.store.reconcile(STATUS, *tip)
        self.store.record(episode())
        before = self.store.snapshot()
        for cid, revision in (("cid1", 2), ("cid1", 7), ("cid2", 3), ("cid2", 4)):
            with self.subTest(cid=cid, revision=revision), self.assertRaises(m.IntegrityError):
                self.store.reconcile(STATUS, *checkpoint(m.graph_text(dict(m.empty(), revision=revision)), cid))
        with self.assertRaises(m.IntegrityError):
            self.store.reconcile(STATUS, ABSENT, None)
        with self.assertRaises(m.IntegrityError):
            self.store.reconcile(dict(STATUS, userId="other"), *tip)
        self.assertEqual(self.store.snapshot(), before)
        self.store.reconcile(STATUS, *tip)  # Idempotent read of the original tip.
        self.assertEqual(self.store.snapshot(), before)

    def test_ambiguous_write_is_never_automatically_replayed(self):
        self.store.record(episode())
        self.relay.lose_reply = True
        with self.assertRaises(TimeoutError):
            self.store.sync(self.relay)
        self.assertEqual(self.store.snapshot()[3], 1)
        self.assertFalse(self.store.history()[0]["verified"])
        # A stale read cannot establish either success or failure of the write.
        self.relay.delays = 1
        with self.assertRaises(m.IntegrityError):
            self.store.sync(self.relay)
        reopened = m.Store(self.store.file)
        self.assertEqual(reopened.sync(self.relay, read_only=True)[3], 0)
        self.assertTrue(reopened.history()[0]["verified"])
        reopened.sync(self.relay)
        self.assertEqual(len(self.relay.writes), 1)

    def test_polling_waits_for_readback_before_commit(self):
        self.store.record(episode())
        self.assertEqual(self.store.sync(self.relay, read_only=True)[3], 1)
        self.assertEqual(self.relay.writes, [])
        self.relay.delays = 2
        with patch("memory.time.sleep") as sleep:
            self.assertEqual(self.store.sync(self.relay)[3], 0)
        self.assertEqual(sleep.call_count, 2)
        self.assertEqual(len(self.relay.writes), 1)
        self.assertTrue(self.store.history()[0]["verified"])

    def test_visibility_timeout_leaves_recoverable_outbox(self):
        self.store.record(episode())
        self.relay.delays = 100
        with patch("memory.time.sleep"), self.assertRaises(m.IntegrityError):
            self.store.sync(self.relay)
        self.assertFalse(self.store.history()[0]["verified"])
        self.assertEqual(self.app.status()["pending"], 1)
        self.relay.delays = 0
        self.store.sync(self.relay)
        self.assertEqual(len(self.relay.writes), 1)
        self.assertTrue(self.app.status()["verified"])

    def test_feedback_arriving_after_stage_remains_pending(self):
        self.store.record(episode())
        self.store.reconcile(STATUS, ABSENT, None)
        first = self.store.stage()
        rid = episode()["id"]
        self.store.feedback(rid, "incorrect")
        self.store.feedback(rid, "incorrect")
        self.store.reconcile(STATUS, *checkpoint(first["graph_content"]))
        status = self.app.status()
        self.assertTrue(status["checkpoint_verified"])
        self.assertFalse(status["verified"])
        self.assertEqual(status["pending"], 1)
        self.assertFalse(self.store.history()[0]["verified"])
        second = self.store.stage()
        self.assertEqual(second["if_match"], "cid1")
        self.assertIs(second["auto_supersede_prior"], True)
        self.store.reconcile(STATUS, *checkpoint(second["graph_content"], "cid2"))
        self.assertTrue(self.app.status()["verified"])
        self.assertTrue(self.store.history()[0]["verified"])
        state = self.store.snapshot()[2]
        self.assertEqual(state["episodes"][0]["feedback"], "incorrect")
        self.assertEqual(state["cases"]["base"], dict(rejected=True, samples=0, mean_error_px=0))
        self.assertEqual(state["count"], 1)

    def test_private_planner_round_trip_across_local_databases(self):
        self.enterContext(patch("transport.Relay", side_effect=lambda: nullcontext(self.relay)))
        self.app.connected = True
        goal = "Plan to reach the target. Private note 19745."
        task = dict(tool="visual_run", arguments=dict(goal=goal, seed=13, horizon=2))
        initial = self.app.invoke(task)["episode"]
        self.assertTrue(initial["verified"])
        self.assertFalse(initial["memory_used"])
        self.assertNotIn("frames", initial)
        self.assertNotIn("goal", initial)
        payload, = self.relay.writes
        self.assertEqual(payload, dict(graph_iri=m.GRAPH, graph_content=payload["graph_content"],
                                       pod_name="owner", visibility="private",
                                       sign_authorship=True, modal_status="Asserted"))
        state = m.decode_descriptor(self.relay.desc)
        self.assertEqual(state["cases"]["base"]["samples"], 2)
        for forbidden in (goal, "19745", "data:image", "frames", "goal", "commands"):
            self.assertNotIn(forbidden, m.pack(state))
        another = engine.Application(self.root / "second.sqlite", connected=True)
        restored = another.invoke(dict(tool="visual_status"))
        self.assertEqual(restored["recent"][0]["id"], initial["id"])
        self.assertEqual(len(self.relay.writes), 1)
        repeated = another.invoke(task)["episode"]
        self.assertTrue(repeated["memory_used"])
        self.assertGreater(repeated["metrics"]["risk_penalty"], initial["metrics"]["risk_penalty"])
        self.assertEqual(self.relay.writes[1]["if_match"], "cid1")
        feedback = dict(tool="visual_feedback", arguments=dict(id=repeated["id"], rating="incorrect"))
        self.assertEqual(another.invoke(feedback)["learned_scenarios"]["base"], 0)
        another.invoke(feedback)
        self.assertEqual(len(self.relay.writes), 3)
        reset = self.app.invoke(task)["episode"]
        self.assertFalse(reset["memory_used"])
        self.assertEqual(reset["metrics"]["risk_penalty"], initial["metrics"]["risk_penalty"])

    def test_tracking_feedback_uses_protected_policy_without_exporting_boxes(self):
        images, box = engine.perception.demo(seed=11, steps=4)
        args = dict(goal="Track the object", horizon=1)
        first = self.app.run(args, inputs=(images, box))
        self.assertEqual(first["metrics"]["policy"], "hybrid")
        self.app.invoke(dict(tool="visual_feedback", arguments=dict(id=first["id"], rating="incorrect")))
        second = self.app.run(args, inputs=(images, box))
        self.assertTrue(second["memory_used"])
        self.assertEqual(second["metrics"]["policy"], "protected")
        self.store.sync(self.relay)
        state = m.decode_descriptor(self.relay.desc)
        self.assertTrue(state["cases"]["track"]["rejected"])
        for field in ("box", "camera", "viewport", "frames", "initial_box", "goal", "source"):
            self.assertNotIn(field, m.pack(state))

    def test_history_and_aggregate_limits_are_independent(self):
        for i in range(35):
            self.store.record(episode(i))
        state = self.store.snapshot()[2]
        self.assertEqual((len(self.store.history(100)), len(state["episodes"]), state["count"]),
                         (32, 12, 35))
        self.assertEqual(state["cases"]["base"]["samples"], 35)
        self.assertEqual(state["episodes"][0]["id"], episode(34)["id"])
        with self.assertRaises(ValueError):
            self.store.feedback(episode(0)["id"], "incorrect")
        with self.assertRaises(ValueError):
            self.store.feedback(episode(34)["id"], "other")
        self.assertEqual(self.store.snapshot()[2], state)


if __name__ == "__main__":
    unittest.main()
