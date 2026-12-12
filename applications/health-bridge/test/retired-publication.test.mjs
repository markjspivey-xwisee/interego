import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, writeFile, readFile, unlink, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { removeRetiredPublication } from '../retired-publication.mjs';
const name=k=>createHash('sha256').update(k).digest('hex')+'.json';
test('only the old published projection is removed; repeat and restore are safe',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'fictional-retired-publication-'));
  const legacy=join(dir,name('atlas:mayya:publication-state:v1'));
  const keep=['owner:fictional','record:fictional','semantic-restriction:fictional'].map(k=>join(dir,name(k)));
  try{
    for(const path of keep)await writeFile(path,'fictional retained');
    await writeFile(legacy,'fictional retired');
    assert.equal(await removeRetiredPublication(dir),'removed');
    assert.equal(await removeRetiredPublication(dir),'absent');
    for(const path of keep)assert.equal(await readFile(path,'utf8'),'fictional retained');
    await writeFile(legacy,'fictional restored former publication');
    assert.equal(await removeRetiredPublication(dir),'removed');
    assert.equal((await readdir(dir)).length,keep.length);
  }finally{
    for(const path of [legacy,...keep])await unlink(path).catch(()=>{});
    await rmdir(dir);
  }
});
