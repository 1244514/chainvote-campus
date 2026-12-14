import deployment from '../public/deployment.conflux.json';
import {systemPolicy} from './system-policy.js';
import backend from '../config/backend.public.json';
import {NETWORKS} from './networks.js';
export const demo = import.meta.env.MODE==='demo' ? __CHAINVOTE_DEMO__ : null;
if (demo) NETWORKS.demo = {chainId:demo.chainId,name:'本机演示链',currency:'测试 ETH',rpc:demo.rpc};
export const policy=systemPolicy(demo || {...deployment,apiBase:backend.apiBase,apiFallbacks:backend.apiFallbacks},{maintenance:import.meta.env.MODE==='maintenance'});
