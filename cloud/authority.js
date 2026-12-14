import { Interface } from 'ethers';
import deployment from '../public/deployment.conflux.json';

export const contractAddress=deployment.address;
export const scope='71:'+contractAddress.toLowerCase();
const abi=new Interface([
  'function admin() view returns (address)',
  'function organizers(address) view returns (bool)',
  'function getElection(uint256) view returns (tuple(address organizer,string title,string description,bytes32 descriptionHash,uint64 startsAt,uint64 endsAt,bool published,uint256 eligibleCount,uint256 totalVotes))',
  'function eligible(uint256,address) view returns (bool)'
]);

// All permission reads go to the pinned public deployment. Never use a
// client-supplied chain, RPC, address or role.
export async function readContract(method,...args){
  if(deployment.chainId!==71)throw Error('Network configuration mismatch');
  const data=abi.encodeFunctionData(method,args);
  const errors=[];
  for(const endpoint of [deployment.rpc,'https://evmtestnet.confluxrpc.org']){
    let stage='fetch';
    try{
      const response=await fetch(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},
        redirect:'manual',signal:AbortSignal.timeout(6500),
        body:JSON.stringify({jsonrpc:'2.0',id:1,method:'eth_call',params:[{to:contractAddress,data},'latest']})
      });
      if(!response.ok){errors.push('HTTP-'+response.status);continue;}
      stage='json';
      const {result,error}=await response.json();
      if(error){errors.push('RPC-'+Number(error.code));continue;}
      stage='decode';
      return abi.decodeFunctionResult(method,result)[0];
    }catch(e){errors.push(stage+'-'+(e.name==='TimeoutError'?'timeout':'error'));}
  }
  throw Object.assign(Error('Chain unavailable'),{reasonCode:errors.join('/')});
}
