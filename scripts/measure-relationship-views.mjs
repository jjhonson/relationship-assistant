// Measure the same validation and projections as the People views using disposable fixtures.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "vite";
import { validateRecordCollections } from "./store-collections.mjs";

const folder = await mkdtemp(join(tmpdir(),"fictional-view-measure-"));
const vite = await createServer({configFile:false,appType:"custom",
  resolve:{alias:{"server-only":resolve("src/lib/test/noop-server-only.ts")}},
  server:{middlewareMode:true,hmr:false,watch:null,ws:false}});
try {
  const {releasePreviewRecords} = await vite.ssrLoadModule("/fixtures/release-preview.ts");
  const {projectDirectoryEntry} = await vite.ssrLoadModule("/src/lib/network-directory-projection.ts");
  const {relationshipPortrait} = await vite.ssrLoadModule("/src/lib/relationship-overview.ts");
  const {createGeoNamesLookup} = await vite.ssrLoadModule("/src/lib/geonames-lookup.ts");
  const lookup = createGeoNamesLookup(JSON.parse(await readFile("fixtures/release-cities.json","utf8")));
  const fixture = releasePreviewRecords();
  const median = values => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)].toFixed(2);
  for (const [label, base] of [["sparse",fixture.at(-1)],["rich",fixture[0]]]) {
    const relationships = Array.from({length:100},(_,i)=>({...base,id:crypto.randomUUID(),personLabel:"Fixture "+i}));
    const bytes = JSON.stringify({version:1,raDatasetPurpose:"fictional", relationships,captures:[],moments:[],connectionJourneys:[]});
    const path = join(folder,label+".json");
    await writeFile(path,bytes,{flag:"wx",mode:0o600});
    const reads=[],directory=[],portrait=[];
    for (let iteration=0;iteration<12;iteration++) {
      const t0=performance.now();
      const doc=JSON.parse(await readFile(path,"utf8"));
      validateRecordCollections(doc);
      const t1=performance.now();
      for (const person of doc.relationships) projectDirectoryEntry(person,"2026-12-06",lookup);
      const t2=performance.now();
      for (const person of doc.relationships) relationshipPortrait(person,"2026-12-06");
      const t3=performance.now();
      if (iteration) {reads.push(t1-t0); directory.push(t2-t1); portrait.push(t3-t2);}
    }
    console.log(label,relationships.length+" people",Buffer.byteLength(bytes)+" bytes",
      "median of 11 warm runs (ms): read/parse/validate",median(reads),"directory",median(directory),"portraits",median(portrait));
  }
} finally {
  await vite.close();
  await rm(folder,{recursive:true,force:true});
}

