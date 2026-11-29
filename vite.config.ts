import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({plugins:[react()],base:process.env.VITE_V2_ONLY?'./':process.env.VITE_BASE_PATH||'./',envPrefix:process.env.VITE_V2_ONLY?'QI_DESKTOP_':'VITE_',server:{proxy:{'/api':'http://127.0.0.1:8080'}},build:{rollupOptions:{input:process.env.VITE_V2_ONLY?{v2:'v2.html'}:{main:'index.html',v2:'v2.html'},output:{manualChunks:process.env.VITE_V2_ONLY?{}:{supabase:['@supabase/supabase-js']}}}}});
