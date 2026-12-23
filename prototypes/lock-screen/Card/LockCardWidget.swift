import SwiftUI
import WidgetKit

@main
struct LockCardBundle: WidgetBundle {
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
                    Text(context.state.finished ? "Finished" : "Hole \(context.state.hole)")
                        .font(.system(size: 15, weight: .bold))
                        .padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(context.state.finished ? context.state.toPar : "Par \(context.state.par)")
                        .font(.system(size: 15, weight: .bold))
                        .padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    if !context.state.finished {
                        LockControls(state: context.state, tile: .white.opacity(0.18))
                    }
                }
            } compactLeading: {
                Text(context.state.finished ? "Done" : "Hole \(context.state.hole)")
            } compactTrailing: {
                Text(context.state.toPar)
            } minimal: {
                Text(context.state.finished ? context.state.toPar : "\(context.state.hole)")
            }
        }
    }
}
