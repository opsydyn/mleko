import {homedir} from 'node:os';
import {join} from 'node:path';
import {serve} from '../correction/server.mjs';
import {archive} from '../session/archive.mjs';
import {Blindfold} from '../blindfold/session.mjs';

const directory=process.env.SYNAPSE_CONTEXT_DIR||process.env.SYNAPSE_TASTE_DIR||process.env.SYNAPSE_BLINDFOLD_DIR||process.env.SYNAPSE_JUDGEMENT_DIR||
  process.env.SYNAPSE_COUNTERTAKE_DIR||process.env.SYNAPSE_COMP_DIR||
  process.env.SYNAPSE_SESSION_DIR||join(homedir(),'.mleko','synapse-session');
await serve(true,true,true,true,true,()=>archive(directory),['Context',8790],Blindfold);
