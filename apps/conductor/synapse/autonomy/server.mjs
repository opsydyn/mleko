import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {consoleServer} from '../relay/server.mjs';
import {provider} from '../relay/providers.mjs';
import {compiler} from '../ensemble/compiler.mjs';
import {Autonomy} from './session.mjs';
const config=process.argv[2]??new URL('./local.json',import.meta.url);
const agents=String(config).endsWith('.mjs')?(await import(pathToFileURL(config))).default:
  JSON.parse(readFileSync(config,'utf8')).map(provider);
const compile=await compiler(readFileSync(new URL('../synapse.wasm',import.meta.url)),true);
const session=new Autonomy(agents,compile);
consoleServer(session,Number(process.env.PORT??8769),'Autonomy',()=>session.stop('Cancelled'));
