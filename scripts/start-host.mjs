import {startHost} from './host-common.mjs';
const {app,port,backupPath}=await startHost();
console.log('Host API and public build: http://127.0.0.1:'+port);
if(backupPath)console.log('Database backup created before startup.');
console.log('Database remains on this host. Configure a named Cloudflare Tunnel after a domain is available.');
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{app.closeAllConnections();app.close(()=>process.exit(0));});
