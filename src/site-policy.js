import deployment from '../public/deployment.conflux.json';
import {systemPolicy} from './system-policy.js';
import backend from '../config/backend.public.json';
export const policy=systemPolicy({...deployment,apiBase:backend.apiBase},{maintenance:import.meta.env.MODE==='maintenance'});
