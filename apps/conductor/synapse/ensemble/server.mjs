import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {consoleServer} from '../relay/server.mjs';
import {provider} from '../relay/providers.mjs';
import {compiler} from './compiler.mjs';
import {Ensemble} from './session.mjs';
const config=process.argv[2]??new URL('./local.json',import.meta.url);
const agents=String(config).endsWith('.mjs')?(await import(pathToFileURL(config))).default:
  JSON.parse(readFileSync(config,'utf8')).map(provider);
const compile=await compiler(readFileSync(new URL('../synapse.wasm',import.meta.url)));
const session=new Ensemble(agents,compile);
consoleServer(session,Number(process.env.PORT??8768),'Ensemble',()=>session.stop('Cancelled'));
