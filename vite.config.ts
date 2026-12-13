import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Stage 0 spike pages (#5, #7) are extra entries; they never import src/.
// Remove them before Stage 5.
const spikes = ['dnd', 'dnd-kit', 'dnd-pangea', 'dnd-pointer', 'apis']

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        ...Object.fromEntries(spikes.map((name) => [`spikes/${name}`, resolve(import.meta.dirname, `spikes/${name}.html`)])),
      },
    },
  },
})
