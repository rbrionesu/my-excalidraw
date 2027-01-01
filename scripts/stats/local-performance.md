# Local editor performance

The comparison uses the original production Docker build at `4813c766` and the optimized build at `54b4a9ea`. The benchmark seeds both builds with the same drawing on the same machine. Lower times and smaller transfers are better.

## Browser measurements

Chromium 145.0.7632.6 ran headless at 1440 × 900 on an AMD Ryzen 7 8845HS using Windows and Docker Desktop. Each scenario used six fresh contexts per build with alternating order, unthrottled loopback networking and service workers blocked. The table reports medians across loads. The mixed scene has 2,000 shapes, labels, lines, arrows and strokes.

| Metric | Before | After | Change | p-value |
| --- | --: | --: | --: | --: |
| Empty editor ready | 283 ms | 255 ms | −10.0% | 0.310 |
| First draw of mixed scene | 722 ms | 720 ms | −0.3% | 0.818 |
| Transfer through first draw | 2,184.1 KiB | 729.9 KiB | −66.6% | <0.001 |
| Save on blur after panning | 5.2 ms | 1.1 ms | −78.7% | 0.002 |
| Mean frame work during pan and zoom | 8.8 ms | 9.0 ms | +2.4% | 0.180 |
| 95th percentile frame work | 19.7 ms | 20.5 ms | +4.2% | 0.589 |
| Frames longer than 50 ms | 0 | 0 | 0 | 1.000 |

The script computes percentages before rounding. The improvement in save time and reduction in transferred bytes were consistent. The timing differences for startup and pan and zoom did not reach the script's 0.05 significance threshold. These workloads do not establish an overall 80% speedup.

The save scenario pans and dispatches a blur event to flush the pending save. It checks the stored scroll position each time and measures synchronous event handling, excluding the debounce delay and asynchronous image storage. Each sample averages 20 flushes after two warm-ups. The pan and zoom scenario measures the browser's main-thread work across 260 animation frames.

## Isolated operations

| Mean duration | Samples per build | Before | After | Change |
| --- | --: | --: | --: | --: |
| Visibility of 10,000 rectangles | 30 | 171.29 ms | 31.28 ms | −81.7% |
| Pan without editing 2,000 rectangles | 100 | 1.370 ms | 0.178 ms | −87.0% |
| Edit one of 2,000 rectangles | 100 | 1.222 ms | 1.292 ms | +5.7% |

The visibility test ran five warm-ups and each save test ran ten. The single-edit case still rewrites the drawing and now records its element versions. Its mean increased by 0.070 ms, within the reported relative margins of error of 5.7% and 6.5%.

Vitest runs on Node.js 26.15.1 with jsdom and simulated local storage. Visibility measurements cover 60 diagonal pan steps with a warm render map, excluding painting. The autosave tests time the synchronous part of a flush. The optimization retains a serialized copy of the last saved scene plus element references and versions. An edit, removal, reorder or different stored payload triggers serialization again.

## Build and cleanup

- Locked packages fell from 1,196 to 1,177. The Linux Docker install went from 1,102 packages to 1,083. Removed two unused Vite plugins and a redundant direct app dependency.
- The application and build configuration lost 323 lines and gained 172, excluding tests, benchmarks, documentation and the lockfile. The local scene now goes through one restoration pass instead of two.
- Docker image size from `docker image inspect` went from 77,073,707 to 62,722,167 bytes. The runtime image omits source maps and serves precompressed assets where supported. A source-only rebuild reused the dependency layer.

## Reproduce

Use a clean checkout of the optimized revision with pnpm and a recent Docker Desktop installed. Run the commands below in PowerShell. The temporary checkout contains the original source and copies of the same benchmark files. Run the benchmarks sequentially while other heavy tasks are idle.

```powershell
pnpm.cmd install --frozen-lockfile
pnpm.cmd exec playwright install chromium --only-shell
$base = Join-Path $env:TEMP ("my-excalidraw-base-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $base
git archive -o "$base/base.tar" 4813c766
tar.exe -xf "$base/base.tar" -C $base
docker build -t my-excalidraw:baseline $base
docker run -d --rm --name my-excalidraw-baseline -p 127.0.0.1:15178:80 my-excalidraw:baseline
docker compose up -d --build --wait
docker image inspect my-excalidraw:baseline my-excalidraw-excalidraw:latest --format '{{.Size}}'
node scripts/stats/perf.mjs --compare --base http://127.0.0.1:15178 --url http://127.0.0.1:5178 --unthrottled --iterations 6 --scenario oss-editor,oss-large-scene,local-pan-save,oss-pan-zoom --out "$base/browser.json"
docker stop my-excalidraw-baseline
docker image rm my-excalidraw:baseline

$bench = @("excalidraw-app/tests/LocalData.bench.ts", "packages/excalidraw/tests/viewport.bench.ts")
foreach ($file in $bench) { Copy-Item -LiteralPath $file -Destination "$base/$file" }
Push-Location $base
pnpm.cmd install --frozen-lockfile
pnpm.cmd exec vitest bench --run @bench --outputJson "$base/before.json"
Pop-Location
pnpm.cmd exec vitest bench --run @bench --outputJson "$base/after.json"
```

The original app uses the same storage keys as the optimized app. These benchmarks use isolated browser contexts and synthetic drawings.
