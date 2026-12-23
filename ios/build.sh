#!/bin/zsh
# Builds the iPhone app for a real device, unsigned. To put it on a phone: open DeskHologram.xcodeproj in Xcode, choose your team, press Run.
cd "${0:A:h}"; xcodegen -q && xcodebuild -project DeskHologram.xcodeproj -scheme DeskHologram -sdk iphoneos -configuration Release -derivedDataPath build -jobs 4 -quiet CODE_SIGNING_ALLOWED=NO build && echo "built: $(ls -d $PWD/build/Build/Products/Release-iphoneos/*.app)"
