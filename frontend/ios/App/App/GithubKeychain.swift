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

    /// Saves, or with nil removes, the settings. Returns false if the Keychain refused.
    static func save(_ config: GithubConfig?) -> Bool {
        guard let config else {
            let status = SecItemDelete(query as CFDictionary)
            return status == errSecSuccess || status == errSecItemNotFound
        }
        guard let data = try? JSONEncoder().encode(config) else { return false }
        let values: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        let status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        if status != errSecItemNotFound { return status == errSecSuccess }
        return SecItemAdd(query.merging(values) { _, new in new } as CFDictionary, nil) == errSecSuccess
    }

    static func load() -> GithubConfig? {
        var find = query
        find[kSecReturnData as String] = true
        var result: AnyObject?
        guard SecItemCopyMatching(find as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data
        else { return nil }
        return try? JSONDecoder().decode(GithubConfig.self, from: data)
    }

    static func store() throws -> TaskStore {
        guard let config = load() else { throw StoreError.notConnected }
        var store = TaskStore(config: config)
        #if targetEnvironment(simulator)
        // Lets the simulator run against a local fake GitHub.
        if let base = UserDefaults.standard.string(forKey: "gh_api_base") { store.apiBase = base }
        #endif
        return store
    }
}
