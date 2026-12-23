import AppIntents

// The card's buttons. LiveActivityIntent = iOS runs them in the app's process without opening the app.
// `.alwaysAllowed` asks iOS to run them on a locked phone too. Whether it does is what this test app is for.

struct StepIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Change score or putts"
    static let isDiscoverable = false
    static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

    @Parameter(title: "Field") var field: String
    @Parameter(title: "Amount") var amount: Int
    @Parameter(title: "Hole") var hole: Int

    init() {}

    init(_ field: LockRound.Field, by amount: Int, hole: Int) {
        self.field = field.rawValue
        self.amount = amount
        self.hole = hole
    }

    func perform() async throws -> some IntentResult {
        if let field = LockRound.Field(rawValue: field) {
            await LockStore.shared.step(field, by: amount, shownHole: hole)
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
