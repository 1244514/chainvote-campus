import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync,backup} from 'node:sqlite';

export async function backupDatabase(source,directory){
  if(!fs.existsSync(source))return null;
  fs.mkdirSync(directory,{recursive:true});
  const destination=path.join(directory,path.basename(source,'.sqlite')+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+process.pid+'.sqlite');
  const db=new DatabaseSync(source,{readOnly:true});
  try{await backup(db,destination);return destination;}finally{db.close();}
}
