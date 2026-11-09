import {createHash} from 'node:crypto';
import {isIP} from 'node:net';

export function normalizeOrigin(value){
  const url=new URL(value);
  const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||!(url.protocol==='https:'||(url.protocol==='http:'&&local)))throw Error('Allowed origins must be HTTPS website origins (HTTP only for loopback)');
  return url.origin;
}
export const loopback=ip=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(ip);
export const sessionDigest=token=>'sha256:'+createHash('sha256').update(token).digest('hex');
export function clientAddress(req,trustCloudflare=false){
  const peer=req.socket.remoteAddress||'unknown';
  if(!trustCloudflare||!loopback(peer))return peer;
  const value=req.headers['cf-connecting-ip'];
  return typeof value==='string'&&isIP(value)?value:peer;
}
