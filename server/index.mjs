import fs from 'node:fs';
import {createApp} from './app.mjs';
fs.mkdirSync('data',{recursive:true});
const port=Number(process.env.PORT??8787);
const server=createApp({origin:process.env.ALLOWED_ORIGIN??'http://127.0.0.1:5173'});
server.listen(port,process.env.HOST??'127.0.0.1',()=>console.log(`Profile API: http://127.0.0.1:${port}`));
