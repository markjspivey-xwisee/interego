import { lstat, realpath, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

// Fixed legacy cache only. Never walk the volume or read a record body.
const DIGEST='771018f6a7ea140051efa6fa3f3f78fffec6c9cd2c1c1ddc0b14ad6815828e65';
export async function removeRetiredPublication(directory){
  if(typeof directory!=='string'||!directory)throw new Error('Missing retired-publication volume directory.');
  const root=resolve(directory);
  if(await realpath(root)!==root)throw new Error('Retired-publication volume must use its canonical path.');
  const target=join(root,DIGEST+'.json');
  try{
    const info=await lstat(target);
    if(!info.isFile()||info.isSymbolicLink())throw new Error('Retired-publication cache is not a regular file.');
    await unlink(target);
    return 'removed';
  }catch(error){if(error?.code==='ENOENT')return 'absent';throw error;}
}
