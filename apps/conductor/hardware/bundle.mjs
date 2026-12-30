import {createHash} from "node:crypto";
import {build} from "esbuild";
import {readFileSync, writeFileSync, realpathSync} from "node:fs";
const knobs="../../../packages/effect-knobs";
const linked="node_modules/@opsydyn/effect-knobs";
if(realpathSync(linked)!==realpathSync(knobs)){
  throw Error("Run npm ci in hardware to link the repository Effect Knobs sources");
}
const built=await build({
  entryPoints:["controls.ts"], bundle:true, format:"iife", globalName:"ConductorHardware",
  target:"es2022", preserveSymlinks:true, platform:"browser", conditions:["@effect-knobs/source","@pleat/source","production"],
  // Resolve Knobs' shared dependencies from the isolated npm lockfile.
  plugins:[{name:"hardware-peers",setup(builder){
    builder.onResolve({filter:/^(effect|@opsydyn\/foldkit-viz|@pleat\/(core|ui))(\/|$)/},args=>{
      if(args.importer.replaceAll("\\","/").includes("/"+linked+"/src/")){
        return builder.resolve(args.path,{kind:args.kind,resolveDir:process.cwd()});
      }
    });
  }}],
  minify:true, write:false, legalComments:"inline", metafile:true,
  define:{"process.env.NODE_ENV":'"production"'}
});
const modules=Object.keys(built.metafile.inputs);
// A root Bun install must not add another Effect or Pleat runtime via the linked package.
const nested=modules.find(path=>path.startsWith(linked+"/node_modules/"));
if(nested)throw Error("Unexpected workspace dependency in hardware bundle: "+nested);
for(const name of ["knob","fader","button","jog","meter","screw","led","lcd","pad"]){
  if(!modules.includes("node_modules/@opsydyn/effect-knobs/src/"+name+".ts"))throw Error("Missing control "+name);
}
// Read notices from the dependencies resolved by the isolated hardware build.
const notices=[
  ["@opsydyn/effect-knobs/LICENSE"],
  ["@pleat/core/LICENSE", new URL("../LICENSE", import.meta.resolve("@pleat/core"))],
  ["@pleat/ui/LICENSE", new URL("../LICENSE", import.meta.resolve("@pleat/ui"))],
  ["effect/LICENSE"],
  ["effect/THIRD_PARTY_NOTICES.md"],
  ["@opsydyn/foldkit-viz/THIRD-PARTY-NOTICES.md",
    new URL("../THIRD-PARTY-NOTICES.md", import.meta.resolve("@opsydyn/foldkit-viz"))]
].map(([name, path])=>name+"\n"+readFileSync(path ?? "node_modules/"+name,"utf8")).join("\n\n");
const js=built.outputFiles[0].text;
writeFileSync("controls.js","/*!\n"+notices.replaceAll("*/","* /")+"\n*/\n"+js);
console.log("Effect UI controls bundled", js.length, "bytes");
// The source kit can repack a player offline even without node_modules.
// Never silently use an older compiled control after a local edit.
const inputs=["controls.ts","take.ts","port.ts","decks.ts","performance.ts","panel.ts","studio.ts","selector.ts","stage.ts","scene-tools.ts","patch.ts","rehearsal.ts","banks.ts","inspector.ts","routing.ts","bundle.mjs","tsconfig.json","package.json","package-lock.json",
  knobs+"/package.json",knobs+"/LICENSE",
  ...modules.filter(path=>path.startsWith(linked+"/src/")).sort().map(path=>knobs+path.slice(linked.length)),
  ...Object.values(JSON.parse(readFileSync("package.json","utf8")).dependencies)
    .filter(spec=>spec.startsWith("file:")&&spec.endsWith(".tgz")).map(spec=>spec.slice(5)),
  "controls.js"];
writeFileSync("bundle.sha256",inputs.map(name=>
  createHash("sha256").update(readFileSync(name)).digest("hex")+"  "+name+"\n"
).join(""));
