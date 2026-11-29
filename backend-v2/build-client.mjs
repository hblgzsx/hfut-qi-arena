process.env.VITE_V2_ONLY='1';
const {build}=await import('vite');
await build();
