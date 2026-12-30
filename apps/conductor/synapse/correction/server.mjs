import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {consoleServer} from '../relay/server.mjs';
import {provider} from '../relay/providers.mjs';
import {compiler} from '../ensemble/compiler.mjs';
import {Reference,Knowledge} from '../reference/session.mjs';
import {instructions} from './patch.mjs';
export class Correction extends Reference {
  promptFor(task){
    const prompt=super.promptFor(task);
    return this.comparison&&task.role!=='Plan'?prompt+instructions(this.policy.memory.correction,this.policy.memory.automation,this.policy.memory.precision):prompt;
  }
}
export async function serve(mastering,adaptive=false,precision=false,studio=false,touch=false,openArchive,productInfo=['Session',8784],SessionClass=Correction){
  const config=process.argv[2]??new URL('../autonomy/local.json',import.meta.url);
  const agents=String(config).endsWith('.mjs')?(await import(pathToFileURL(config))).default:
    JSON.parse(readFileSync(config,'utf8')).map(provider);
  const spectrum=productInfo[0]==='Spectrum',discern=spectrum||productInfo[0]==='Discern',context=discern||productInfo[0]==='Context',taste=context||productInfo[0]==='Taste',blindfold=taste||productInfo[0]==='Blindfold';
  const compile=await compiler(readFileSync(new URL('../synapse.wasm',import.meta.url)),true,true,true,true,true,true,true,true,true,true,mastering,adaptive,precision,studio,blindfold||productInfo[0]==='Judgement',blindfold,taste,context,discern,spectrum);
  const [product,port]=openArchive?productInfo:touch?['Touch',8783]:studio?['Studio',8782]:precision?['Precision',8781]:adaptive?['Adaptive',8780]:mastering?['Mastering',8779]:['Correction',8778];
  const directory=process.env['SYNAPSE_'+product.toUpperCase()+'_DIR']||join(homedir(),'.mleko','synapse-'+product.toLowerCase());
  const library=new Knowledge(directory);
  const takes=openArchive?.(directory);
  const session=new SessionClass(agents,compile,library);
  consoleServer(session,Number(process.env.PORT??port),product,()=>{
    session.stop('Cancelled');library.close();takes?.close();
  },takes);
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)await serve(false);
