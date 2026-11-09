const same=(a,b)=>Boolean(a&&b&&a.toLowerCase()===b.toLowerCase());

export function accessView({wallet,ready=false,admin=false,organizer=false,elections=[]}){
  const authenticated=Boolean(wallet),verified=authenticated&&ready;
  const ownsAny=verified&&elections.some(e=>same(e.organizer,wallet));
  return {authenticated,verified,admin:verified&&admin,organizer:verified&&organizer,ownsAny,
    canCreate:verified&&organizer,canManage:verified&&(organizer||admin||ownsAny),
    label:!authenticated?'访客':!ready?'正在核对身份':admin?'系统管理员':organizer?'组织方':ownsAny?'活动创建者':'普通账户'};
}

export function ballotAccess(election,wallet,voter,verified=true){
  const creator=Boolean(verified&&same(election.organizer,wallet));
  const canManage=creator&&!election.published;
  if(!wallet)return {creator:false,canManage:false,canVote:false,label:'解锁后查看资格'};
  if(!verified||!voter)return {creator,canManage,canVote:false,label:'正在核对本场资格'};
  if(voter.voted)return {creator,canManage,canVote:false,label:'本场已投票'};
  if(!voter.eligible)return {creator,canManage,canVote:false,label:'未获本场资格'};
  if(election.phase===0)return {creator,canManage,canVote:false,label:'已获资格 · 尚未发布'};
  if(election.phase===1)return {creator,canManage,canVote:false,label:'已获资格 · 等待开始'};
  if(election.phase===3)return {creator,canManage,canVote:false,label:'本场已结束'};
  return {creator,canManage,canVote:true,label:'可以投票'};
}

export async function readRoles(contract,account,blockTag){
  if(!account)return {admin:false,organizer:false};
  const options=blockTag==null?{}:{blockTag};
  const [admin,organizer]=await Promise.all([contract.admin(options),contract.organizers(account,options)]);
  return {admin:same(admin,account),organizer};
}

export async function assertAdmin(contract,account){
  if(!same(await contract.admin(),account))throw Error('仅系统管理员可以执行此操作');
}

// This is a fresh pre-sign check, additional to the contract's own enforcement.
// Creator authority deliberately survives organizer revocation for old drafts.
export async function assertRequestAccess(contract,request,account){
  const parsed=contract.interface.parseTransaction({data:request.data});
  if(!parsed)throw Error('无法识别投票系统操作');
  const {name,args}=parsed;
  if(name==='setOrganizer')return assertAdmin(contract,account);
  if(name==='createElection'){
    if(!await contract.organizers(account))throw Error('当前账户没有创建活动的权限');return;
  }
  if(['setEligibility','publishElection'].includes(name)){
    const election=await contract.getElection(args[0]);
    if(!same(election.organizer,account))throw Error('只有本场活动的创建者可以管理资格和发布');
    if(election.published)throw Error('活动已发布，规则和资格名单已冻结');return;
  }
  if(name==='vote'){
    const [allowed,vote,phase]=await Promise.all([contract.eligible(args[0],account),contract.getVote(args[0],account),contract.getPhase(args[0])]);
    if(!allowed)throw Error('当前账户未获得本场投票资格');
    if(vote[0])throw Error('本场已经投票，不能重复提交');
    if(Number(phase)!==2)throw Error('当前不在投票时间内');return;
  }
  throw Error('不支持的投票系统操作');
}
