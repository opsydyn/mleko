import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {consoleServer} from '../relay/server.mjs';
import {provider} from '../relay/providers.mjs';
import {compiler} from '../ensemble/compiler.mjs';
import {Reference,Knowledge} from '../reference/session.mjs';
import {instructions} from './patch.mjs';
class Correction extends Reference {
  promptFor(task){
    const prompt=super.promptFor(task);
    return this.comparison&&task.role!=='Plan'?prompt+instructions(this.policy.memory.correction):prompt;
  }
}
export async function serve(mastering){
  const config=process.argv[2]??new URL('../autonomy/local.json',import.meta.url);
  const agents=String(config).endsWith('.mjs')?(await import(pathToFileURL(config))).default:
    JSON.parse(readFileSync(config,'utf8')).map(provider);
  const compile=await compiler(readFileSync(new URL('../synapse.wasm',import.meta.url)),true,true,true,true,true,true,true,true,true,true,mastering);
  const directory=mastering?process.env.SYNAPSE_MASTERING_DIR:process.env.SYNAPSE_CORRECTION_DIR;
  const library=new Knowledge(directory||join(homedir(),'.mleko',mastering?'synapse-mastering':'synapse-correction'));
  const session=new Correction(agents,compile,library);
  consoleServer(session,Number(process.env.PORT??(mastering?8779:8778)),mastering?'Mastering':'Correction',()=>{
    session.stop('Cancelled');library.close();
  });
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)await serve(false);
