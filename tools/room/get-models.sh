#!/bin/sh
# Downloads the room models once into vendor/models (git-ignored). Safe to run again. `get-models.sh all` also fetches the bake-off losers.
set -e
D="$(cd "$(dirname "$0")/../.." && pwd)/vendor/models"; mkdir -p "$D"
get() { [ -s "$D/$1" ] && return 0; echo "downloading $1"; mkdir -p "$(dirname "$D/$1")"; curl -fL --retry 3 -s -o "$D/$1.part" "https://huggingface.co/$2" && mv "$D/$1.part" "$D/$1"; }
get dav2s_fp16.onnx        onnx-community/depth-anything-v2-small/resolve/main/onnx/model_fp16.onnx
get da3s_fp16.onnx         en970/depth-anything-v3-small-onnx/resolve/main/onnx/model_fp16.onnx
get moge2s_fp16.onnx       1kaiser/solv3r-moge-depthpro2-webgpu/resolve/main/onnx/moge2_vits_fp16.onnx
[ "$1" = all ] || exit 0
get dav2s_indoor_fp16.onnx Rishabh12j/depth-anything-v2-metric-indoor-small-ONNX/resolve/main/onnx/model_fp16.onnx
get dp2s_fp16.onnx         christianengel/DepthPro2-S-ONNX/resolve/main/onnx/384x672/model_fp16.onnx
get dp2s_stream4_fp16.onnx christianengel/DepthPro2-S-ONNX/resolve/main/onnx/384x672/model_stream4_fp16.onnx
get dp2focal_fp16.onnx     christianengel/DepthPro2-focal-ONNX/resolve/main/onnx/384x672/focal_fp16.onnx
get metric3d_s_fp16.onnx   onnx-community/metric3d-vit-small/resolve/main/onnx/model_fp16.onnx
