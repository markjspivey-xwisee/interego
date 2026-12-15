import json, tempfile, unittest
from pathlib import Path
import learn, worker, main, relay, dynamics


def timepoint(m):
    return f'2026-12-01T10:{m:02d}:00.000Z'


def event(i, project='Interego'):
    return dict(id='opaque-key-'+str(i),ts=timepoint(i),app='GitHub',project=project,action='Commit',outcome=None)


def collect(rows,n=22):
    return dict(asOf=timepoint(n),rows=rows,errors=[],coverage={'GitHub':len(rows)},cache=[])


def packet(state,cid='first'):
    pod='https://example.net/me/'
    url=pod+cid+'.ttl'
    head=dict(urn=relay.GRAPH,podUrl=pod,forked=False)
    desc=None
    if state:
        head.update(head=dict(cid=cid,descriptorUrl=url))
        desc=dict(url=url,authorship=dict(authorshipVerified=True,contentBinding='bound',signedBy='did:ex:host',descriptorBinding={'bound':True}),
                  graph=dict(content=relay.graph_text(state),encrypted=True))
    else:head.update(message=relay.ABSENT)
    return dict(op='head',status=dict(userId='me',pod=pod,sessionAgent=dict(did='did:ex:host')),head=head,descriptor=desc)


class Integration(unittest.TestCase):
    def setUp(self):
        self.folder=Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.batch=collect([event(i) for i in [4,5,6,8]]+[event(9,'Meridian')])
        self.state=learn.fit(None,self.batch)

    def test_no_backfill_credit_or_duplicate_count(self):
        more=collect([event(7)]*2+[event(9,'Meridian')],23)
        b=learn.fit(self.state,more,timepoint(22))
        self.assertEqual(b['count'],6)
        self.assertEqual(b['forward']['tested'],0)
        self.assertIs(b,learn.fit(b,more))
        self.assertEqual(b['model'],dynamics.train(learn.restore(b))['model'])
        self.assertNotIn('opaque-key-',relay.pack(b))

    def test_live_predict_before_learn_and_restart(self):
        b=learn.fit(self.state,collect([event(24)],25),timepoint(23))
        self.assertEqual(b['forward']['tested'],1)
        self.assertEqual(b['forward']['correct'],int(self.state['prediction']['project'][0]['label']=='Interego'))
        self.assertEqual(b['fit_method'],'incremental')
        self.assertEqual(b['model'],dynamics.train(learn.restore(b))['model'])
        c=learn.fit(self.state,collect([event(24)],27),timepoint(25))
        self.assertEqual(c['forward']['tested'],0)

    def test_partial_failure_does_not_write(self):
        h=packet(None)
        initial=worker.handle(self.folder,h)
        bad=dict(self.batch,errors=['failed'])
        r=worker.handle(self.folder,dict(op='prepare',owner=initial['owner'],status=h['status'],cid=None,batch=bad))
        self.assertTrue(r['blocked'])
        self.assertFalse(list(self.folder.iterdir()))

    def test_idempotent_confirm_recovery_and_tamper(self):
        h=packet(None)
        initial=worker.handle(self.folder,h)
        prep=dict(op='prepare',owner=initial['owner'],status=h['status'],cid=None,batch=self.batch)
        p=worker.handle(self.folder,prep)
        self.assertEqual(p['digest'],relay.digest(self.state))
        self.assertEqual(p['args']['visibility'],'private')
        with self.assertRaises(ValueError):worker.handle(self.folder,prep)
        self.assertEqual(worker.handle(self.folder,dict(h,poll=True)),{'waiting':True})
        with self.assertRaises(ValueError):worker.handle(self.folder,packet(dict(self.state,revision=2)))
        self.assertFalse((self.folder/'confirmed.json').exists())
        h=packet(self.state)
        worker.handle(self.folder,h)
        self.assertEqual(worker.load_state(self.folder),self.state)
        worker.handle(self.folder,h)
        with self.assertRaises(ValueError):worker.handle(self.folder,packet(self.state,'other'))
        with self.assertRaises(ValueError):worker.handle(self.folder,packet(None))

    def test_whitelist(self):
        for e in [dict(event(8),name='private'),dict(event(8),project='unapproved'),
                  dict(event(8),action='Shell'),event(55)]:
            with self.assertRaises(ValueError):learn.fit(None,collect([e]))

    def test_no_source_keys_in_export(self):
        worker.handle(self.folder,packet(self.state))
        html=main.page(self.folder,True)
        self.assertNotIn(b'__BOOT__',html)
        self.assertNotIn(b'opaque-key-',html)
        self.assertNotIn(learn.restore(self.state)[0]['id'].encode(),html)
        self.assertEqual(main.invoke(self.folder,'work_state',{})['count'],5)
        with self.assertRaises(ValueError):main.invoke(self.folder,'work_run',{})

if __name__=='__main__':unittest.main()
