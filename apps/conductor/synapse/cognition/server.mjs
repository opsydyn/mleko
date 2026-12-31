import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {consoleServer} from '../relay/server.mjs';
import {provider} from '../relay/providers.mjs';
import {compiler} from '../ensemble/compiler.mjs';
import {Cognition,Knowledge} from './session.mjs';
const config=process.argv[2]??new URL('../autonomy/local.json',import.meta.url);
const agents=String(config).endsWith('.mjs')?(await import(pathToFileURL(config))).default:
  JSON.parse(readFileSync(config,'utf8')).map(provider);
const compile=await compiler(readFileSync(new URL('../synapse.wasm',import.meta.url)),true,true,true);
const library=new Knowledge(process.env.SYNAPSE_COGNITION_DIR||join(homedir(),'.mleko','synapse-cognition'));
const session=new Cognition(agents,compile,library);
consoleServer(session,Number(process.env.PORT??8771),'Cognition',()=>{
  session.stop('Cancelled');library.close();
});
