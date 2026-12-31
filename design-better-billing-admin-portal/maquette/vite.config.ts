import {defineConfig} from 'vite'
import tailwind from '@tailwindcss/vite'
import {writeFileSync} from 'node:fs'
export default defineConfig({esbuild:{jsx:'automatic'},resolve:{alias:{'@':decodeURIComponent(new URL('./src',import.meta.url).pathname)}},plugins:[tailwind(),{
 name:'portal-preview',enforce:'post',generateBundle(_,bundle){
 const files=Object.values(bundle)
 const js=files.find(x=>x.type==='chunk'&&x.isEntry)
 const css=files.find(x=>x.fileName.endsWith('.css'))
 if(js?.type!=='chunk'||css?.type!=='asset')throw Error('Ressources manquantes')
 writeFileSync('admin-portal.html','<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Better Billing · Administration</title><style>'+css.source+'</style></head><body><div id="root"></div><script type="module">'+js.code.replaceAll('</script','<\\/script')+'</script></body></html>')
 }
}],build:{rollupOptions:{output:{inlineDynamicImports:true}},assetsInlineLimit:1048576}})
