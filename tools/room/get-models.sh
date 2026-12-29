#!/bin/sh
# Downloads the room models once into vendor/models (git-ignored). Safe to run again. `get-models.sh all` also fetches the bake-off losers.
# `get-models.sh --check` only says whether the needed ones are there.
# Terms: Depth Anything 2 and 3 small are Apache 2.0. MoGe-2 small is CC BY-NC-SA 4.0: NOT for commercial use. The bake-off extras that hold
# Apple's Depth Pro 2 (dp2*) are for research only; the app does not use them.
set -e
D="$(cd "$(dirname "$0")/../.." && pwd)/vendor/models"; mkdir -p "$D"
if [ "$1" = --check ]; then for f in dav2s_fp16 moge2s_fp16; do [ -s "$D/$f.onnx" ] || exit 1; done; exit 0; fi
echo "Getting the room models (about 120 MB). One of them, MoGe-2, is licensed for non-commercial use only (CC BY-NC-SA 4.0)."
get() {  # 6 ranges at once: Hugging Face is slow per connection
  F="$D/$1"; U="https://huggingface.co/$2"; [ -s "$F" ] && return 0; echo "downloading $1"
  N=$(curl -fsIL "$U" | tr -d '\r' | awk 'tolower($1)=="content-length:"{n=$2} END{print n}'); C=$((N / 6 + 1)); i=0
  while [ $i -lt 6 ]; do curl -fsL --retry 5 -r $((i * C))-$(((i + 1) * C - 1)) -o "$F.part$i" "$U" & i=$((i + 1)); done; wait
  cat "$F.part0" "$F.part1" "$F.part2" "$F.part3" "$F.part4" "$F.part5" > "$F.part"; rm -f "$F".part?
  [ "$(wc -c < "$F.part" | tr -d ' ')" = "$N" ] && mv "$F.part" "$F" || { rm -f "$F.part"; echo "failed: $1" >&2; exit 1; }
}
get dav2s_fp16.onnx        onnx-community/depth-anything-v2-small/resolve/main/onnx/model_fp16.onnx
get moge2s_fp16.onnx       1kaiser/solv3r-moge-depthpro2-webgpu/resolve/main/onnx/moge2_vits_fp16.onnx
[ "$1" = all ] || exit 0
get da3s_fp16.onnx         en970/depth-anything-v3-small-onnx/resolve/main/onnx/model_fp16.onnx
get dav2s_indoor_fp16.onnx Rishabh12j/depth-anything-v2-metric-indoor-small-ONNX/resolve/main/onnx/model_fp16.onnx
get dp2s_fp16.onnx         christianengel/DepthPro2-S-ONNX/resolve/main/onnx/384x672/model_fp16.onnx
get dp2s_stream4_fp16.onnx christianengel/DepthPro2-S-ONNX/resolve/main/onnx/384x672/model_stream4_fp16.onnx
get dp2focal_fp16.onnx     christianengel/DepthPro2-focal-ONNX/resolve/main/onnx/384x672/focal_fp16.onnx
get metric3d_s_fp16.onnx   onnx-community/metric3d-vit-small/resolve/main/onnx/model_fp16.onnx
