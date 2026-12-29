#!/bin/sh
# Fetches the MediaPipe hand and face models into vendor/models (kept out of git).
# `get-models.sh --check` only says whether all of them are there.
# Terms: the MediaPipe models are Apache 2.0; Robust Video Matting is GPL-3.0.
set -e
cd "$(dirname "$0")/../.."; mkdir -p vendor/models
if [ "$1" = --check ]; then for f in hand_landmarker.task face_detector.tflite rvm_fp32.onnx; do [ -s "vendor/models/$f" ] || exit 1; done; exit 0; fi
echo "Getting the hand, face and person models (about 25 MB)"
b=https://storage.googleapis.com/mediapipe-models
get() { [ -s "vendor/models/$1" ] || { curl -fsSL --retry 3 -o "vendor/models/$1.part" "$2" && mv "vendor/models/$1.part" "vendor/models/$1"; }; }
get hand_landmarker.task   "$b/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task"
get face_detector.tflite   "$b/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite"
get rvm_fp32.onnx          "https://github.com/PeterL1n/RobustVideoMatting/releases/download/v1.0.0/rvm_mobilenetv3_fp32.onnx"
