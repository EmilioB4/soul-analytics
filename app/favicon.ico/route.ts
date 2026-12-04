// Support browsers that request the conventional favicon path directly.
export function GET(){return new Response(null,{status:307,headers:{Location:'/icon.png?v=soul-tab-1','Cache-Control':'public, max-age=86400'}});}
