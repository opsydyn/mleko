import {homedir} from 'node:os';
import {join} from 'node:path';
import {serve} from '../correction/server.mjs';
import {archive} from '../session/archive.mjs';
import {Judgement} from './session.mjs';

const directory=process.env.SYNAPSE_JUDGEMENT_DIR||process.env.SYNAPSE_COUNTERTAKE_DIR||
  process.env.SYNAPSE_COMP_DIR||process.env.SYNAPSE_SESSION_DIR||join(homedir(),'.mleko','synapse-session');
await serve(true,true,true,true,true,()=>archive(directory),['Judgement',8787],Judgement);
