import AppIntents
import SwiftUI

extension Color {
    // Keddie's sand, espresso and pink.
    static let kSand = Color(red: 245 / 255, green: 239 / 255, blue: 230 / 255)
    static let kText = Color(red: 28 / 255, green: 23 / 255, blue: 20 / 255)
    static let kPink = Color(red: 240 / 255, green: 69 / 255, blue: 122 / 255)
}

/// The lock screen card. iOS cuts off anything above 160 points: 14 + 20 + 10 + 48 + 10 + 44 + 14 = 160.
struct LockCard: View {
    let state: LockAttributes.ContentState

    var body: some View {
        VStack(spacing: 10) {
            HStack {
                Text(state.finished ? "Round finished" : "Hole \(state.hole) · Par \(state.par)")
                    .font(.system(size: 17, weight: .bold))
                Spacer()
                Text(state.holesSaved == 0 ? "No holes saved" : "\(state.toPar) thru \(state.holesSaved)")
                    .font(.system(size: 15, weight: .semibold))
            }
            .lineLimit(1)
            .frame(height: 20)
            if !state.finished {
                LockControls(state: state)
            }
        }
        .foregroundStyle(Color.kText)
        .padding(14)
    }
}

/// Score, putts and Save, shared by the lock screen card and the opened Dynamic Island.
struct LockControls: View {
    let state: LockAttributes.ContentState
    var tile = Color.kSand

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 16) {
                stepper("Score", .score, state.score)
                stepper("Putts", .putts, state.putts)
            }
            .frame(height: 48)
            Button(intent: SaveHoleIntent(hole: state.hole)) {
                Text("Save hole \(state.hole)")
                    .font(.system(size: 17, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 44)
                    .background(Color.kPink, in: Capsule())
            }
            .buttonStyle(.plain)
        }
    }

    private func stepper(_ label: String, _ field: LockRound.Field, _ value: Int) -> some View {
        HStack(spacing: 0) {
            stepButton("minus", "\(label) down", StepIntent(field, by: -1, hole: state.hole))
            VStack(spacing: 0) {
                Text("\(value)")
                    .font(.system(size: 26, weight: .bold))
                    .monospacedDigit()
                Text(label)
                    .font(.system(size: 12))
            }
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .combine)
            stepButton("plus", "\(label) up", StepIntent(field, by: 1, hole: state.hole))
        }
    }

    private func stepButton(_ symbol: String, _ spoken: String, _ intent: StepIntent) -> some View {
        Button(intent: intent) {
            Image(systemName: symbol)
                .font(.system(size: 18, weight: .semibold))
                .frame(width: 48, height: 48)
                .background(tile, in: RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(spoken)
    }
}
