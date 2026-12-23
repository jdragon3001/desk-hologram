#!/bin/sh
# Downloads the room models once into vendor/models (git-ignored). Safe to run again. `get-models.sh all` also fetches the bake-off losers.
set -e
D="$(cd "$(dirname "$0")/../.." && pwd)/vendor/models"; mkdir -p "$D"
get() {  # 6 ranges at once: Hugging Face is slow per connection
  F="$D/$1"; U="https://huggingface.co/$2"; [ -s "$F" ] && return 0; echo "downloading $1"
  N=$(curl -fsIL "$U" | tr -d '\r' | awk 'tolower($1)=="content-length:"{n=$2} END{print n}'); C=$((N / 6 + 1)); i=0
  while [ $i -lt 6 ]; do curl -fsL --retry 5 -r $((i * C))-$(((i + 1) * C - 1)) -o "$F.part$i" "$U" & i=$((i + 1)); done; wait
  cat "$F.part0" "$F.part1" "$F.part2" "$F.part3" "$F.part4" "$F.part5" > "$F.part"; rm -f "$F".part?
  [ "$(wc -c < "$F.part" | tr -d ' ')" = "$N" ] && mv "$F.part" "$F" || { rm -f "$F.part"; echo "failed: $1" >&2; exit 1; }
}
get dav2s_fp16.onnx        onnx-community/depth-anything-v2-small/resolve/main/onnx/model_fp16.onnx
get da3s_fp16.onnx         en970/depth-anything-v3-small-onnx/resolve/main/onnx/model_fp16.onnx
get moge2s_fp16.onnx       1kaiser/solv3r-moge-depthpro2-webgpu/resolve/main/onnx/moge2_vits_fp16.onnx
[ "$1" = all ] || exit 0
get dav2s_indoor_fp16.onnx Rishabh12j/depth-anything-v2-metric-indoor-small-ONNX/resolve/main/onnx/model_fp16.onnx
get dp2s_fp16.onnx         christianengel/DepthPro2-S-ONNX/resolve/main/onnx/384x672/model_fp16.onnx
get dp2s_stream4_fp16.onnx christianengel/DepthPro2-S-ONNX/resolve/main/onnx/384x672/model_stream4_fp16.onnx
get dp2focal_fp16.onnx     christianengel/DepthPro2-focal-ONNX/resolve/main/onnx/384x672/focal_fp16.onnx
get metric3d_s_fp16.onnx   onnx-community/metric3d-vit-small/resolve/main/onnx/model_fp16.onnx
