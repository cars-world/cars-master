// @license
// Copyright (c) 2026 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { resolve } from 'path';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

// The dependencies are installed with the package, not bundled into it
const dependencies = Object.keys(
  JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8'))
    .dependencies ?? {},
);
const isExternal = (id: string) =>
  id.startsWith('node:') ||
  builtinModules.includes(id) ||
  dependencies.some((dep) => id === dep || id.startsWith(`${dep}/`));

export default defineConfig({
  plugins: [dts({ entryRoot: 'src', include: ['src/**/*'] })],

  build: {
    copyPublicDir: false,
    minify: false,
    sourcemap: true,

    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      formats: ['es'],
    },
    rollupOptions: {
      external: isExternal,
      output: {
        globals: {},
      },
    },
  },
});
