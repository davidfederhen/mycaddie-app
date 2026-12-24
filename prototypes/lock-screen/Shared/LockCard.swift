import AppIntents
import SwiftUI

extension Color {
    // Keddie's sand, espresso and pink.
    static let kSand = Color(red: 245 / 255, green: 239 / 255, blue: 230 / 255)
    static let kText = Color(red: 28 / 255, green: 23 / 255, blue: 20 / 255)
    static let kPink = Color(red: 240 / 255, green: 69 / 255, blue: 122 / 255)
}

struct CardColors {
    var tile: Color
    var text: Color
    var pickedTile: Color
    var pickedText: Color

    static let onWhite = CardColors(tile: .kSand, text: .kText, pickedTile: .kText, pickedText: .white)
    /// For the opened Dynamic Island, which is always black.
    static let onBlack = CardColors(tile: .white.opacity(0.18), text: .white, pickedTile: .white, pickedText: .kText)
}

/// The lock screen card. iOS cuts off anything above 160 points: 14 + 20 + 10 + 46 + 10 + 46 + 14 = 160.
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

/// Two rows on one grid: four scores, then three putts and Save. Shared by the card and the opened Dynamic Island.
struct LockControls: View {
    let state: LockAttributes.ContentState
    var colors = CardColors.onWhite

    private var ready: Bool { state.score != nil && state.putts != nil }

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 6) {
                rowLabel("Score")
                ForEach(LockRound.scoreChoices(par: state.par), id: \.self) { score in
                    tile("Score \(score)", .score, score, picked: state.score == score)
                }
            }
            HStack(spacing: 6) {
                rowLabel("Putts")
                ForEach(LockRound.puttChoices, id: \.self) { putts in
                    if LockRound.possible(putts: putts, score: state.score) {
                        tile("\(putts) putts", .putts, putts, picked: state.putts == putts)
                    } else {
                        // A button that does nothing, because a tap on a plain spot would open the app.
                        Button(intent: PickIntent(.putts, putts, hole: state.hole)) {
                            TileFace(value: putts, picked: false, colors: colors).opacity(0.3)
                        }
                        .buttonStyle(.plain)
                    }
                }
                // Also takes taps while it is grey: a quick player can tap Save before the card has been redrawn.
                Button(intent: SaveHoleIntent(hole: state.hole)) {
                    Text("Save")
                        .font(.system(size: 17, weight: .bold))
                        .foregroundStyle(ready ? Color.white : colors.text.opacity(0.4))
                        .frame(maxWidth: .infinity)
                        .frame(height: 46)
                        .background(ready ? Color.kPink : colors.tile, in: RoundedRectangle(cornerRadius: 14))
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func rowLabel(_ label: String) -> some View {
        Text(label)
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(colors.text)
            .frame(width: 42, height: 46)
    }

    /// A toggle rather than a button, because iOS shows a toggle's new state at once, before the app has answered.
    private func tile(_ spoken: String, _ field: LockRound.Field, _ value: Int, picked: Bool) -> some View {
        Toggle(isOn: picked, intent: PickIntent(field, value, hole: state.hole)) {
            Text(spoken)
        }
        .toggleStyle(TileStyle(value: value, colors: colors))
        .accessibilityLabel(spoken)
    }
}

struct TileStyle: ToggleStyle {
    let value: Int
    let colors: CardColors

    func makeBody(configuration: Configuration) -> some View {
        TileFace(value: value, picked: configuration.isOn, colors: colors)
    }
}

struct TileFace: View {
    let value: Int
    let picked: Bool
    let colors: CardColors

    var body: some View {
        Text("\(value)")
            .font(.system(size: 20, weight: .bold))
            .foregroundStyle(picked ? colors.pickedText : colors.text)
            .frame(maxWidth: .infinity)
            .frame(height: 46)
            .background(picked ? colors.pickedTile : colors.tile, in: RoundedRectangle(cornerRadius: 14))
    }
}
