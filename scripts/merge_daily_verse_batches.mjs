// Concatenate authoring batches into one dense 1..N day sequence per language.
// Usage: node scripts/merge_daily_verse_batches.mjs <out-dir> <dir1> <dir2> ... [--legacy <dirN>]
// A batch may be numbered locally (days 1..60) or already globally (days
// offset+1..offset+60, as batch 3 was delivered); either way the output is
// contiguous, ids ≡ m_/e_ + global day. `--legacy <dir>` marks a pre-schema-3.2
// batch (batch 1): its in-copyright modern text is blanked (plan C, the rule
// batch 2+ ships under) and fr/de psalm entries get the verse_local the app's
// versification rule derives, so displayRefFor/parseReference behave exactly
// as for the newer batches.
import fs from 'node:fs'; import path from 'node:path';
import { adjustFocus } from '../src/constants/versification.ts';
const L=['en','zh-Hans','zh-Hant','de','fr','es','pt'];
const argv=process.argv.slice(2); const li=argv.indexOf('--legacy'); const legacy=li>=0?argv[li+1]:null;
const args=li>=0?argv.filter((a,i)=>i!==li&&i!==li+1):argv; const [outDir,...dirs]=args;
fs.mkdirSync(outDir,{recursive:true});
const slugOf=(book)=>book.trim().toLowerCase().replace(/^1 /,'i-').replace(/^2 /,'ii-').replace(/^3 /,'iii-').replace(/\s+/g,'-');
// The app's adjustFocus works on a BibleFocus (verseStart/verseEnd); the value
// written is exactly what the verify gate derives with the same rule.
function verseLocalFor(l,r){ const chapter=Number(r.chapter); const [vFrom,vTo]=String(r.verse).split('-').map(Number); const adj=adjustFocus(l,{bookSlug:slugOf(r.book),chapter,verseStart:vFrom,verseEnd:vTo||vFrom}); const shifted=adj.chapter!==chapter||adj.verseStart!==vFrom; if(!shifted) return null; const range=vTo?`-${vTo+(adj.verseStart-vFrom)}`:''; return `${r.book} ${adj.chapter}:${adj.verseStart}${range}`; }
// Schema-3.2 "shared" fields must be byte-identical across languages (the
// gate checks it); batch 1's zh-Hant file carries Traditional-Chinese labels
// for its mood tags / structure / verse category. They are authoring-only —
// gen_cdn strips them — so a legacy batch takes en's values in the merge.
function normalizeShared(out, enById){ const e=enById.get(out.id); if(!e) return out; const n={...out}; n.mood_tags=e.mood_tags; n.special_occasion=e.special_occasion; if(n.devotional&&e.devotional) n.devotional={...n.devotional,structure:e.devotional.structure}; if(e.exegesis||n.exegesis) n.exegesis={...(n.exegesis||{}),verse_category:e.exegesis?.verse_category,niv_word_count:e.exegesis?.niv_word_count}; return n; }
const report={};
for(const l of L){
  let offset=0; const merged=[]; let meta=null; let vlCount=0;
  for(const dir of dirs){
    const doc=JSON.parse(fs.readFileSync(path.join(dir,`verses_${l}.json`),'utf8'));
    if(!meta) meta=doc.meta;
    const vs=[...doc.verses].sort((a,b)=>a.day-b.day||(a.segment==='morning'?-1:1));
    const localDays=[...new Set(vs.map(v=>v.day))].sort((a,b)=>a-b);
    const n=localDays.length; const contiguous=localDays[n-1]-localDays[0]===n-1;
    if(!contiguous) throw new Error(`${dir} ${l}: days not contiguous`);
    let shift; if(localDays[0]===1) shift=offset; else if(localDays[0]===offset+1) shift=0; else throw new Error(`${dir} ${l}: days start at ${localDays[0]}, expected 1 or ${offset+1}`);
    const enById=(legacy&&dir===legacy&&l!=='en')?new Map(JSON.parse(fs.readFileSync(path.join(dir,'verses_en.json'),'utf8')).verses.map(v=>[`${v.segment==='morning'?'m':'e'}_${String(shift+v.day).padStart(3,'0')}`,v])):null;
    for(const v of vs){
      const day=shift+v.day; const id=`${v.segment==='morning'?'m':'e'}_${String(day).padStart(3,'0')}`;
      let out={...v,id,day};
      if(enById) out=normalizeShared(out,enById);
      if(legacy&&dir===legacy){
        const t=out.translations?.[l]; if(t?.modern) out.translations={...out.translations,[l]:{...t,modern:{...t.modern,text:''}}};
        if(l==='fr'||l==='de'){ const vl=verseLocalFor(l,out.reference); if(vl){ out.verse_local=vl; vlCount++; } }
      }
      merged.push(out);
    }
    offset+=n;
  }
  const out={...(meta?{meta:{...meta,total_verses:merged.length,coverage_days:offset}}:{}),verses:merged};
  fs.writeFileSync(path.join(outDir,`verses_${l}.json`),JSON.stringify(out,null,1));
  report[l]={entries:merged.length,days:offset,vlAdded:vlCount};
}
console.log(JSON.stringify(report));
