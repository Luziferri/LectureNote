// Ad-hoc signs the .app so it launches on Apple Silicon without a paid Developer ID.
// (arm64 binaries must carry at least an ad-hoc signature; editing Info.plist breaks Electron's original one.)
const { execFileSync } = require('node:child_process');
const path = require('node:path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  const entitlements = path.join(__dirname, '..', 'build', 'entitlements.mac.plist');
  console.log(`  • ad-hoc signing ${appPath}`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', '--entitlements', entitlements, appPath], {
    stdio: 'inherit',
  });
};
