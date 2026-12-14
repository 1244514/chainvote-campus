// Run once at cutover, with the old writer stopped. No credentials or SQL
// exports are included in the Pages asset directory.
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import {backupDatabase} from '../server/backup.mjs';
const name='chainvote-campus-prod';
const run=(...args)=>{
  const child=spawnSync(process.execPath,['tools/cloudflare-cli/node_modules/wrangler/bin/wrangler.js',
    'd1','execute',name,'--remote','--yes',...args],{
    env:{...process.env,WRANGLER_SEND_METRICS:'false',CLOUDFLARE_AUTH_USE_KEYRING:'true'},
    windowsHide:true,encoding:'utf8',maxBuffer:1024*1024*10,timeout:60000
  });
  if(child.status!==0)throw Error('D1 operation failed; no local data was removed.');
  return child.stdout;
};
const tables=['profiles','roster_people','applications','wallet_accounts'];
const write=process.argv.includes('--initial-import');
if(write&&JSON.parse(fs.readFileSync('data/host-fixed-state.json')).status!=='stopped')
  throw Error('Stop the previous host before taking the final snapshot');
const file=write?await backupDatabase('data/app.sqlite','data/backups'):'data/app.sqlite';
const db=new DatabaseSync(file,{readOnly:true});
const digest=v=>createHash('sha256').update(v).digest('hex');
const literal=v=>typeof v==='string'?"CAST(X'"+Buffer.from(v).toString('hex')+"' AS TEXT)":Number.isSafeInteger(v)?String(v):(()=>{throw Error('unsupported column')})();
const sql=[],expected={};
for(const table of tables){
  const rows=db.prepare('SELECT * FROM '+table).all();
  for(const row of rows){
    if(table==='wallet_accounts'){
      row.salt=Buffer.from(row.salt).toString('hex');
      row.verifier=digest('chainvote/v2/0x'+Buffer.from(row.verifier).toString('hex'));
    }
    sql.push('INSERT INTO '+table+' ('+Object.keys(row).join(',')+') VALUES ('+Object.values(row).map(literal).join(',')+');');
  }
  expected[table]=rows;
}
db.close();
if(write&&sql.length){
  const empty=JSON.parse(run('--command',tables.map(t=>'SELECT count(*) AS n FROM '+t).join(';'),'--json'));
  if(empty.length!==tables.length||empty.some(x=>x.results[0].n!==0))throw Error('Destination not empty. Refusing to overwrite.');
  const path='data/transfer-'+randomUUID()+'.sql';
  fs.writeFileSync(path,sql.join('\n'),{flag:'wx'});
  try{run('--file',path);}finally{fs.unlinkSync(path);}
}
const remote=JSON.parse(run('--command',tables.map(t=>'SELECT * FROM '+t).join(';'),'--json'));
const key=row=>digest(JSON.stringify(Object.entries(row).sort(([a],[b])=>a.localeCompare(b))));
for(const [index,table] of tables.entries()){
  const found=remote[index].results;
  const hashes=new Set(found.map(key));
  if(expected[table].some(row=>!hashes.has(key(row)))||(write&&expected[table].length!==found.length))throw Error(table+' content mismatch');
  console.log(table,'local:',expected[table].length,'cloud:',found.length,'original rows verified');
}
