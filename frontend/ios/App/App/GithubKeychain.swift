// The GitHub settings, kept in the Keychain so Siri actions can read them
// without opening the web view.
import Foundation
import Security

enum GithubKeychain {
    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "eisenhower.github",
        kSecAttrAccount as String: "config",
    ]

    static func save(_ config: GithubConfig?) {
        SecItemDelete(query as CFDictionary)
        guard let config, let data = try? JSONEncoder().encode(config) else { return }
        var item = query
        item[kSecValueData as String] = data
        item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(item as CFDictionary, nil)
    }

    static func store() throws -> TaskStore {
        var find = query
        find[kSecReturnData as String] = true
        var result: AnyObject?
        guard SecItemCopyMatching(find as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data,
              let config = try? JSONDecoder().decode(GithubConfig.self, from: data)
        else { throw StoreError.notConnected }
        var store = TaskStore(config: config)
        #if targetEnvironment(simulator)
        // Lets the simulator run against a local fake GitHub.
        if let base = UserDefaults.standard.string(forKey: "gh_api_base") { store.apiBase = base }
        #endif
        return store
    }
}
