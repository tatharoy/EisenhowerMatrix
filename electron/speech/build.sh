#!/bin/sh
# Builds the Mac speech helper (needs Xcode).
set -e
cd "$(dirname "$0")"
mkdir -p bin
swiftc -O -o bin/speech-helper main.swift ../../frontend/ios/App/App/SpeechListener.swift \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker Info.plist
