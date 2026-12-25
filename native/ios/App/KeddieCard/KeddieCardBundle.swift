import SwiftUI
import WidgetKit

/// The extension that shows the lock screen card and its Dynamic Island versions. It only draws; the buttons run in keddie itself.
@main
struct KeddieCardBundle: WidgetBundle {
    var body: some Widget {
        LockCardWidget()
    }
}

struct LockCardWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: LockAttributes.self) { context in
            LockCard(state: context.state)
                .activityBackgroundTint(.white)
                .activitySystemActionForegroundColor(.kText)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Text(context.state.hole.map { "Hole \($0)" } ?? "All scored")
                        .font(.system(size: 15, weight: .bold))
                        .padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(context.state.hole == nil ? context.state.toPar : "Par \(context.state.par)")
                        .font(.system(size: 15, weight: .bold))
                        .padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    if let hole = context.state.hole {
                        LockControls(state: context.state, hole: hole, colors: .onBlack)
                    } else {
                        Text("Open keddie to finish your round.")
                            .font(.system(size: 15))
                    }
                }
            } compactLeading: {
                Text(context.state.hole.map { "Hole \($0)" } ?? "Done")
            } compactTrailing: {
                Text(context.state.toPar)
            } minimal: {
                Text(context.state.hole.map { "\($0)" } ?? context.state.toPar)
            }
        }
    }
}
