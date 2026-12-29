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
@available(iOS 17.0, *)
struct LockCard: View {
    let state: LockAttributes.ContentState

    var body: some View {
        VStack(spacing: 10) {
            HStack {
                Text(state.hole.map { "Hole \($0) · Par \(state.par)" } ?? "Every hole has a score")
                    .font(.system(size: 17, weight: .bold))
                Spacer()
                Text(state.holesDone == 0 ? "" : "\(state.toPar) thru \(state.holesDone)")
                    .font(.system(size: 15, weight: .semibold))
            }
            .lineLimit(1)
            .frame(height: 20)
            if let hole = state.hole {
                LockControls(state: state, hole: hole)
            } else {
                Text("Open keddie to finish your round.")
                    .font(.system(size: 15))
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .foregroundStyle(Color.kText)
        .padding(14)
    }
}

/// Two rows on one grid: four scores, then three putts and Save. Shared by the card and the opened Dynamic Island.
@available(iOS 17.0, *)
struct LockControls: View {
    let state: LockAttributes.ContentState
    let hole: Int
    var colors = CardColors.onWhite

    private var ready: Bool { state.score != nil && state.putts != nil }

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 6) {
                rowLabel("Score")
                ForEach(LockRound.scoreChoices(par: state.par), id: \.self) { score in
                    tile("Score \(score)", .score, score, picked: state.score == score, suggested: state.score == nil && score == state.par)
                }
            }
            HStack(spacing: 6) {
                rowLabel("Putts")
                ForEach(LockRound.puttChoices, id: \.self) { putts in
                    // An impossible number stays a button, because a tap on a plain spot would open the app.
                    tile("\(putts) putts", .putts, putts, picked: state.putts == putts)
                        .opacity(LockRound.possible(putts: putts, score: state.score) ? 1 : 0.3)
                }
                // Also takes taps while it is grey: a quick player can tap Save before the card has been redrawn.
                Button(intent: SaveHoleIntent(hole: hole)) {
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

    /// A plain button on purpose (David, 2026-12-24): it turns dark only once the app has counted the tap. A toggle turns dark
    /// at once, but also on a locked phone, where the tap is lost.
    private func tile(_ spoken: String, _ field: LockRound.Field, _ value: Int, picked: Bool, suggested: Bool = false) -> some View {
        Button(intent: PickIntent(field, value, hole: hole)) {
            TileFace(value: value, picked: picked, colors: colors, suggested: suggested)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(picked ? "\(spoken), picked" : suggested ? "\(spoken), par" : spoken)
    }
}

struct TileFace: View {
    let value: Int
    let picked: Bool
    let colors: CardColors
    /// Par, until a score is picked: the dashed frame of the app's score sheet (David, 2026-12-29).
    var suggested = false

    var body: some View {
        Text("\(value)")
            .font(.system(size: 20, weight: .bold))
            .foregroundStyle(picked ? colors.pickedText : colors.text)
            .frame(maxWidth: .infinity)
            .frame(height: 46)
            .background(picked ? colors.pickedTile : colors.tile, in: RoundedRectangle(cornerRadius: 14))
            .overlay {
                if suggested {
                    RoundedRectangle(cornerRadius: 14)
                        .strokeBorder(colors.text.opacity(0.45), style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
                }
            }
    }
}
