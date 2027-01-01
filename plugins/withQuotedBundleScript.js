// The SDK 57 Xcode template runs the React Native bundle script via an unquoted
// backtick substitution, which word-splits when the project path has a space
// (".../Wear Daily/..."). Rewrite it as a quoted "$(...)" call.
const { withXcodeProject } = require('expo/config-plugins');

module.exports = function withQuotedBundleScript(config) {
  return withXcodeProject(config, (cfg) => {
    const phases = cfg.modResults.hash.project.objects.PBXShellScriptBuildPhase || {};
    for (const phase of Object.values(phases)) {
      if (typeof phase !== 'object' || typeof phase.shellScript !== 'string') continue;
      if (!phase.shellScript.includes('react-native-xcode.sh')) continue;
      // shellScript is stored as an escaped string literal in the pbxproj.
      phase.shellScript = phase.shellScript.replace(
        /`\\"\$NODE_BINARY\\" --print \\"(.*?react-native-xcode\.sh')\\"`/,
        (_m, inner) => `\\"$(\\"$NODE_BINARY\\" --print \\"${inner}\\")\\"`,
      );
    }
    return cfg;
  });
};
