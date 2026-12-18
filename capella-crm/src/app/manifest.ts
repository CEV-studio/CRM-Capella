import type {MetadataRoute} from 'next';
export default function manifest():MetadataRoute.Manifest{
 return {id:'/',start_url:'/',scope:'/',name:'Atlas · Capella Energy',short_name:'Atlas',
  description:'Votre espace commercial Capella Energy',lang:'fr',display:'standalone',
  background_color:'#f5f8fc',theme_color:'#122645',
  icons:[192,512].map(size=>({src:'/atlas/icon-'+size+'.png',sizes:size+'x'+size,type:'image/png'}))};
}
