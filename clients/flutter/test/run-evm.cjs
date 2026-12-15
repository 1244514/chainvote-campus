const {createRequire}=require('node:module');
const lib=createRequire(require('path').resolve(process.argv[2],'package.json'));
const ganache=lib('ganache'),{BrowserProvider,ContractFactory}=lib('ethers'),cp=require('node:child_process');
(async()=>{
const server=ganache.server({chain:{chainId:71,hardfork:'shanghai'},logging:{quiet:true},wallet:{totalAccounts:1}});
await server.listen(18598,'127.0.0.1');
try{
 const provider=new BrowserProvider(server.provider);
 const artifact=require('../assets/contract.json');
 const voting=await new ContractFactory(artifact.abi,artifact.bytecode,await provider.getSigner()).deploy();
 await voting.waitForDeployment();
 const cv={address:await voting.getAddress(),chainId:71,deploymentBlock:1,testSigner:Object.values(server.provider.getInitialAccounts())[0].secretKey};
 const job=cp.spawn('flutter test --no-pub -r expanded test/local_contract_test.dart',{shell:true,env:{...process.env,CV_TEST_DEPLOYMENT:JSON.stringify(cv)},stdio:'inherit',windowsHide:true});
 process.exitCode=await new Promise(r=>job.once('exit',r));provider.destroy();
}finally{await server.close()}
})()
