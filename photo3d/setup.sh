#!/bin/zsh
# Gets what the photo-to-3D tool needs. Safe to run twice.
# Terms: TripoSR code and weights are MIT; rembg is MIT, and the cut-out model it downloads (IS-Net) is Apache 2.0.
cd "${0:A:h}"; set -e
[ -d src/tsr ] || { rm -rf src; git clone -q https://github.com/VAST-AI-Research/TripoSR src; git -C src checkout -q 107cefd; }
[ -x .venv/bin/python ] || uv venv -q --python 3.12 .venv
uv pip install -q --python .venv/bin/python torch 'transformers==4.46.3' omegaconf einops trimesh scipy networkx scikit-image pillow 'rembg[cpu]' huggingface-hub 'numpy<2.3'
