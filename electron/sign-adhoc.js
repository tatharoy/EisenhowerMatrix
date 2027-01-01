const { execFileSync } = require("child_process");
const path = require("path");

// A local ("ad-hoc") signature, no certificate needed. macOS is unreliable
// about asking for microphone access on behalf of a wholly unsigned app.
exports.default = async ({ appOutDir, packager, electronPlatformName }) => {
  if (electronPlatformName !== "darwin") return;
  const app = path.join(appOutDir, `${packager.appInfo.productFilename}.app`);
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", app], { stdio: "inherit" });
};
