// Siri and Shortcuts actions. They run without opening the app.
import AppIntents

@available(iOS 16.0, *)
enum QuadrantOption: String, AppEnum {
    case `do`, schedule, delegate, eliminate, inbox

    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Box"
    static var caseDisplayRepresentations: [QuadrantOption: DisplayRepresentation] = [
        .do: "Do", .schedule: "Schedule", .delegate: "Delegate", .eliminate: "Eliminate", .inbox: "Inbox",
    ]
}

@available(iOS 16.0, *)
struct TaskEntity: AppEntity {
    let id: String
    let title: String

    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Task"
    static var defaultQuery = TaskQuery()
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }
}

@available(iOS 16.0, *)
struct TaskQuery: EntityStringQuery {
    private func open() async throws -> [TaskEntity] {
        try await GithubKeychain.store().list().compactMap { task in
            guard task["completed"] as? Bool != true,
                  let id = task["id"] as? String, let title = task["title"] as? String else { return nil }
            return TaskEntity(id: id, title: title)
        }
    }

    func entities(for identifiers: [String]) async throws -> [TaskEntity] {
        try await open().filter { identifiers.contains($0.id) }
    }

    func entities(matching string: String) async throws -> [TaskEntity] {
        try await open().filter { $0.title.localizedCaseInsensitiveContains(string) }
    }

    func suggestedEntities() async throws -> [TaskEntity] {
        try await open()
    }
}

@available(iOS 16.0, *)
struct AddTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "Add Task"

    @Parameter(title: "Title", requestValueDialog: "What's the task?")
    var taskTitle: String
    @Parameter(title: "Box", requestValueDialog: "Which box: Do, Schedule, Delegate, Eliminate, or Inbox?")
    var box: QuadrantOption
    @Parameter(title: "Due date")
    var due: Date?

    static var parameterSummary: some ParameterSummary {
        Summary("Add \(\.$taskTitle) to \(\.$box)") {
            \.$due
        }
    }

    func perform() async throws -> some IntentResult & ProvidesDialog {
        try await GithubKeychain.store().add(title: taskTitle, quadrant: box.rawValue, due: due)
        return .result(dialog: "Added \(taskTitle) to \(box.rawValue).")
    }
}

// Everything below names existing tasks, so a locked phone must be unlocked.

@available(iOS 16.0, *)
struct CompleteTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "Complete Task"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Task", requestValueDialog: "Which task?")
    var task: TaskEntity

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let said = try await GithubKeychain.store().complete(id: task.id)
        return .result(dialog: "\(said)")
    }
}

@available(iOS 16.0, *)
struct MoveTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "Move Task"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Task", requestValueDialog: "Which task?")
    var task: TaskEntity
    @Parameter(title: "Box", requestValueDialog: "Move it to which box?")
    var box: QuadrantOption

    func perform() async throws -> some IntentResult & ProvidesDialog {
        try await GithubKeychain.store().move(id: task.id, to: box.rawValue)
        return .result(dialog: "Moved \(task.title) to \(box.rawValue).")
    }
}

@available(iOS 16.0, *)
struct SetDueDateIntent: AppIntent {
    static var title: LocalizedStringResource = "Set Task Due Date"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Task", requestValueDialog: "Which task?")
    var task: TaskEntity
    @Parameter(title: "Due date", requestValueDialog: "When is it due?")
    var due: Date

    func perform() async throws -> some IntentResult & ProvidesDialog {
        try await GithubKeychain.store().setDueDate(id: task.id, to: due)
        return .result(dialog: "Set the due date for \(task.title).")
    }
}

@available(iOS 16.0, *)
struct AddFollowUpIntent: AppIntent {
    static var title: LocalizedStringResource = "Add Follow-up"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Task", requestValueDialog: "Which task?")
    var task: TaskEntity
    @Parameter(title: "Note", requestValueDialog: "What's the update?")
    var note: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        try await GithubKeychain.store().addFollowUp(id: task.id, note: note)
        return .result(dialog: "Added a follow-up to \(task.title).")
    }
}

@available(iOS 16.0, *)
struct RenameTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "Rename Task"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "Task", requestValueDialog: "Which task?")
    var task: TaskEntity
    @Parameter(title: "New title", requestValueDialog: "What should it be called?")
    var newTitle: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        try await GithubKeychain.store().rename(id: task.id, to: newTitle)
        return .result(dialog: "Renamed to \(newTitle).")
    }
}

@available(iOS 16.0, *)
struct EisenhowerShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: AddTaskIntent(),
                    phrases: ["Add a task in \(.applicationName)", "Add a task to \(.applicationName)", "New \(.applicationName) task", "Add a \(\.$box) task in \(.applicationName)"],
                    shortTitle: "Add Task", systemImageName: "plus.circle")
        AppShortcut(intent: CompleteTaskIntent(),
                    phrases: ["Complete a task in \(.applicationName)", "Complete \(\.$task) in \(.applicationName)"],
                    shortTitle: "Complete Task", systemImageName: "checkmark.circle")
        AppShortcut(intent: MoveTaskIntent(),
                    phrases: ["Move a task in \(.applicationName)", "Move \(\.$task) in \(.applicationName)"],
                    shortTitle: "Move Task", systemImageName: "square.grid.2x2")
        AppShortcut(intent: SetDueDateIntent(),
                    phrases: ["Set a due date in \(.applicationName)"],
                    shortTitle: "Set Due Date", systemImageName: "calendar")
        AppShortcut(intent: AddFollowUpIntent(),
                    phrases: ["Add a follow up in \(.applicationName)", "Update a task in \(.applicationName)"],
                    shortTitle: "Add Follow-up", systemImageName: "text.bubble")
        AppShortcut(intent: RenameTaskIntent(),
                    phrases: ["Rename a task in \(.applicationName)"],
                    shortTitle: "Rename Task", systemImageName: "pencil")
    }
}
