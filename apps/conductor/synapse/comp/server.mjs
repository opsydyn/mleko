import {homedir} from 'node:os';
import {join} from 'node:path';
import {serve} from '../correction/server.mjs';
import {archive} from '../session/archive.mjs';

// Share the Session take library on this machine, with a separate Comp
// knowledge store. An explicit Comp directory isolates both for testing.
const directory=process.env.SYNAPSE_COMP_DIR||process.env.SYNAPSE_SESSION_DIR||join(homedir(),'.mleko','synapse-session');
await serve(true,true,true,true,true,()=>archive(directory),['Comp',8785]);
