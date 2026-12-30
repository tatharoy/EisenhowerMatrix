import Capacitor
import AppIntents

/// Passes the GitHub settings from the web code to the Keychain.
@objc(SiriBridgePlugin)
public class SiriBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SiriBridgePlugin"
    public let jsName = "SiriBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setConfig", returnType: CAPPluginReturnPromise),
    ]

    @objc func setConfig(_ call: CAPPluginCall) {
        if let token = call.getString("token"), let owner = call.getString("repoOwner"), let repo = call.getString("repoName") {
            GithubKeychain.save(GithubConfig(token: token, repoOwner: owner, repoName: repo, branch: call.getString("branch") ?? "main"))
        } else {
            GithubKeychain.save(nil)
        }
        // Refresh the task names Siri knows about.
        if #available(iOS 16.0, *) { EisenhowerShortcuts.updateAppShortcutParameters() }
        call.resolve()
    }
}

class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(SiriBridgePlugin())
    }
}
