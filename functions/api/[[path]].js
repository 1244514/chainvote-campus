import {cloudRequest} from '../../cloud/api.js';

// A missing binding must never route a production write to an old local DB.
export const onRequest=({request,env})=>cloudRequest(request,env.DB);
