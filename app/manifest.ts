import type {MetadataRoute} from 'next';
export default function manifest():MetadataRoute.Manifest{return {id:'/',name:'Soul Analytics',short_name:'Soul',description:'Your private seller analytics workspace.',start_url:'/',scope:'/',display:'standalone',background_color:'#090b12',theme_color:'#090b12',icons:[{src:'/icon.png',sizes:'512x512',type:'image/png',purpose:'any'}]};}
