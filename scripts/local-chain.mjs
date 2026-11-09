import ganache from 'ganache';
import fs from 'node:fs';
fs.mkdirSync('data/chain',{recursive:true});
const server=ganache.server({chain:{chainId:31337,hardfork:'shanghai'},wallet:{deterministic:true,totalAccounts:10},database:{dbPath:'data/chain'},logging:{quiet:true}});
await server.listen(8545,'127.0.0.1');
console.log('Local EVM chain running: http://127.0.0.1:8545 (chainId 31337)');
console.log('Local TEST accounts only. In MetaMask import an account to test:');
for(const [address,account] of Object.entries(server.provider.getInitialAccounts())) console.log(address,'TEST PRIVATE KEY:',account.secretKey);
for(const sig of ['SIGINT','SIGTERM']) process.on(sig,async()=>{await server.close();process.exit(0);});
