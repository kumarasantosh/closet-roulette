// expo-widgets@57 builds its bundle with unquoted paths, which breaks when the
// project lives in a folder with a space (".../Wear Daily/..."). Quote them.
// Runs on postinstall; safe to run repeatedly.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'node_modules', 'expo-widgets');
const edits = [
  ['ios/ExpoWidgets.podspec', `'bash -l -c "$PODS_TARGET_SRCROOT/../scripts/xcode-build-bundle.sh"'`, `'bash -l "$PODS_TARGET_SRCROOT/../scripts/xcode-build-bundle.sh"'`],
  ['scripts/xcode-build-bundle.sh', 'PROJECT_DIR_BASENAME=$(basename $PROJECT_DIR)', 'PROJECT_DIR_BASENAME=$(basename "$PROJECT_DIR")'],
];
for (const [rel, from, to] of edits) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) continue;
  const src = fs.readFileSync(file, 'utf8');
  if (src.includes(from)) {
    fs.writeFileSync(file, src.replace(from, to));
    console.log(`[patch-expo-widgets] patched ${rel}`);
  }
}
