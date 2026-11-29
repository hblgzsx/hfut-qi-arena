import {stopHost} from './launcher.mjs';
await stopHost().catch(error=>{console.error(error.message);process.exitCode=1;});
