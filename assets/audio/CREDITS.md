# Audio
Source: [racing car engine sound loops](https://opengameart.org/content/racing-car-engine-sound-loops) by domasx2, CC0 1.0. Based on a public-domain car engine recording; pitch-adjusted loops, not a confirmed Formula 1 engine. File mapping: loop_0.wav -> engine-low.wav; loop_2_0.wav -> engine-mid.wav; loop_5_0.wav -> engine-high.wav. See https://creativecommons.org/publicdomain/zero/1.0/.
The build downloads the WAVs once into this directory if absent and copies them into dist/audio. If download fails, place the three licensed WAVs here manually. Runtime is local-only. Wind/tire noise remains procedural.

The game now uses an original synthesized pulse motor only when recordings are unavailable (or still loading); it is explicitly identified in the menu. Both original and LPC mirror URLs are attempted at build time.
