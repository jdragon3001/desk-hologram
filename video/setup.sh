#!/bin/zsh
# Gets what the phone-video solver needs: Python packages, Depth Anything 3 (code and, on first use, about 3 GB of weights). Safe to run twice.
# Terms: Depth Anything 3 code and the two models used here (DA3-LARGE-1.1, DA3METRIC-LARGE) are Apache 2.0.
# `setup.sh rivals` also gets VGGT for the bake-off; its weights (VGGT-1B) are for non-commercial use only.
cd "${0:A:h}"; set -e
command -v uv >/dev/null || { echo "uv is missing. Install it with: brew install uv"; exit 1; }
command -v ffmpeg >/dev/null || { echo "ffmpeg is missing. Install it with: brew install ffmpeg"; exit 1; }
[ -d third_party/da3/src ] || { git clone -q https://github.com/ByteDance-Seed/Depth-Anything-3 third_party/da3; git -C third_party/da3 checkout -q 3d835ec; }
[ -x .venv/bin/python ] || uv venv -q --python 3.12 .venv
uv pip install -q --python .venv/bin/python torch torchvision numpy scipy opencv-python-headless einops omegaconf addict safetensors huggingface-hub pillow trimesh networkx
[ "$1" = rivals ] || exit 0
[ -d third_party/vggt/vggt ] || { git clone -q https://github.com/facebookresearch/vggt third_party/vggt; git -C third_party/vggt checkout -q a288dd0; }
uv pip install -q --python .venv/bin/python pycolmap onnxruntime
