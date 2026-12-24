import AppIntents

// The card's buttons. LiveActivityIntent = iOS runs them in the app's process without opening the app.
// iOS only runs them once Face ID has recognised the player, whatever the policy says (tested on David's iPhone, 2026-12-24).

struct PickIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Pick score or putts"
    static let isDiscoverable = false
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    @Parameter(title: "Field") var field: String
    @Parameter(title: "Value") var value: Int
    @Parameter(title: "Hole") var hole: Int

    init() {}

    init(_ field: LockRound.Field, _ value: Int, hole: Int) {
        self.field = field.rawValue
        self.value = value
        self.hole = hole
    }

    func perform() async throws -> some IntentResult {
        if let field = LockRound.Field(rawValue: field) {
            await LockStore.shared.pick(field, value, shownHole: hole)
        }
        return .result()
    }
}

struct SaveHoleIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Save hole"
    static let isDiscoverable = false
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    @Parameter(title: "Hole") var hole: Int

    init() {}

    init(hole: Int) {
        self.hole = hole
    }

    func perform() async throws -> some IntentResult {
        await LockStore.shared.save(shownHole: hole)
        return .result()
    }
}
