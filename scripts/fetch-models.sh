#!/bin/sh
# Downloads the TrustMark P models published by Adobe (MIT), and checks them.
set -eu
cd "$(dirname "$0")/.."
mkdir -p models
fetch() {
  [ -f "models/$1" ] || curl -fsSL -o "models/$1" "https://cai-watermark.adobe.net/watermarking/trustmark-models/$1"
  echo "$2  models/$1" | sha256sum -c -
}
fetch encoder_P.onnx 053441c9c9f05fc158ccba71c610d9d58fcd2c82d1912bf0ffcee988cf2f74c8
fetch decoder_P.onnx be6d7c33f8a7b376f179e75f3f7c58ff816a9ac7bb6d37fd0a729a635f624c35
