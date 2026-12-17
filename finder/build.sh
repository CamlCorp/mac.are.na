#!/bin/sh
# Builds "Are.na Finder.app" (an empty host app carrying the Finder Sync extension), signs it to run
# locally, installs it in ~/Applications and turns the extension on. Run: npm run finder
set -e
cd "$(dirname "$0")"
OUT=build
HOST="$OUT/Are.na Finder.app"
EXT="$HOST/Contents/PlugIns/ArenaFinderSync.appex"
DEST="$HOME/Applications/Are.na Finder.app"
EXT_ID=na.are.desktop.finder.sync
TARGET="$(uname -m)-apple-macos12.0"

rm -rf "$OUT"
mkdir -p "$HOST/Contents/MacOS" "$EXT/Contents/MacOS" "$EXT/Contents/Resources"

# ---- extension ----
swiftc -O -parse-as-library -application-extension -module-name ArenaFinderSync -target "$TARGET" \
  -framework Cocoa -framework FinderSync -Xlinker -e -Xlinker _NSExtensionMain \
  ArenaFinderSync.swift -o "$EXT/Contents/MacOS/ArenaFinderSync"
node icon.js "$EXT/Contents/Resources/arena.png"
cat > "$EXT/Contents/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>na.are.desktop.finder.sync</string>
  <key>CFBundleExecutable</key><string>ArenaFinderSync</string>
  <key>CFBundleName</key><string>Add to Are.na</string>
  <key>CFBundleDisplayName</key><string>Add to Are.na</string>
  <key>CFBundlePackageType</key><string>XPC!</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSExtension</key><dict>
    <key>NSExtensionAttributes</key><dict/>
    <key>NSExtensionPointIdentifier</key><string>com.apple.FinderSync</string>
    <key>NSExtensionPrincipalClass</key><string>ArenaFinderSync.FinderSync</string>
  </dict>
</dict></plist>
EOF

# ---- host app (does nothing itself; it only carries the extension) ----
printf 'import Foundation\n' > "$OUT/host.swift"
swiftc -O -target "$TARGET" "$OUT/host.swift" -o "$HOST/Contents/MacOS/ArenaFinder"
cat > "$HOST/Contents/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>na.are.desktop.finder</string>
  <key>CFBundleExecutable</key><string>ArenaFinder</string>
  <key>CFBundleName</key><string>Are.na Finder</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>LSUIElement</key><true/>
</dict></plist>
EOF

# ---- sign to run locally (ad hoc); extensions must be sandboxed ----
cat > "$OUT/ext.entitlements" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>com.apple.security.app-sandbox</key><true/>
</dict></plist>
EOF
xattr -cr "$HOST"   # codesign refuses bundles carrying Finder/quarantine attributes
codesign --force --sign - --entitlements "$OUT/ext.entitlements" "$EXT"
codesign --force --sign - "$HOST"

# ---- install + enable ----
pluginkit -e ignore -i "$EXT_ID" 2>/dev/null || true
mkdir -p "$HOME/Applications"
rm -rf "$DEST"
cp -R "$HOST" "$DEST"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$DEST"
pluginkit -a "$DEST/Contents/PlugIns/ArenaFinderSync.appex"
pluginkit -e use -i "$EXT_ID"
killall Finder 2>/dev/null || true
echo "Installed $DEST"
pluginkit -m -v -i "$EXT_ID"
