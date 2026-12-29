import {build} from 'esbuild'
import {readFile,mkdir,writeFile} from 'node:fs/promises'

// The offline build shares the interactive workspace but has no Next.js router or account.
const {outputFiles}=await build({
 stdin:{contents:`import {createRoot} from 'react-dom/client'
 import Workspace from './src/app/workspace'
 createRoot(document.getElementById('root')).render(<Workspace/>)`,resolveDir:process.cwd(),loader:'tsx'},
 plugins:[{name:'offline-navigation',setup(b){
 b.onResolve({filter:/^next.link$/},()=>({path:"link",namespace:"offline"}))
 b.onLoad({filter:/.*/,namespace:'offline'},()=>({
 loader:'jsx',resolveDir:process.cwd(),contents:`export default function Link({className,children}){return <a className={className} href="https://github.com/xsanxxhez/AIST">{className==='account'?'View project on GitHub':children}</a>}`
 }))
 }}],
 define:{'process.env.NODE_ENV':'"production"'},bundle:true,minify:true,write:false,jsx:'automatic'
})
const css=await readFile('src/app/globals.css','utf8')
const script=outputFiles[0].text.replaceAll(/<\/script/gi,'<\\/script')
await mkdir('out',{recursive:true})
await writeFile('out/AIST.html',`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'"><title>AIST · Local research demo</title><style>${css}</style></head><body><div id="root"></div><script>${script}</script></body></html>`)
