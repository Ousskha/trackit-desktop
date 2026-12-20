import fs from 'fs';
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(d+'/'+e.name):[d+'/'+e.name]);
const files=walk('.').filter(f=>/\.(tsx|jsx|ts)$/.test(f)&&!f.includes('locales/'));
const out=new Set();
for(const f of files){
 const s=fs.readFileSync(f,'utf8');
 const imps=Object.fromEntries([...s.matchAll(/import (\w+) from "@\/locales\/([\w-]+)"/g)].map(x=>[x[1],x[2]]));
 for(const m of s.matchAll(/const \{([^}]*)\}\s*=\s*useT\((\w+)\)/g)){
  const fn=(m[1].match(/\bt(?::\s*(\w+))?/)||[])[1]||'t'; const dn=imps[m[2]]; if(!dn) continue;
  const d=(await import(process.cwd()+'/locales/'+dn+'.ts')).default;
  const keys=new Set([...s.matchAll(new RegExp('(?<![\\w.])'+fn+'\\(\\s*"([\\w.]+)"','g'))].map(x=>x[1]));
  for(const k of keys) for(const l of ['ar','fr','en']) if(d[l]?.[k]===undefined) out.add(`${f} ${dn} ${k} ${l}`);
 }}
console.log([...out].join('\n'));
