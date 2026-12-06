import deployment from '../public/deployment.conflux.json';
import {systemPolicy} from './system-policy.js';
import backend from '../config/backend.public.json';
export const policy=systemPolicy({...deployment,apiBase:backend.apiBase,apiFallbacks:backend.apiFallbacks},{maintenance:import.meta.env.MODE==='maintenance'});
