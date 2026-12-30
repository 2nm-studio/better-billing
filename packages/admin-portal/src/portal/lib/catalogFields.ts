export function slug(value:string){
 return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  .replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[^a-z0-9\s-]/g,'')
  .replace(/[\s-]+/g,'-').replace(/^-|-$/g,'')
}
export const acceptsUnit=(type:string)=>type==='Maximum en même temps'||type==='Quota qui se dépense'
