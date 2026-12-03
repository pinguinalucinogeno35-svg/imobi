import { env, waitUntil } from 'cloudflare:workers';
import { handleAPI } from '../../../lib/admin-api';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>handleAPI(request,env,work=>waitUntil(work));
export const POST=GET;
export const PUT=GET;
