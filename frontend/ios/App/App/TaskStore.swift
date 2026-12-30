// Task changes made by Siri. Talks to the same GitHub files as the web code in
// frontend/src/githubApi.js. Records are kept as dictionaries so that fields
// this file doesn't know about are written back untouched.
import Foundation

struct GithubConfig: Codable {
    let token: String
    let repoOwner: String
    let repoName: String
    let branch: String
}

enum StoreError: LocalizedError {
    case notConnected, badFile, notFound, message(String)

    var errorDescription: String? {
        switch self {
        case .notConnected: return "Open Eisenhower Matrix and connect it to GitHub first."
        case .badFile: return "The tasks file is not in a recognized format."
        case .notFound: return "That task no longer exists."
        case .message(let text): return text
        }
    }
}

typealias TaskRecord = [String: Any]
typealias Transport = (URLRequest) async throws -> (Data, Int)

struct TaskStore {
    let config: GithubConfig
    var apiBase = "https://api.github.com"
    var transport: Transport = { request in
        let (data, response) = try await URLSession.shared.data(for: request)
        return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
    }

    // MARK: GitHub contents API

    private func request(query: String = "") -> URLRequest {
        let url = "\(apiBase)/repos/\(config.repoOwner)/\(config.repoName)/contents/tasks.json\(query)"
        var request = URLRequest(url: URL(string: url)!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        request.setValue("Bearer \(config.token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        return request
    }

    private func failure(_ status: Int) -> StoreError {
        switch status {
        case 401: return .message("GitHub rejected the token.")
        case 403: return .message("The GitHub token is not allowed to change your tasks.")
        case 404: return .message("GitHub could not find your tasks file.")
        default: return .message("GitHub returned error \(status).")
        }
    }

    private func read() async throws -> (file: [String: Any], sha: String) {
        let branch = config.branch.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "main"
        let (data, status) = try await transport(request(query: "?ref=\(branch)"))
        guard status == 200 else { throw failure(status) }
        guard let body = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let sha = body["sha"] as? String,
              let encoded = body["content"] as? String,
              let decoded = Data(base64Encoded: encoded, options: .ignoreUnknownCharacters)
        else { throw StoreError.badFile }
        let json = try JSONSerialization.jsonObject(with: decoded)
        // Never treat an unrecognized file as empty: saving would wipe it.
        if let list = json as? [TaskRecord] { return (["tasks": list], sha) }
        guard let file = json as? [String: Any], file["tasks"] is [TaskRecord] else { throw StoreError.badFile }
        return (file, sha)
    }

    func list() async throws -> [TaskRecord] {
        try await read().file["tasks"] as! [TaskRecord]
    }

    /// Reads, applies `change`, writes. Starts over if another device saved in between.
    private func mutate<T>(_ message: String, _ change: (inout [TaskRecord]) throws -> T) async throws -> T {
        for attempt in 1... {
            var (file, sha) = try await read()
            var tasks = file["tasks"] as! [TaskRecord]
            let result = try change(&tasks)
            file["tasks"] = tasks
            let content = try JSONSerialization.data(withJSONObject: file, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
            var put = request()
            put.httpMethod = "PUT"
            put.httpBody = try JSONSerialization.data(withJSONObject: [
                "message": message, "content": content.base64EncodedString(), "sha": sha, "branch": config.branch,
            ])
            let (_, status) = try await transport(put)
            if status == 200 || status == 201 { return result }
            if status != 409 || attempt >= 3 { throw failure(status) }
        }
        fatalError("unreachable")
    }

    private func edit<T>(_ id: String, _ message: String, _ change: (inout TaskRecord) throws -> T) async throws -> T {
        try await mutate(message) { tasks in
            guard let i = tasks.firstIndex(where: { $0["id"] as? String == id }) else { throw StoreError.notFound }
            return try change(&tasks[i])
        }
    }

    // MARK: Dates

    static func day(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.calendar = Calendar(identifier: .gregorian)
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }

    static func timestamp(_ date: Date) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.string(from: date)
    }

    // MARK: Changes

    static func flags(_ quadrant: String) -> (urgent: Any, important: Any) {
        switch quadrant {
        case "do": return (true, true)
        case "schedule": return (false, true)
        case "delegate": return (true, false)
        case "eliminate": return (false, false)
        default: return (NSNull(), NSNull()) // inbox
        }
    }

    func add(title: String, quadrant: String?, due: Date?, now: Date = Date()) async throws {
        let title = title.trimmingCharacters(in: .whitespacesAndNewlines)
        if title.isEmpty { throw StoreError.message("The task needs a title.") }
        let place = Self.flags(quadrant ?? "inbox")
        let task: TaskRecord = [
            "id": UUID().uuidString.lowercased(), "title": title, "notes": "",
            "tagId": NSNull(), "dueDate": due.map { Self.day($0) as Any } ?? NSNull(),
            "recurrence": NSNull(), "lastCompletedDate": NSNull(), "completedSlots": NSNull(),
            "isFollowUp": false, "followUpComments": [TaskRecord](), "completionComment": NSNull(),
            "urgent": place.urgent, "important": place.important,
            "completed": false, "createdAt": Self.timestamp(now), "completedAt": NSNull(),
        ]
        try await mutate("Add task: \(title)") { $0.append(task) }
    }

    /// Marks a task done the way its checkbox would. Returns what to say.
    func complete(id: String, now: Date = Date()) async throws -> String {
        try await edit(id, "Complete task") { task in
            let title = task["title"] as? String ?? "The task"
            guard let recurrence = task["recurrence"] as? [String: Any] else {
                task["completed"] = true
                task["completedAt"] = Self.timestamp(now)
                return "Completed \(title)."
            }
            let today = Self.day(now)
            let times = (recurrence["times"] as? [String] ?? []).sorted()
            if recurrence["frequency"] as? String == "daily", times.count > 1 {
                let slots = task["completedSlots"] as? [String: Any]
                var done = slots?["date"] as? String == today ? slots?["times"] as? [String] ?? [] : []
                // The earliest time not yet ticked off.
                guard let next = times.first(where: { !done.contains($0) }) else {
                    return "\(title) is already done for today."
                }
                done.append(next)
                task["completedSlots"] = ["date": today, "times": done] as [String: Any]
                return "Checked off the \(next) time for \(title)."
            }
            task["lastCompletedDate"] = today
            return "Done for today: \(title)."
        }
    }

    func move(id: String, to quadrant: String) async throws {
        let place = Self.flags(quadrant)
        try await edit(id, "Move task") { task in
            task["urgent"] = place.urgent
            task["important"] = place.important
        }
    }

    func setDueDate(id: String, to date: Date) async throws {
        try await edit(id, "Set due date") { task in
            if task["recurrence"] is [String: Any] {
                throw StoreError.message("That task repeats, so it can't also have a due date.")
            }
            task["dueDate"] = Self.day(date)
        }
    }

    func addFollowUp(id: String, note: String, now: Date = Date()) async throws {
        try await edit(id, "Add follow-up comment") { task in
            var comments = task["followUpComments"] as? [TaskRecord] ?? []
            comments.append(["comment": note, "at": Self.timestamp(now)])
            task["followUpComments"] = comments
            task["isFollowUp"] = true
        }
    }

    func rename(id: String, to title: String) async throws {
        let title = title.trimmingCharacters(in: .whitespacesAndNewlines)
        if title.isEmpty { throw StoreError.message("The task needs a title.") }
        try await edit(id, "Rename task") { $0["title"] = title }
    }
}
