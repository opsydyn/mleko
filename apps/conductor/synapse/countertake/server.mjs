import {homedir} from 'node:os';
import {join} from 'node:path';
import {serve} from '../correction/server.mjs';
import {archive} from '../session/archive.mjs';

// Reuse the local take library, keeping the agent knowledge store separate.
const directory=process.env.SYNAPSE_COUNTERTAKE_DIR||process.env.SYNAPSE_COMP_DIR||
  process.env.SYNAPSE_SESSION_DIR||join(homedir(),'.mleko','synapse-session');
await serve(true,true,true,true,true,()=>archive(directory),['Countertake',8786]);
