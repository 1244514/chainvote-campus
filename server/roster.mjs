import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import {Contract,FetchRequest,JsonRpcProvider,getAddress,ZeroAddress} from 'ethers';

export class RosterError extends Error {
  constructor(status,message){super(message);this.status=status;}
}
const reject=(status,message)=>{throw new RosterError(status,message);};
export const ROSTER_AUTHORITY_ABI=[
  'function admin() view returns (address)',
  'function organizers(address) view returns (bool)',
  'function getElection(uint256) view returns (tuple(address organizer,string title,string description,bytes32 descriptionHash,uint64 startsAt,uint64 endsAt,bool published,uint256 eligibleCount,uint256 totalVotes))'
];

// The host chooses the authority. HTTP callers cannot substitute a network or contract.
// Supplying a contract is reserved for isolated development/test hosts.
export function createRosterAuthority({contract,chainId=71}={}){
  let provider;
  async function authority(owner,electionId){
    if(!contract){
      const deployment=JSON.parse(fs.readFileSync(new URL('../public/deployment.conflux.json',import.meta.url),'utf8'));
      if(deployment.chainId!==71)reject(503,'名册权限网络配置不正确');
      const request=new FetchRequest(deployment.rpc);request.timeout=8000;
      provider=new JsonRpcProvider(request,71,{staticNetwork:true,batchMaxCount:1,cacheTimeout:-1});
      contract=new Contract(deployment.address,ROSTER_AUTHORITY_ABI,provider);
    }
    const [admin,organizer]=await Promise.all([contract.admin(),contract.organizers(owner)]);
    let permitted=admin.toLowerCase()===owner||organizer;
    // A revoked organizer retains management of their original activities.
    if(!permitted&&electionId){
      try{permitted=(await contract.getElection(electionId)).organizer.toLowerCase()===owner;}
      catch{reject(403,'当前账户不能管理此活动的人员名册');}
    }
    if(!permitted)reject(403,'仅组织方、管理员或原活动创建者可使用人员名册');
    return {chainId,contract:await contract.getAddress()};
  }
  authority.close=()=>provider?.destroy();
  return authority;
}

function text(value,label,limit,optional=false){
  if(optional&&value===undefined)return '';
  if(typeof value!=='string')reject(400,`${label}格式不正确`);
  const result=value.trim();
  if((!optional&&!result)||Array.from(result).length>limit||/[\u0000-\u001f\u007f]/.test(result))reject(400,`${label}应为${optional?'0':'1'}–${limit}个字符`);
  return result;
}
function fields(body){
  let address;
  try{address=getAddress(body.address);if(address===ZeroAddress)throw Error();}
  catch{reject(400,'请输入有效的非零钱包地址');}
  return {name:text(body.name,'姓名',40),group:text(body.group,'分组',60,true),address:address.toLowerCase()};
}
const entry=row=>({id:row.id,name:row.name,group:row.group_name,address:getAddress(row.address),version:row.version,updatedAt:row.updated_at});

export function createRosterStore(db,now){
  db.exec(`CREATE TABLE IF NOT EXISTS roster_people (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, group_name TEXT NOT NULL,
    address TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL,
    UNIQUE(owner,address));
    CREATE INDEX IF NOT EXISTS roster_owner ON roster_people(owner);`);
  const select=db.prepare('SELECT * FROM roster_people WHERE owner=? AND id=?');
  return {
    list(owner){return db.prepare('SELECT * FROM roster_people WHERE owner=? ORDER BY group_name,name,id').all(owner).map(entry);},
    save(owner,body,id){
      const value=fields(body),existing=id?select.get(owner,id):null;
      if(id&&!existing)reject(404,'人员记录不存在');
      if(existing&&body.version!==existing.version)reject(409,'人员资料已变化，请刷新后重试');
      const duplicate=db.prepare('SELECT id FROM roster_people WHERE owner=? AND address=?').get(owner,value.address);
      if(duplicate&&duplicate.id!==id)reject(409,'此地址已在当前名册中，不能重复添加');
      if(!id&&db.prepare('SELECT COUNT(*) AS total FROM roster_people WHERE owner=?').get(owner).total>=10000)reject(400,'名册最多保存10000人');
      if(id)db.prepare('UPDATE roster_people SET name=?,group_name=?,address=?,version=version+1,updated_at=? WHERE owner=? AND id=?').run(value.name,value.group,value.address,now(),owner,id);
      else{id=randomUUID();db.prepare('INSERT INTO roster_people(id,owner,name,group_name,address,updated_at) VALUES(?,?,?,?,?,?)').run(id,owner,value.name,value.group,value.address,now());}
      return entry(select.get(owner,id));
    },
    remove(owner,id,version){
      const existing=select.get(owner,id);if(!existing)reject(404,'人员记录不存在');
      if(version!==existing.version)reject(409,'人员资料已变化，请刷新后重试');
      db.prepare('DELETE FROM roster_people WHERE owner=? AND id=?').run(owner,id);
    }
  };
}
