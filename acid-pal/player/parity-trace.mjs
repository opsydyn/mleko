// Emit the native trace consumed by check_parity.py.
import { trace } from './parity-arrangement.mjs'

process.stdout.write(JSON.stringify(trace()))
