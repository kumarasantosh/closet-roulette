// Android: ask for the panel's highest refresh rate at the current resolution
// (spec §14.3). Many phones otherwise run apps at 60 Hz on a 90/120 Hz screen.
// The OS still wins if the user picked "Standard" or Battery Saver is on.
const { withMainActivity } = require('expo/config-plugins');

const MARKER = '// closet-roulette: high refresh rate';
const SNIPPET = `
    ${MARKER}
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      display?.let { d ->
        val current = d.mode
        val best = d.supportedModes
          .filter { it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight }
          .maxByOrNull { it.refreshRate }
        if (best != null) {
          window.attributes = window.attributes.apply { preferredDisplayModeId = best.modeId }
        }
      }
    }`;

module.exports = function withHighRefreshRate(config) {
  return withMainActivity(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (cfg.modResults.language !== 'kt' || src.includes(MARKER)) return cfg;
    if (!src.includes('import android.os.Build')) src = src.replace(/(package [^\n]+\n)/, '$1\nimport android.os.Build\n');
    src = src.replace(/super\.onCreate\((null|savedInstanceState)\)/, (m) => `${m}${SNIPPET}`);
    cfg.modResults.contents = src;
    return cfg;
  });
};
