import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {consoleServer} from '../relay/server.mjs';
import {provider} from '../relay/providers.mjs';
import {compiler} from '../ensemble/compiler.mjs';
import {Reference as Translation,Knowledge} from '../reference/session.mjs';
const config=process.argv[2]??new URL('../autonomy/local.json',import.meta.url);
const agents=String(config).endsWith('.mjs')?(await import(pathToFileURL(config))).default:
  JSON.parse(readFileSync(config,'utf8')).map(provider);
const compile=await compiler(readFileSync(new URL('../synapse.wasm',import.meta.url)),true,true,true,true,true,true,true,true,true);
const library=new Knowledge(process.env.SYNAPSE_TRANSLATION_DIR||join(homedir(),'.mleko','synapse-translation'));
const session=new Translation(agents,compile,library);
consoleServer(session,Number(process.env.PORT??8777),'Translation',()=>{
  session.stop('Cancelled');library.close();
});
