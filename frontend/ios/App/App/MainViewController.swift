import Capacitor
import AppIntents

/// Native pieces the web code needs: the Keychain, iOS Settings and speech.
@objc(SiriBridgePlugin)
public class SiriBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SiriBridgePlugin"
    public let jsName = "SiriBridge"
    private lazy var speech = SpeechListener()
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getConfig", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setConfig", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openNotificationSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startSpeech", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopSpeech", returnType: CAPPluginReturnPromise),
    ]

    @objc func getConfig(_ call: CAPPluginCall) {
        guard let config = GithubKeychain.load() else { return call.resolve() }
        call.resolve([
            "token": config.token, "repoOwner": config.repoOwner,
            "repoName": config.repoName, "branch": config.branch,
        ])
    }

    @objc func setConfig(_ call: CAPPluginCall) {
        var config: GithubConfig?
        if let token = call.getString("token"), let owner = call.getString("repoOwner"), let repo = call.getString("repoName") {
            config = GithubConfig(token: token, repoOwner: owner, repoName: repo, branch: call.getString("branch") ?? "main")
        }
        guard GithubKeychain.save(config) else { return call.reject("Could not save to the Keychain.") }
        // Refresh the task names Siri knows about.
        if #available(iOS 16.0, *) { EisenhowerShortcuts.updateAppShortcutParameters() }
        call.resolve()
    }

    @objc func startSpeech(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.speech.start { text, error in
                var reply: PluginCallResultData = ["text": text]
                if let error { reply["error"] = error }
                call.resolve(reply)
            }
        }
    }

    @objc func stopSpeech(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.speech.stop()
            call.resolve()
        }
    }

    @objc func openAppSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }

    @objc func openNotificationSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var link = UIApplication.openSettingsURLString
            if #available(iOS 16.0, *) { link = UIApplication.openNotificationSettingsURLString }
            if let url = URL(string: link) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }
}

class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(SiriBridgePlugin())
    }
}
