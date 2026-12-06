import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    
    // ...keep your existing alias config here
    dedupe: ['react', 'react-dom'],
  
  },
  server: { host: 'localhost', port: 5173, strictPort: true },
})
