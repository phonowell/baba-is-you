# 3D renderer

## Boundary and ownership

`src/web/board-3d-*.ts` is the only gameplay scene, with no 2D/no-WebGL fallback.
`clay-config.ts` owns the fixed visual preset. The menu's pixel thumbnail uses
the same sprite data; it does not replace gameplay rendering.

| Responsibility | Owner |
| --- | --- |
| Lazy import and async mount cancellation | `board-3d-mount.ts`, `board-3d-lazy.ts` |
| Long-lived renderer/composer/cache construction | `board-3d-renderer-factory.ts` |
| Per-board mount/sync/unmount/dispose and scheduling | `board-3d-renderer-runtime.ts` |
| Scene, camera, lights, readability and mood | `board-3d-renderer-{scene,camera,lighting,view}.ts` |
| Item visual/material/texture cache | `board-3d-renderer-materials.ts`, `board-3d-textures.ts` |
| Node creation, diff, pose and batching | `board-3d-node-{create,sync,pose,batches}.ts` |
| Ground, hover and effects | `board-3d-ground.ts`, `board-3d-hover.ts`, `board-3d-effects.ts` |
| Quality ladder and budgets | `board-3d-quality.ts`, `board-3d-config-quality.ts` |
| Resource teardown | `board-3d-renderer-dispose.ts` |

The factory owns renderer, composer, geometry and texture caches. Runtime owns
per-board activity. Effects, hover, batch sync, sprite updates, shader warm-up
and quality control are required factory dependencies. Runtime tests provide
substitutes in the fixture and control frame scheduling, timers and resize
observation. Shared cached resources need an explicit owner. Disposing one
renderer must preserve resources another renderer uses.

## Visual pipeline

The scene uses Three.js WebGLRenderer, PCF cast shadows and an EffectComposer
chain with bloom, color/tone mapping, vignette and final FXAA. Camera tiers fit board span;
readability reduces effects for dense text. Constants live in stable concern
files (`board-3d-config-*`); consumers import directly, without a barrel or
behavior in configuration.

Scene geometry renders at the current DPR into single-sample HDR color. Bloom
and grading share one pass; FXAA reads the graded image in a separate final
pass, including bloom and outlines. Tone mapping runs once before FXAA and sRGB
encoding runs once at screen output. Bloom uses five mip levels, narrowing its
broadest halo slightly. Composer owns both postprocessing passes. The scene
input retains its depth buffer; the color-only output target has none, and no
pass requests a shared resolved depth texture.

The default 3D drawing-buffer DPR ceiling is **0.85**, including Retina displays:
at most 0.85 render texels per CSS pixel. Compared with DPR 1, this draws 27.75%
fewer pixels; CSS layout and the HTML interface keep their original resolution.
The quality tier table is the single source for this initial budget and later
ceilings. Resize derives drawing sizes from the renderer; FXAA receives those
same physical dimensions. Quality ceilings can only decrease, including after
a device-DPR change.

This preset deliberately replaces screen-space AO and HDR MSAA to reduce GPU
work. It preserves cast shadows, blob shadows, voxel geometry, HDR bloom/grade
and default DPR. Contact areas are lighter/flatter and fine edges or letter
strokes can soften. Static Intro/Museum inspection found readable labels and
separate object outlines; particle motion and temporal shimmer remain open
visual checks. This is a visual tradeoff, not equivalent rendering. The
[6 ms delivery plan](../plans/task_plan_gpu_6ms.md) owns measurements and their
scope: the warm Museum replay meets p95 4.375 ms, with p99 6.343 ms and 7/462
frames above 6 ms at 1081×608 internal pixels. Cold entry, other hardware/levels
and comprehensive temporal/particle visuals remain unverified. The earlier
[AO copy plan](../plans/task_plan_n8ao_copy_optimization.md)
retains historical evidence for the retired pipeline.

Entity visuals are cached `EntityVisual` records:

- Sprite-backed objects extrude pixel art into voxel geometry with raised facing
  arrows. Exposed voxel faces merge only when direction, plane and exact color
  agree; silhouettes, holes and relief stay intact. TEXT/glyph cards use textured
  plates; vetoed text gets a pixel X.
- Plates share `board-3d-plate-atlas.ts`. Atlas UV origin and tint are instance
  attributes; overflow falls back to per-spec materials. Plate-to-plate changes
  update attributes without replacing the same silhouette's shadow caster.
- Voxel animation frames share merged geometry. Vertex `aFrameIx` and instance
  `aFrame` select triangles in both visible and custom shadow-depth shaders;
  changing frame does not create another geometry batch. YOU outlines retain
  real per-frame geometry and follow an outline anchor.
- Stack order and ground-hug classification come from `src/view/stack-policy.ts`
  through `board-3d-shared-layout.ts`; no second renderer vocabulary. Autotile
  masks come from the shared pixel pipeline.

`board-3d-node-sync.ts` diffs item IDs, creating, retargeting and despawning
nodes. Pose code advances move/yaw/spawn/despawn/pulse animations and camera-facing
cards. Ground rebuilds per board; effects are one particle layer plus a mood
signal applied by the view controller.

## Batches and GPU work

Nodes retain scene-external meshes as transform carriers. `board-3d-node-batches.ts`
mirrors them into instanced card/voxel batches and one blob-shadow batch. Plate
atlas batches combine specs; voxel batches combine frames. Particles are also
instanced, with per-instance color/opacity and camera-depth ordering.
Flat plate lids, camera-facing particle quads and coplanar blob shadows use
`forceSinglePass` to avoid Three.js's separate back/front transparent draws.
Keep this scoped to these surfaces; mixed-facing or intersecting transparent
geometry can depend on that draw ordering.

Slots come from a free list. Freeing trailing slots immediately shrinks
`InstancedMesh.count` to the highest live slot; an empty batch submits zero
instances and reuses slot zero on its next allocation. Interior holes remain
until the highest live slot, preserving its index. Buffer capacity stays cached
for reuse instead of forcing reallocations on every board change.

Matrix, atlas cell/tint and frame-selector uploads have separate dirty ranges.
A pose-only update uploads matrices without resending unchanged selectors;
a frame-only update uploads `aFrame` without invalidating matrices. Fresh or
grown buffers still receive a full initial upload. Resource release and slot
migration must preserve these distinctions.

When growing owned plate/frame/shadow buffers, dispose the geometry's GPU storage
before replacing its instance attributes. Three.js releases only attributes still
attached when disposal runs; removing or replacing them first hides old buffers
from teardown. Shared cached geometry remains owned by the factory.

## Render scheduling and lifetime

The runtime renders on state/size changes, active pose tweens and finite effects;
it stops RAF when settled. Idle sprite/pose updates use a slow mounted timer,
not a perpetual animation loop. A camera change reposes settled billboards.

- During animation, quality tiers target 60 FPS except the lowest at 30 FPS;
  changes, resize and final poses render immediately.
- `shadowMap.autoUpdate` is false. Dirty state accumulates until a real render;
  meaningful caster movement, add/remove, silhouette/flag migration and camera
  changes refresh shadows. Idle stretch, wobble frame selection and mood-only
  frames skip this expensive pass.
- ResizeObserver provides viewport changes; a per-tick size fallback exists
  when unavailable. DPR changes synchronize renderer/composer sizing.
- The quality ladder measures consecutive animating RAF gaps, excluding idle
  samples and capping stalls. Sustained pressure lowers the DPR ceiling with a
  cooldown and no automatic upward bounce; the lowest tier also caps 30 FPS.
  One verdict skips ceilings that cannot change the device's effective DPR,
  stopping at a real resize or FPS change. Exact budgets belong to config.
- Menu-idle preload can create the renderer and run detached `prewarm()` once,
  compiling regular, instanced and shadow-depth material variants before entry.
- Unmount releases board activity/observers; dispose cancels RAF/timers, releases
  owned resources, including light shadow targets, and blocks later work,
  including pending async mount results. Composer disposal delegates pass-owned
  resources to each pass; count actual GL allocations when auditing dependencies.

Lifecycle tests cover stopping, release, size changes and post-dispose guards.
Browser use and the app probe are in [the documentation map](./README.md).
For performance claims distinguish submitted instances/upload ranges from actual
GPU elapsed time; one is not a measurement of the other.
Measure fixed inputs after shader prewarm at the same viewport, DPR and quality
tier; report entry, idle and active play separately. Whole-frame hardware timer
queries measure a different scope from synchronous CPU `step()` or RAF callback
time. Capture screenshots after timing; a tier change invalidates a direct GPU
before/after comparison. The CPU benchmark command is in the documentation map.

## Pixel art and remaining observations

`pixel-sprites/index.ts` merges authored sprites over generated official
silhouettes. `data/*.ts` stores authored frames/volumes; `derive.ts` owns frame
size/derivation; `parts.ts` composes volumes; `voxel.ts` makes geometry and
`blit.ts` paints previews. `recolor.ts` is authoring support. Official generated
sprite data is regenerated through the [data import chain](./level-data.md).

Two inherited observations remain unverified work, not current defect claims:

- Entry previously showed a long mount+sync frame after shader prewarm; obtain a
  fresh profile before considering spec construction slicing or mount separation.
- Recheck drum-face readability and fire/bubble frame consistency when editing
  those sprites. The earlier art pass left these visual checks open.
