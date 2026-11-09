import { defineConfig } from 'vite';
export default defineConfig(({mode})=>({
  plugins:[{name:'release-policy',generateBundle(){this.emitFile({type:'asset',fileName:'release-policy.json',source:JSON.stringify({mode,official:mode!=='maintenance'})});}}],
  server:{host:'127.0.0.1',watch:{ignored:['**/data/**','**/infra/fisco/runtime/**','**/test-results/**']},proxy:{'/api':'http://127.0.0.1:8787'}},
  build:{target:'es2022',rollupOptions:{input:{main:'index.html',recovery:'recovery.html'}}}
}));
