# F1 model source

The new default is the local Sketchfab Blender model supplied by the user
(`Sketchfab_2025_05_08_14_43_34.blend`). The original Blender file is not
included. No publication or redistribution rights were verified.

The default `f1-sketchfab-textured-{high,low}.mesh` assets use THM3.
Each vertex contains position, baked fallback RGB, a 32-bit paint slot, a
smooth normal and UV coordinates into `f1-sketchfab-atlas.png`.
The atlas repacks 20 source color maps without sourcing any extra imagery.
Slot 0 preserves original color, 1 tints the body, and 2 tints the accents.
The Factory livery preserves the original sampled colors. Metallic, roughness
and normal maps are not imported; lighting is Trackhania's WebGPU lighting.
The legacy THM1 Formula files remain available as fallbacks.

Regenerate both outputs into an empty output folder from the repository root:

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' --background --factory-startup --disable-autoexec SOURCE.blend --python-exit-code 5 --python tools/blender/export_f1.py -- OUTPUT_DIRECTORY assets/models/formula-high.mesh
```

The exporter reads the original file and does not save it or create a Blender
copy. It fails instead of overwriting an existing mesh output. Run
`bun run build` for the regular local output, or set `TRACKHANIA_DIST_DIR`
to a separate output directory to package a preview without touching `dist`.
