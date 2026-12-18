import type {Instrumentation} from 'next';
export const onRequestError:Instrumentation.onRequestError=async(_error,request)=>{
 if(process.env.NEXT_RUNTIME==='nodejs'&&!request.path.startsWith('/api/notifications/health')){
  const {sample}=await import('./lib/health');
  await sample(request.path,'serveur');
 }
};
