import ActivityKit
import SwiftUI

@main
struct LockTestApp: App {
    var body: some Scene {
        WindowGroup {
            TestScreen()
                .preferredColorScheme(.light)
        }
    }
}

struct TestScreen: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var round: LockRound?
    @State private var taps: [LockTap] = []
    @State private var course = TestCourse.north
    @State private var problem: String?

    private var lockedTaps: Int { taps.filter(\.locked).count }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    LockCard(state: LockAttributes.ContentState(round ?? LockRound(pars: course.pars)))
                        .allowsHitTesting(false)
                        .listRowInsets(EdgeInsets())
                } header: {
                    Text("The card")
                } footer: {
                    Text(round == nil ? "This is only a picture of it. Start a test round, then lock the phone." : "This is only a picture of it. The real card is on your lock screen now.")
                }

                Section {
                    if let round {
                        if !round.finished {
                            Button("Show the card again") { run { try await LockStore.shared.showCardAgain() } }
                        }
                        Button("End test round", role: .destructive) { run { await LockStore.shared.stop() } }
                    } else {
                        Picker("Kau Sai Chau", selection: $course) {
                            ForEach(TestCourse.allCases, id: \.self) { Text($0.rawValue) }
                        }
                        Button("Start test round") { run { try await LockStore.shared.start(course: course) } }
                    }
                    if let problem {
                        Text(problem).foregroundStyle(.red)
                    }
                }

                Section("Does it work while locked?") {
                    Text(lockedTaps > 0
                         ? "Yes. \(lockedTaps) of \(taps.count) taps arrived while the phone was locked."
                         : "Not seen yet. \(taps.count) taps arrived, none of them while the phone was locked.")
                }

                if let saved = round?.saved, !saved.isEmpty {
                    Section("Saved holes") {
                        ForEach(saved, id: \.hole) { hole in
                            LabeledContent("Hole \(hole.hole) · Par \(hole.par)", value: "\(hole.score), \(hole.putts) putts")
                        }
                    }
                }

                if !taps.isEmpty {
                    Section("Every tap, newest first") {
                        ForEach(Array(taps.enumerated().reversed()), id: \.offset) { _, tap in
                            LabeledContent {
                                Text(tap.locked ? "locked" : "unlocked")
                            } label: {
                                Text(tap.what)
                                Text(tap.time, format: .dateTime.hour().minute().second())
                            }
                        }
                    }
                }
            }
            .navigationTitle("Lock Test")
            .navigationBarTitleDisplayMode(.inline)
        }
        .task {
            await LockStore.shared.removeOldCards()
            await load()
        }
        .onReceive(NotificationCenter.default.publisher(for: .lockStoreChanged)) { _ in Task { await load() } }
        .onChange(of: scenePhase) { Task { await load() } }
    }

    private func load() async {
        round = await LockStore.shared.round
        taps = await LockStore.shared.taps
    }

    private func run(_ work: @escaping () async throws -> Void) {
        Task {
            problem = nil
            do {
                try await work()
            } catch {
                problem = ActivityAuthorizationInfo().areActivitiesEnabled
                    ? "The card could not start: \(error.localizedDescription)"
                    : "Live Activities are off for this app. Switch them on in iPhone Settings › Apps › Lock Test."
            }
            await load()
        }
    }
}
